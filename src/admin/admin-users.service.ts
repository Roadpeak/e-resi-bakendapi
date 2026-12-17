import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { KybStatus, Prisma, UserRole } from '@prisma/client';
import { BADGE_REQUIREMENTS } from '../agents/agents.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { PaginationDto } from '../common/dto/pagination.dto.js';
import { PlatformEventsService } from '../notifications/platform-events.service.js';
import { StorageService } from '../media/storage.service.js';
import { MailService } from '../mail/mail.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { resolveAppUrl } from '../common/app-url.js';

@Injectable()
export class AdminUsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: PlatformEventsService,
    private readonly storage: StorageService,
    private readonly mail: MailService,
    private readonly notifications: NotificationsService,
    config: ConfigService,
  ) {
    this.appUrl = resolveAppUrl(config);
  }

  private readonly appUrl: string;
  private readonly log = new Logger(AdminUsersService.name);

  // ─── Users ────────────────────────────────────────────────────────────────

  async list(
    pagination: PaginationDto,
    filters: { role?: UserRole; q?: string; status?: 'active' | 'suspended'; verified?: string } = {},
  ) {
    const where = {
      ...(filters.role && { role: filters.role }),
      ...(filters.status === 'active' && { isActive: true }),
      ...(filters.status === 'suspended' && { isActive: false }),
      ...(filters.verified === 'true' && { emailVerified: true }),
      ...(filters.verified === 'false' && { emailVerified: false }),
      ...(filters.q && {
        OR: [
          { email: { contains: filters.q, mode: 'insensitive' as const } },
          { firstName: { contains: filters.q, mode: 'insensitive' as const } },
          { lastName: { contains: filters.q, mode: 'insensitive' as const } },
          { phone: { contains: filters.q.replace(/\s+/g, '') } },
          { agentProfile: { displayName: { contains: filters.q, mode: 'insensitive' as const } } },
          { developerProfile: { companyName: { contains: filters.q, mode: 'insensitive' as const } } },
        ],
      }),
    };

    const [data, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        skip: pagination.skip,
        take: pagination.limit ?? 20,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          email: true,
          firstName: true,
          lastName: true,
          role: true,
          phone: true,
          avatarUrl: true,
          emailVerified: true,
          isActive: true,
          suspendedAt: true,
          suspendedReason: true,
          lastLoginAt: true,
          createdAt: true,
          developerProfile: { select: { id: true, companyName: true, kybStatus: true } },
          agentProfile: { select: { id: true, displayName: true } },
        },
      }),
      this.prisma.user.count({ where }),
    ]);

    return {
      data,
      meta: {
        total,
        page: pagination.page ?? 1,
        limit: pagination.limit ?? 20,
        totalPages: Math.ceil(total / (pagination.limit ?? 20)),
      },
    };
  }

  /**
   * Everything the admin user page shows: the account, the business behind it
   * and the latest of what they have done. Each list is short and newest first.
   */
  async detail(id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: {
        id: true, email: true, firstName: true, lastName: true, role: true, phone: true, avatarUrl: true,
        emailVerified: true, phoneVerified: true, oauthProvider: true, isActive: true,
        suspendedAt: true, suspendedReason: true, lastLoginAt: true, createdAt: true,
        developerProfile: true,
        agentProfile: { select: { id: true, displayName: true, kind: true, kybStatus: true, photoUrl: true, logoUrl: true, isListed: true } },
        staffMembership: { select: { status: true, pages: true, developer: { select: { id: true, companyName: true } }, agent: { select: { id: true, displayName: true } } } },
        _count: {
          select: {
            reservations: true, savedProperties: true, payments: true, inquiries: true, bookings: true,
            invoices: true, supportThreads: true, reels: true, serviceRequests: true,
          },
        },
      },
    });
    if (!user) throw new NotFoundException('User not found');

    const take = 8;
    const place = { select: { id: true, name: true, slug: true } };
    const listings = {
      id: true, name: true, slug: true, status: true, heroImageUrl: true, city: true, neighborhood: true, createdAt: true,
    } as const;
    const [
      reservations, bookings, inquiries, invoices, payments, saved, support, didActions, onActions,
      properties, rentListings, visits,
    ] = await Promise.all([
      this.prisma.reservation.findMany({
        where: { userId: id }, take, orderBy: { createdAt: 'desc' },
        select: { id: true, stage: true, createdAt: true, expiresAt: true, unit: { select: { name: true, property: place } } },
      }),
      this.prisma.booking.findMany({
        where: { userId: id }, take, orderBy: { createdAt: 'desc' },
        select: { id: true, date: true, time: true, type: true, status: true, createdAt: true, property: place, rentListing: place },
      }),
      this.prisma.inquiry.findMany({
        where: { OR: [{ userId: id }, { email: { equals: user.email, mode: 'insensitive' } }] }, take, orderBy: { createdAt: 'desc' },
        select: { id: true, message: true, status: true, createdAt: true, property: place, rentListing: place },
      }),
      this.prisma.invoice.findMany({
        where: { userId: id }, take, orderBy: { createdAt: 'desc' },
        select: { id: true, number: true, kind: true, status: true, total: true, currency: true, createdAt: true, paidAt: true },
      }),
      this.prisma.payment.findMany({
        where: { userId: id }, take, orderBy: { createdAt: 'desc' },
        select: { id: true, amount: true, currency: true, method: true, status: true, reference: true, createdAt: true },
      }),
      this.prisma.savedProperty.findMany({
        where: { userId: id }, take, orderBy: { createdAt: 'desc' },
        select: { createdAt: true, property: { select: { id: true, name: true, slug: true, heroImageUrl: true } } },
      }),
      this.prisma.supportThread.findMany({
        where: { userId: id }, take: 5, orderBy: { lastMessageAt: 'desc' },
        select: { id: true, subject: true, status: true, category: true, lastMessageAt: true },
      }),
      this.prisma.auditLog.findMany({
        where: { actorId: id }, take: 10, orderBy: { createdAt: 'desc' },
        select: { id: true, action: true, summary: true, createdAt: true },
      }),
      this.prisma.auditLog.findMany({
        where: { targetId: id }, take: 10, orderBy: { createdAt: 'desc' },
        select: { id: true, action: true, summary: true, createdAt: true, actor: { select: { firstName: true, lastName: true } } },
      }),
      this.prisma.property.findMany({
        where: {
          OR: [
            ...(user.developerProfile ? [{ developerId: user.developerProfile.id }] : []),
            ...(user.agentProfile ? [{ listedByAgentId: user.agentProfile.id }] : []),
          ],
        },
        take: 12, orderBy: { createdAt: 'desc' }, select: listings,
      }).then((r) => (user.developerProfile || user.agentProfile ? r : [])),
      this.prisma.rentListing.findMany({
        where: {
          OR: [
            { ownerId: id },
            ...(user.developerProfile ? [{ developerId: user.developerProfile.id }] : []),
            ...(user.agentProfile ? [{ listedByAgentId: user.agentProfile.id }, { managingAgentId: user.agentProfile.id }] : []),
          ],
        },
        take: 12, orderBy: { createdAt: 'desc' }, select: listings,
      }),
      this.prisma.siteVisit.count({ where: { userId: id } }),
    ]);
    // Enquiries sent before they signed up carry only their email.
    const inquiryCount = await this.prisma.inquiry.count({ where: { OR: [{ userId: id }, { email: { equals: user.email, mode: 'insensitive' } }] } });

    return {
      ...user,
      _count: { ...user._count, inquiries: inquiryCount },
      activity: {
        reservations, bookings, inquiries, invoices, payments, saved, support, visits,
        didActions, onActions, properties, rentListings,
      },
    };
  }

  async setSuspended(id: string, suspended: boolean, reason?: string) {
    const before = await this.prisma.user.findUnique({ where: { id } });
    if (!before) throw new NotFoundException('User not found');
    // Locking out the last admin would leave nobody able to unlock anything.
    if (suspended && before.role === UserRole.ADMIN) {
      const admins = await this.prisma.user.count({
        where: { role: UserRole.ADMIN, isActive: true },
      });
      if (admins <= 1) throw new BadRequestException('Cannot suspend the last active admin');
    }

    const after = await this.prisma.user.update({
      where: { id },
      data: {
        isActive: !suspended,
        suspendedAt: suspended ? new Date() : null,
        suspendedReason: suspended ? (reason ?? null) : null,
      },
    });
    return { before, after };
  }

  async setRole(id: string, role: UserRole) {
    const before = await this.prisma.user.findUnique({ where: { id } });
    if (!before) throw new NotFoundException('User not found');
    if (before.role === role) return { before, after: before };
    if (before.role === UserRole.ADMIN && role !== UserRole.ADMIN) {
      const admins = await this.prisma.user.count({ where: { role: UserRole.ADMIN } });
      if (admins <= 1) throw new BadRequestException('Cannot demote the last admin');
    }
    const name = `${before.firstName ?? ''} ${before.lastName ?? ''}`.trim() || before.email.split('@')[0];
    // Someone who signed up as a buyer, investor or tenant by mistake becomes a
    // working developer or agent: the profile their dashboard needs is made
    // here, and they finish it (company details, verification) themselves.
    if (role === UserRole.DEVELOPER) {
      const profile = await this.prisma.developerProfile.findUnique({ where: { userId: id } });
      if (!profile) await this.prisma.developerProfile.create({ data: { userId: id, companyName: name, phone: before.phone, email: before.email } });
    }
    if (role === UserRole.AGENT) {
      const profile = await this.prisma.agentProfile.findUnique({ where: { userId: id } });
      if (!profile) {
        await this.prisma.agentProfile.create({
          data: {
            userId: id, kind: 'INDIVIDUAL', displayName: name, phone: before.phone, email: before.email,
            // Every kind of work to start with, so they surface once approved; they narrow it in their profile.
            specialties: ['APARTMENT_RENTAL', 'APARTMENT_PURCHASE', 'VILLA_RENTAL', 'VILLA_PURCHASE', 'COMMERCIAL_RENTAL', 'COMMERCIAL_PURCHASE', 'LAND_SALE'],
          },
        });
      }
    }
    const after = await this.prisma.user.update({ where: { id }, data: { role } });
    await this.announceRole(after.id, after.email, after.firstName, role);
    return { before, after };
  }

  /** Tell the person their account type changed, by email and in their notifications, with where to go next. */
  private async announceRole(userId: string, email: string, firstName: string | null, role: UserRole) {
    const what: Partial<Record<UserRole, { label: string; next: string; path: string; cta: string }>> = {
      DEVELOPER: { label: 'a developer account', next: 'Your developer dashboard is open. Add your company details and send your verification documents, then list your first development.', path: '/dashboard', cta: 'Open your dashboard' },
      AGENT: { label: 'an agent account', next: 'Your agent dashboard is open. Complete your profile and send your verification documents so buyers can find you, then add your first listing.', path: '/agent', cta: 'Open your dashboard' },
      BUYER: { label: 'a buyer account', next: 'You can save homes, book viewings and chat with developers and agents.', path: '/account', cta: 'Open your account' },
      INVESTOR: { label: 'an investor account', next: 'You can save homes, book viewings and chat with developers and agents.', path: '/account', cta: 'Open your account' },
      TENANT: { label: 'a tenant account', next: 'You can save rentals, book viewings and chat with landlords and agents.', path: '/account', cta: 'Open your account' },
      LANDLORD: { label: 'a landlord account', next: 'You can list your unit or house for rent in a few minutes, add photos and post reels. Tenants reach you straight from your listing.', path: '/account/listings', cta: 'List your home' },
    };
    const w = what[role];
    if (!w) return;
    const title = `Your account is now ${w.label}`;
    const body = `Hi ${firstName?.trim() || 'there'},\n\nWe’ve changed your e-resi account to ${w.label}. ${w.next}\n\nIf you sign in on another device, sign out and back in to see the change.`;
    try {
      await this.notifications.createNotification(userId, 'SYSTEM_ANNOUNCEMENT', title, w.next, undefined, undefined, w.path);
      await this.mail.sendNotice(email, title, title, body, { label: w.cta, url: `${this.appUrl}${w.path}` });
    } catch (err) {
      this.log.warn(`Role change notice for ${userId} failed: ${(err as Error).message}`);
    }
  }

  async verifyEmail(id: string) {
    const before = await this.prisma.user.findUnique({ where: { id } });
    if (!before) throw new NotFoundException('User not found');
    const after = await this.prisma.user.update({
      where: { id },
      data: { emailVerified: true, emailVerifyToken: null },
    });
    return { before, after };
  }

  // ─── Developers ───────────────────────────────────────────────────────────

  async listDevelopers(pagination: PaginationDto, kybStatus?: KybStatus) {
    const where = kybStatus ? { kybStatus } : {};
    const [data, total] = await Promise.all([
      this.prisma.developerProfile.findMany({
        where,
        skip: pagination.skip,
        take: pagination.limit ?? 20,
        orderBy: { createdAt: 'desc' },
        include: {
          user: {
            select: { id: true, email: true, firstName: true, lastName: true, isActive: true },
          },
          _count: { select: { properties: true, rentListings: true } },
        },
      }),
      this.prisma.developerProfile.count({ where }),
    ]);

    return {
      data,
      meta: {
        total,
        page: pagination.page ?? 1,
        limit: pagination.limit ?? 20,
        totalPages: Math.ceil(total / (pagination.limit ?? 20)),
      },
    };
  }

  /**
   * Delete a user account. Refuses the cases that are almost always a mistake:
   * deleting yourself, and deleting a developer who still has listings — those
   * cascade, so an accidental click would take the developments with it.
   * Suspension exists for everything short of genuine removal.
   */
  async deleteUser(id: string, actorId: string) {
    if (id === actorId) {
      throw new BadRequestException('You cannot delete your own account');
    }

    const user = await this.prisma.user.findUnique({
      where: { id },
      include: {
        developerProfile: {
          include: { _count: { select: { properties: true, rentListings: true } } },
        },
      },
    });
    if (!user) throw new NotFoundException('User not found');

    const listings = (user.developerProfile?._count.properties ?? 0)
      + (user.developerProfile?._count.rentListings ?? 0);
    if (listings > 0) {
      throw new BadRequestException(
        `This developer still has ${listings} listing${listings === 1 ? '' : 's'}. `
        + 'Remove or reassign them first, or suspend the account instead.',
      );
    }

    await this.prisma.user.delete({ where: { id } });
    return user;
  }

  /**
   * Everything an admin needs to actually review a developer before approving
   * their KYB: the company record, who owns the account, what they submitted
   * during onboarding, their documents, and what they have listed so far.
   */
  async getDeveloper(profileId: string) {
    const profile = await this.prisma.developerProfile.findUnique({
      where: { id: profileId },
      include: {
        user: {
          select: {
            id: true, email: true, firstName: true, lastName: true, phone: true,
            role: true, isActive: true, emailVerified: true, avatarUrl: true,
            createdAt: true, lastLoginAt: true, suspendedAt: true, suspendedReason: true,
          },
        },
        properties: {
          select: { id: true, name: true, slug: true, status: true, city: true, createdAt: true },
          orderBy: { createdAt: 'desc' },
          take: 50,
        },
        rentListings: {
          select: { id: true, name: true, slug: true, status: true, createdAt: true },
          orderBy: { createdAt: 'desc' },
          take: 50,
        },
        _count: { select: { properties: true, rentListings: true } },
      },
    });
    if (!profile) throw new NotFoundException('Developer profile not found');

    // kybDocuments doubles as the store for reviewNotes; split them so the UI
    // does not have to know that and cannot render notes as if they were a file.
    const docs = (profile.kybDocuments ?? {}) as Record<string, unknown>;
    const { reviewNotes, ...documents } = docs;

    return {
      ...profile,
      kybDocuments: documents,
      verification: await this.verificationView(documents),
      reviewNotes: typeof reviewNotes === 'string' ? reviewNotes : null,
    };
  }

  /**
   * How the developer chose to prove the company exists, ready to review:
   * public links as-is, or uploaded documents each with a link that expires
   * in ten minutes. Submissions from before the choice existed only ever
   * stored file names — reported as such, since there is nothing to open.
   */
  private async verificationView(raw: Record<string, unknown>) {
    if (raw.method === 'links') {
      return { method: 'links' as const, links: (raw.links ?? {}) as Record<string, string>, documents: [] };
    }
    if (raw.method === 'documents') {
      const entries = Object.entries((raw.documents ?? {}) as Record<string, { key: string; name: string; size?: number }>);
      const documents = await Promise.all(entries.map(async ([type, d]) => ({
        type,
        name: d.name,
        size: d.size ?? null,
        url: await this.storage.privateUrl(d.key),
      })));
      return { method: 'documents' as const, links: {}, documents };
    }
    const legacy = Object.entries(raw)
      .filter(([, v]) => typeof v === 'string' && v)
      .map(([type, name]) => ({ type, name: name as string, size: null, url: null }));
    return { method: legacy.length ? ('legacy' as const) : null, links: {}, documents: legacy };
  }

  async setKyb(profileId: string, status: KybStatus, notes?: string) {
    const before = await this.prisma.developerProfile.findUnique({ where: { id: profileId } });
    if (!before) throw new NotFoundException('Developer profile not found');
    const after = await this.prisma.developerProfile.update({
      where: { id: profileId },
      data: {
        kybStatus: status,
        kybReviewedAt: new Date(),
        ...(notes !== undefined && { kybDocuments: { ...(before.kybDocuments as object ?? {}), reviewNotes: notes } }),
      },
    });

    // Verification gates publishing, so the developer needs to know the moment
    // it changes — and why, when it was refused.
    if (status === 'APPROVED') {
      await this.events.kybApproved(after.userId, after.companyName);
    } else if (status === 'REJECTED') {
      await this.events.kybRejected(after.userId, after.companyName, notes);
    }

    return { before, after };
  }

  /**
   * Pause or give back a developer's blue badge. Pausing keeps them and their
   * listings live; it only takes away the trust mark until they send what the
   * reason asks for. The developer is told either way.
   */
  async setBadge(profileId: string, adminId: string, verified: boolean, reason?: string, requirements: string[] = []) {
    const before = await this.prisma.developerProfile.findUnique({ where: { id: profileId } });
    if (!before) throw new NotFoundException('Developer profile not found');
    if (verified) {
      if (!before.badgeRemovedAt) return { before, after: before };
      const after = await this.prisma.developerProfile.update({
        where: { id: profileId },
        data: { badgeRemovedAt: null, badgeRemovedBy: null, badgeRemovedReason: null, badgeRequirements: [], badgeSubmission: Prisma.DbNull, badgeSubmittedAt: null },
      });
      await this.events.developerBadgeRestored(after.userId, after.companyName).catch(() => undefined);
      return { before, after };
    }
    const why = reason?.trim();
    if (!why) throw new BadRequestException('Say why the badge is being removed and what is needed');
    const needs = [...new Set(requirements.filter((r) => BADGE_REQUIREMENTS.includes(r as never)))];
    const after = await this.prisma.developerProfile.update({
      where: { id: profileId },
      data: { badgeRemovedAt: new Date(), badgeRemovedBy: adminId, badgeRemovedReason: why, badgeRequirements: needs, badgeSubmission: Prisma.DbNull, badgeSubmittedAt: null },
    });
    await this.events.developerBadgeRemoved(after.userId, after.companyName, why, needs).catch(() => undefined);
    return { before, after };
  }
}
