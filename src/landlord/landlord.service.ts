import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException, OnModuleInit } from '@nestjs/common';
import { FurnishingType, PropertyCategory, RentListingStatus, RentManagerKind, UserRole, type Invoice } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { PricingService } from '../admin/pricing.service.js';
import { InvoicesService } from '../billing/invoices.service.js';
import { slugify, uniqueSlug } from '../rent-listings/slug.util.js';

/** Admin settings: the one-time fee, and whether it is charged at all. */
export const LANDLORD_SETTINGS = [
  { key: 'landlord_listing_fee', value: '1000', valueType: 'number', label: 'Landlord listing — one-time fee', description: 'What a landlord pays once to put a rental live. 0 makes it free.' },
  { key: 'landlord_fee_enabled', value: 'true', valueType: 'boolean', label: 'Landlord listing — charge the fee', description: 'Off: landlord listings go live straight away without paying.' },
];
const NOTE = 'landlord-listing:';
/** Roles who may list their own home: anyone who isn't a business or the team. */
export const CAN_LIST: UserRole[] = [UserRole.LANDLORD, UserRole.BUYER, UserRole.TENANT, UserRole.INVESTOR];

export interface LandlordListingInput {
  kind: 'unit' | 'house';
  name?: string;
  buildingName?: string;
  propertyId?: string;
  neighborhood: string;
  city?: string;
  latitude?: number;
  longitude?: number;
  hideExactLocation?: boolean;
  bedrooms: number;
  bathrooms?: number;
  sqm?: number;
  rent: number;
  furnishing?: FurnishingType;
  availableFrom?: string;
  minLeaseTerm?: number;
  description?: string;
  features?: string[];
  images: string[];
}

/**
 * Quick landlord listings: a home owner lets one unit in a building or a
 * standalone house, in a few steps. The listing waits for a one-time fee
 * (set in admin, or switched off) before it goes live, then shows on the
 * rent pages with a "Landlord listing" tag.
 */
@Injectable()
export class LandlordService implements OnModuleInit {
  private readonly logger = new Logger(LandlordService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly pricing: PricingService,
    private readonly invoices: InvoicesService,
  ) {}

  async onModuleInit() {
    for (const s of LANDLORD_SETTINGS) {
      await this.prisma.platformSetting.upsert({ where: { key: s.key }, update: {}, create: { ...s, group: 'billing' } })
        .catch((e) => this.logger.warn(`Setting ${s.key}: ${(e as Error).message}`));
    }
    this.invoices.onPaid('LANDLORD_LISTING', (inv) => this.paid(inv));
  }

  // ─── The fee ──────────────────────────────────────────────────────────────

  private async setting(key: string) {
    return (await this.prisma.platformSetting.findUnique({ where: { key } }))?.value ?? LANDLORD_SETTINGS.find((s) => s.key === key)?.value ?? null;
  }

  /** What this landlord would pay to put a listing live; 0 when it's off, free or waived for them. */
  async fee(userId?: string | null) {
    const [enabled, amount, currency, waived] = await Promise.all([
      this.setting('landlord_fee_enabled'), this.setting('landlord_listing_fee'), this.pricing.platformCurrency(), this.pricing.chargesWaived(userId),
    ]);
    const on = enabled !== 'false';
    const value = Math.max(0, Number(amount) || 0);
    return { enabled: on, amount: value, currency, waived, due: on && !waived ? value : 0 };
  }

  async settings() {
    const f = await this.fee(null);
    return { enabled: f.enabled, amount: f.amount, currency: f.currency };
  }

  async saveSettings(dto: { enabled?: boolean; amount?: number }) {
    if (dto.enabled !== undefined) await this.prisma.platformSetting.update({ where: { key: 'landlord_fee_enabled' }, data: { value: String(dto.enabled) } });
    if (dto.amount !== undefined) await this.prisma.platformSetting.update({ where: { key: 'landlord_listing_fee' }, data: { value: String(Math.max(0, Math.round(dto.amount))) } });
    // Switched off or made free: everything waiting goes live now.
    const f = await this.fee(null);
    if (!f.due) {
      const waiting = await this.prisma.rentListing.findMany({ where: { status: 'PENDING_PAYMENT', managerKind: 'OWNER' }, select: { id: true } });
      for (const w of waiting) await this.goLive(w.id);
    }
    return this.settings();
  }

  // ─── Becoming a landlord ──────────────────────────────────────────────────

  /** A buyer, tenant or investor who wants to list their home becomes a landlord. */
  async become(userId: string) {
    const u = await this.prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
    if (!u) throw new NotFoundException('Account not found');
    if (u.role === UserRole.LANDLORD) return { role: u.role };
    if (!CAN_LIST.includes(u.role)) throw new ForbiddenException('Agents and developers list homes from their own dashboard');
    await this.prisma.user.update({ where: { id: userId }, data: { role: UserRole.LANDLORD } });
    return { role: UserRole.LANDLORD };
  }

  private async lister(userId: string) {
    const u = await this.prisma.user.findUnique({ where: { id: userId }, select: { id: true, role: true, phone: true, firstName: true } });
    if (!u) throw new NotFoundException('Account not found');
    if (!CAN_LIST.includes(u.role)) throw new ForbiddenException('Agents and developers list homes from their own dashboard');
    return u;
  }

  // ─── Listings ─────────────────────────────────────────────────────────────

  async create(userId: string, dto: LandlordListingInput, phone?: string) {
    const u = await this.lister(userId);
    if (phone?.trim() && !u.phone) await this.prisma.user.update({ where: { id: userId }, data: { phone: phone.trim() } });
    if (!u.phone && !phone?.trim()) throw new BadRequestException('Add your phone number so tenants can reach you');
    if (!dto.images?.length) throw new BadRequestException('Add at least one photo');
    if (u.role !== UserRole.LANDLORD) await this.prisma.user.update({ where: { id: userId }, data: { role: UserRole.LANDLORD } });

    // A unit in a building that's on e-resi borrows its photos, tours and features.
    const building = dto.kind === 'unit' && dto.propertyId
      ? await this.prisma.property.findFirst({ where: { id: dto.propertyId, status: { in: ['ACTIVE', 'OFF_PLAN', 'SOLD_OUT'] } }, select: { id: true, name: true, developerId: true, neighborhood: true, city: true } })
      : null;
    const beds = dto.bedrooms === 0 ? 'Studio' : `${dto.bedrooms}-bedroom`;
    const name = (dto.name?.trim() || (dto.kind === 'house' ? `${beds} house in ${dto.neighborhood}` : `${beds} in ${building?.name ?? dto.buildingName?.trim() ?? dto.neighborhood}`)).slice(0, 120);
    const fee = await this.fee(userId);
    const slug = await uniqueSlug(this.prisma, slugify(name));
    const listing = await this.prisma.rentListing.create({
      data: {
        slug, name, description: dto.description?.trim() || null,
        status: fee.due ? RentListingStatus.PENDING_PAYMENT : RentListingStatus.AVAILABLE,
        ownerId: userId, managerKind: RentManagerKind.OWNER,
        category: dto.kind === 'house' ? PropertyCategory.VILLA : PropertyCategory.APARTMENT,
        ...(building && { propertyId: building.id, developerId: building.developerId }),
        buildingName: building ? null : dto.buildingName?.trim() || null,
        neighborhood: dto.neighborhood.trim(), city: dto.city?.trim() || building?.city || 'Nairobi',
        latitude: dto.latitude ?? null, longitude: dto.longitude ?? null, hideExactLocation: dto.hideExactLocation ?? true,
        heroImageUrl: dto.images[0], priceFrom: dto.rent, priceTo: dto.rent, currency: 'KES',
        furnishing: dto.furnishing ?? FurnishingType.UNFURNISHED,
        availableFrom: dto.availableFrom ? new Date(dto.availableFrom) : null, minLeaseTerm: dto.minLeaseTerm ?? 12,
        features: (dto.features ?? []).map((f) => f.trim()).filter(Boolean).slice(0, 30),
        ...(!fee.due && { landlordFeePaidAt: new Date() }),
        rentUnits: {
          create: [{
            label: dto.kind === 'house' ? 'Whole house' : 'Unit', bedrooms: dto.bedrooms, bathrooms: dto.bathrooms ?? Math.max(1, dto.bedrooms),
            sqm: dto.sqm ?? null, pricePerMonth: dto.rent, currency: 'KES', available: 1, total: 1, furnishing: dto.furnishing ?? FurnishingType.UNFURNISHED,
          }],
        },
        media: { create: dto.images.slice(0, 30).map((url, i) => ({ type: 'PHOTO' as const, url, order: i, isFeatured: i === 0 })) },
      },
      select: { id: true, slug: true, status: true },
    });
    if (fee.due) await this.invoice(userId, listing.id, name, fee.amount, fee.currency);
    return this.one(userId, listing.id);
  }

  private async invoice(userId: string, listingId: string, name: string, amount: number, currency: string) {
    const inv = await this.invoices.create({
      userId, kind: 'LANDLORD_LISTING', currency, sendNow: true,
      lines: [{ description: `Landlord listing — ${name} (one-time)`, quantity: 1, unitAmount: amount, amount }],
      dueAt: new Date(Date.now() + 7 * 86_400_000),
      notes: `${NOTE}${listingId}`,
    });
    await this.prisma.rentListing.update({ where: { id: listingId }, data: { landlordFeeInvoiceId: inv.id } });
    return inv;
  }

  private async paid(inv: Invoice) {
    const id = (inv.notes?.split(NOTE)[1] ?? '').trim().split(/\s/)[0];
    if (id) await this.goLive(id).catch((e) => this.logger.warn(`Landlord listing ${id}: ${(e as Error).message}`));
  }

  private async goLive(id: string) {
    await this.prisma.rentListing.updateMany({ where: { id, status: 'PENDING_PAYMENT' }, data: { status: 'AVAILABLE', landlordFeePaidAt: new Date() } });
  }

  private async owned(userId: string, id: string) {
    const l = await this.prisma.rentListing.findUnique({ where: { id }, select: { id: true, ownerId: true, managerKind: true, status: true, name: true, landlordFeeInvoiceId: true } });
    if (!l) throw new NotFoundException('Listing not found');
    if (l.ownerId !== userId) throw new ForbiddenException('Not your listing');
    return l;
  }

  /** Pay (or pay again): the open invoice, or a new one. Goes live at once when nothing is due. */
  async pay(userId: string, id: string) {
    const l = await this.owned(userId, id);
    if (l.status !== 'PENDING_PAYMENT') return this.one(userId, id);
    const fee = await this.fee(userId);
    if (!fee.due) { await this.goLive(id); return this.one(userId, id); }
    const open = l.landlordFeeInvoiceId ? await this.prisma.invoice.findFirst({ where: { id: l.landlordFeeInvoiceId, status: { in: ['ISSUED', 'OVERDUE'] } }, select: { id: true } }) : null;
    if (!open) await this.invoice(userId, id, l.name, fee.amount, fee.currency);
    return this.one(userId, id);
  }

  async update(userId: string, id: string, dto: Partial<LandlordListingInput> & { status?: 'AVAILABLE' | 'FULLY_LET' | 'ARCHIVED' }) {
    const l = await this.owned(userId, id);
    // Going live is the fee's job; let or taken down are the landlord's.
    if (dto.status && l.status === 'PENDING_PAYMENT' && dto.status !== 'ARCHIVED') throw new BadRequestException('Pay the listing fee to put it live');
    if (dto.status === 'AVAILABLE' && l.status === 'ARCHIVED' && !(await this.prisma.rentListing.count({ where: { id, landlordFeePaidAt: { not: null } } }))) {
      throw new BadRequestException('Pay the listing fee to put it live');
    }
    const unit = await this.prisma.rentUnit.findFirst({ where: { rentListingId: id }, select: { id: true } });
    await this.prisma.$transaction([
      this.prisma.rentListing.update({
        where: { id },
        data: {
          ...(dto.name !== undefined && { name: dto.name.trim().slice(0, 120) }),
          ...(dto.description !== undefined && { description: dto.description.trim() || null }),
          ...(dto.rent !== undefined && { priceFrom: dto.rent, priceTo: dto.rent }),
          ...(dto.furnishing && { furnishing: dto.furnishing }),
          ...(dto.availableFrom !== undefined && { availableFrom: dto.availableFrom ? new Date(dto.availableFrom) : null }),
          ...(dto.minLeaseTerm !== undefined && { minLeaseTerm: dto.minLeaseTerm }),
          ...(dto.features && { features: dto.features.map((f) => f.trim()).filter(Boolean).slice(0, 30) }),
          ...(dto.hideExactLocation !== undefined && { hideExactLocation: dto.hideExactLocation }),
          ...(dto.neighborhood && { neighborhood: dto.neighborhood.trim() }),
          ...(dto.images?.length && { heroImageUrl: dto.images[0] }),
          ...(dto.status && { status: dto.status }),
        },
      }),
      ...(unit && (dto.rent !== undefined || dto.bedrooms !== undefined || dto.bathrooms !== undefined || dto.sqm !== undefined || dto.status) ? [this.prisma.rentUnit.update({
        where: { id: unit.id },
        data: {
          ...(dto.rent !== undefined && { pricePerMonth: dto.rent }), ...(dto.bedrooms !== undefined && { bedrooms: dto.bedrooms }),
          ...(dto.bathrooms !== undefined && { bathrooms: dto.bathrooms }), ...(dto.sqm !== undefined && { sqm: dto.sqm }),
          ...(dto.status === 'FULLY_LET' && { available: 0 }), ...(dto.status === 'AVAILABLE' && { available: 1 }),
        },
      })] : []),
      ...(dto.images?.length ? [
        this.prisma.mediaAsset.deleteMany({ where: { rentListingId: id, type: 'PHOTO' } }),
        this.prisma.mediaAsset.createMany({ data: dto.images.slice(0, 30).map((url, i) => ({ rentListingId: id, type: 'PHOTO' as const, url, order: i, isFeatured: i === 0 })) }),
      ] : []),
    ]);
    return this.one(userId, id);
  }

  /** Deleted for good, keeping a note of what it was so old links still lead somewhere. */
  async remove(userId: string, id: string) {
    await this.owned(userId, id);
    const l = await this.prisma.rentListing.findUnique({ where: { id }, select: { slug: true, name: true, neighborhood: true, city: true, heroImageUrl: true } });
    if (l) {
      await this.prisma.deletedListing.upsert({
        where: { slug: l.slug }, update: { name: l.name, deletedAt: new Date() },
        create: { slug: l.slug, kind: 'rental', name: l.name, neighborhood: l.neighborhood, city: l.city, imageUrl: l.heroImageUrl },
      });
    }
    await this.prisma.rentListing.delete({ where: { id } });
    return { ok: true };
  }

  async mine(userId: string) {
    const rows = await this.prisma.rentListing.findMany({
      where: { ownerId: userId, managerKind: 'OWNER' }, orderBy: { createdAt: 'desc' },
      select: { id: true },
    });
    return Promise.all(rows.map((r) => this.one(userId, r.id)));
  }

  async one(userId: string, id: string) {
    const l = await this.prisma.rentListing.findUnique({
      where: { id },
      select: {
        id: true, slug: true, name: true, status: true, ownerId: true, neighborhood: true, city: true, heroImageUrl: true, priceFrom: true, currency: true,
        description: true, furnishing: true, availableFrom: true, minLeaseTerm: true, features: true, hideExactLocation: true, buildingName: true, category: true,
        landlordFeeInvoiceId: true, landlordFeePaidAt: true, createdAt: true, property: { select: { name: true, slug: true } },
        rentUnits: { select: { bedrooms: true, bathrooms: true, sqm: true }, take: 1 },
        media: { where: { type: 'PHOTO' }, orderBy: { order: 'asc' }, select: { url: true } },
        _count: { select: { inquiries: true, reels: true } },
      },
    });
    if (!l || l.ownerId !== userId) throw new NotFoundException('Listing not found');
    const [invoice, views, fee] = await Promise.all([
      l.status === 'PENDING_PAYMENT' && l.landlordFeeInvoiceId
        ? this.prisma.invoice.findFirst({ where: { id: l.landlordFeeInvoiceId }, select: { id: true, number: true, total: true, currency: true, status: true } })
        : null,
      this.prisma.analyticsEvent.count({ where: { rentListingId: id, type: 'PAGE_VIEW' } }).catch(() => 0),
      this.fee(userId),
    ]);
    const { ownerId: _o, rentUnits, media, _count, ...rest } = l;
    return {
      ...rest, unit: rentUnits[0] ?? null, images: media.map((m) => m.url),
      stats: { views, enquiries: _count.inquiries, reels: _count.reels },
      fee: l.status === 'PENDING_PAYMENT' ? { amount: fee.due || invoice?.total || fee.amount, currency: invoice?.currency ?? fee.currency, invoice } : null,
    };
  }

  /** Enquiries and number unlocks on their listings, newest first. */
  async leads(userId: string) {
    return this.prisma.inquiry.findMany({
      where: { rentListing: { ownerId: userId, managerKind: 'OWNER' } },
      orderBy: { createdAt: 'desc' }, take: 200,
      select: { id: true, name: true, phone: true, email: true, message: true, status: true, createdAt: true, userId: true, rentListing: { select: { id: true, name: true, slug: true } } },
    });
  }

  /** Buildings on e-resi a landlord can pick their unit from. */
  async buildings(q: string) {
    if (q.trim().length < 2) return [];
    return this.prisma.property.findMany({
      where: { status: { in: ['ACTIVE', 'OFF_PLAN', 'SOLD_OUT'] }, OR: [{ name: { contains: q.trim(), mode: 'insensitive' } }, { neighborhood: { contains: q.trim(), mode: 'insensitive' } }] },
      select: { id: true, name: true, neighborhood: true, city: true, heroImageUrl: true }, take: 8, orderBy: { name: 'asc' },
    });
  }
}
