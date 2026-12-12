import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { KybStatus, User, UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { StorageService } from '../media/storage.service.js';
import { PlatformEventsService } from '../notifications/platform-events.service.js';
import { companyKey, publicDevelopers } from './public-developers.js';
import { PaginationDto, paginateMeta } from '../common/dto/pagination.dto.js';
import type { SubmitOnboardingDto } from './dto/submit-onboarding.dto.js';
import type { UpdateDeveloperProfileDto } from './dto/update-developer-profile.dto.js';

/** The documents a developer can upload, and which ones the documents route requires. */
const VERIFICATION_DOCS = ['registrationCert', 'taxCert', 'directorId', 'proofOfAddress', 'companyLogo', 'brandAssets'] as const;
const REQUIRED_DOCS = ['registrationCert', 'taxCert', 'directorId'] as const;
const DOC_MIME = /^(application\/pdf|image\/(png|jpe?g|webp|heic|heif)|application\/zip|application\/x-zip-compressed)$/;

/** Links a developer can offer instead of documents. */
const VERIFICATION_LINKS = ['website', 'facebook', 'instagram', 'linkedin', 'x', 'tiktok', 'youtube', 'other'] as const;

function cleanUrl(v: unknown): string | undefined {
  if (typeof v !== 'string' || !v.trim()) return undefined;
  const raw = v.trim();
  try {
    const u = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    return u.hostname.includes('.') ? u.toString() : undefined;
  } catch {
    return undefined;
  }
}

/**
 * What a developer submitted to prove the company is real — either the legal
 * documents (stored privately) or public links an admin can check by hand.
 * Throws when the chosen route is incomplete, so a submission never reaches
 * the review queue with nothing to review.
 */
function normaliseVerification(input: unknown, profileId: string) {
  const v = (input ?? {}) as Record<string, unknown>;
  const method = v.method === 'links' ? 'links' : 'documents';

  if (method === 'links') {
    const given = (v.links ?? {}) as Record<string, unknown>;
    const links: Record<string, string> = {};
    for (const k of VERIFICATION_LINKS) {
      const url = cleanUrl(given[k]);
      if (url) links[k] = url;
    }
    if (!Object.keys(links).length) {
      throw new BadRequestException('Add at least one valid website or social media link to verify your company.');
    }
    return { method, links };
  }

  const given = (v.documents ?? {}) as Record<string, unknown>;
  const documents: Record<string, { key: string; name: string; size?: number }> = {};
  for (const k of VERIFICATION_DOCS) {
    const d = given[k] as { key?: unknown; name?: unknown; size?: unknown } | undefined;
    // Only keys this API issued to this developer — never an arbitrary URL,
    // a path escape, or another developer's file.
    if (
      d && typeof d.key === 'string'
      && /^(spaces|local)-private:/.test(d.key)
      && d.key.includes(`kyb/${profileId}/`)
      && !d.key.includes('..')
    ) {
      documents[k] = {
        key: d.key,
        name: typeof d.name === 'string' ? d.name.slice(0, 200) : k,
        ...(typeof d.size === 'number' && { size: d.size }),
      };
    }
  }
  const missing = REQUIRED_DOCS.filter((k) => !documents[k]);
  if (missing.length) {
    throw new BadRequestException(
      'Upload your business registration certificate, tax compliance certificate and a director ID, or verify with links instead.',
    );
  }
  return { method, documents };
}

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: PlatformEventsService,
    private readonly storage: StorageService,
  ) {}

  // ─── Admin: list all users ────────────────────────────────────────────────

  async findAll(pagination: PaginationDto, role?: UserRole) {
    const where = role ? { role } : {};
    const [data, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        skip: pagination.skip,
        take: pagination.limit,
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
          lastLoginAt: true,
          createdAt: true,
          developerProfile: { select: { companyName: true, kybStatus: true } },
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

  // ─── Admin: get single user ───────────────────────────────────────────────

  async findOne(id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      include: { developerProfile: true },
    });
    if (!user) throw new NotFoundException('User not found');
    const { password, refreshToken, emailVerifyToken, passwordResetToken, passwordResetExpiry, ...safe } = user;
    return safe;
  }

  // ─── Admin: toggle active ─────────────────────────────────────────────────

  async setActive(id: string, isActive: boolean) {
    await this.findOne(id);
    const updated = await this.prisma.user.update({ where: { id }, data: { isActive } });
    return { id: updated.id, isActive: updated.isActive };
  }

  // ─── Admin: update KYB status ─────────────────────────────────────────────

  async updateKybStatus(developerId: string, status: KybStatus) {
    const profile = await this.prisma.developerProfile.findUnique({ where: { id: developerId } });
    if (!profile) throw new NotFoundException('Developer profile not found');
    return this.prisma.developerProfile.update({
      where: { id: developerId },
      data: { kybStatus: status, kybReviewedAt: new Date() },
    });
  }

  // ─── Developer: get own profile ───────────────────────────────────────────

  async getMyDeveloperProfile(userId: string) {
    const profile = await this.prisma.developerProfile.findUnique({ where: { userId } });
    if (!profile) throw new NotFoundException('Developer profile not found');
    return profile;
  }

  // ─── Developer: update own profile ───────────────────────────────────────

  async updateMyDeveloperProfile(userId: string, dto: UpdateDeveloperProfileDto) {
    const profile = await this.prisma.developerProfile.findUnique({ where: { userId } });
    if (!profile) throw new NotFoundException('Developer profile not found');
    return this.prisma.developerProfile.update({
      where: { userId },
      data: {
        ...(dto.companyName !== undefined && { companyName: dto.companyName }),
        ...(dto.description !== undefined && { description: dto.description }),
        ...(dto.establishedYear !== undefined && { establishedYear: dto.establishedYear }),
        ...(dto.completedProjects !== undefined && { completedProjects: dto.completedProjects }),
        ...(dto.website !== undefined && { website: dto.website }),
        ...(dto.logoUrl !== undefined && { logoUrl: dto.logoUrl }),
        ...(dto.phone !== undefined && { phone: dto.phone }),
        ...(dto.email !== undefined && { email: dto.email }),
        ...(dto.whatsapp !== undefined && { whatsapp: dto.whatsapp }),
        ...(dto.location !== undefined && { location: dto.location }),
        ...(dto.socials !== undefined && { socials: dto.socials as object }),
        ...(dto.siteTemplate !== undefined && { siteTemplate: dto.siteTemplate }),
        ...(dto.siteTagline !== undefined && { siteTagline: dto.siteTagline.trim() || null }),
      },
    });
  }

  async uploadVerificationDoc(userId: string, docKey: string, file: Express.Multer.File) {
    const profile = await this.prisma.developerProfile.findUnique({ where: { userId }, select: { id: true } });
    if (!profile) throw new NotFoundException('Developer profile not found');
    if (!(VERIFICATION_DOCS as readonly string[]).includes(docKey)) {
      throw new BadRequestException('Unknown document type');
    }
    if (!file) throw new BadRequestException('No file uploaded');
    if (!DOC_MIME.test(file.mimetype)) {
      throw new BadRequestException('Upload a PDF, image (JPG, PNG) or ZIP file.');
    }
    const stored = await this.storage.uploadPrivate(`kyb/${profile.id}`, file.originalname, file.buffer, file.mimetype);
    return { key: stored.key, name: file.originalname, size: stored.sizeBytes };
  }

  async submitOnboarding(userId: string, dto: SubmitOnboardingDto) {
    const profile = await this.prisma.developerProfile.findUnique({ where: { userId } });
    if (!profile) throw new NotFoundException('Developer profile not found');

    // Already-approved developers re-submitting their profile aren't asked to
    // prove themselves again.
    const verification = profile.kybStatus === KybStatus.APPROVED && !dto.verificationDocs
      ? null
      : normaliseVerification(dto.verificationDocs, profile.id);

    // Links offered for verification double as the public profile's website
    // and socials, unless the developer already set those.
    const links: Record<string, string> = verification?.method === 'links' ? verification.links ?? {} : {};
    const existingSocials = (profile.socials ?? {}) as Record<string, string>;
    const socialKeys: Record<string, string> = { facebook: 'facebook', instagram: 'instagram', linkedin: 'linkedin', x: 'twitter', tiktok: 'tiktok' };
    const socials = { ...existingSocials };
    for (const [from, to] of Object.entries(socialKeys)) {
      if (links[from] && !socials[to]) socials[to] = links[from];
    }

    const company = dto.company as Record<string, unknown>;
    const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
    const year = Number.parseInt(String(company.yearEstablished ?? ''), 10);
    const projects = Number.parseInt(String(company.projectsCompleted ?? ''), 10);

    const updated = await this.prisma.developerProfile.update({
      where: { userId },
      data: {
        // promote known company fields onto the profile columns
        ...(str(company.companyName) && { companyName: str(company.companyName)! }),
        ...(str(company.longDescription ?? company.shortDescription) && {
          description: str(company.longDescription ?? company.shortDescription)!,
        }),
        ...(Number.isFinite(year) && year >= 1900 && { establishedYear: year }),
        ...(Number.isFinite(projects) && projects >= 0 && { completedProjects: projects }),
        ...(str(company.website)
          ? { website: str(company.website)! }
          : links.website && !profile.website && { website: links.website }),
        ...(Object.keys(socials).length > Object.keys(existingSocials).length && { socials }),
        // The logo is uploaded during the wizard; only an https URL is accepted.
        ...(typeof company.logoUrl === 'string'
          && /^https:\/\/\S+$/.test(company.logoUrl)
          && company.logoUrl.length <= 1000
          && { logoUrl: company.logoUrl }),
        // full wizard payload for admin review
        onboarding: dto as unknown as object,
        onboardingSubmittedAt: new Date(),
        ...(verification && { kybDocuments: verification as object }),
        // (re)enter the KYB review queue unless already approved
        ...(profile.kybStatus !== KybStatus.APPROVED && { kybStatus: KybStatus.PENDING }),
      },
    });

    // Nothing else tells an admin a submission is waiting; the KYB queue was
    // poll-only before this.
    if (profile.kybStatus !== KybStatus.APPROVED) {
      await this.events.developerSubmittedKyb(updated.companyName, updated.id);
    }

    return updated;
  }

  // ─── Public: get developer profile by userId ─────────────────────────────

  /**
   * Never on a public profile: the onboarding answers carry the tax PIN,
   * registration number and private contacts, and kybDocuments the
   * verification documents or links.
   */
  private static readonly PRIVATE_PROFILE_FIELDS = {
    onboarding: true,
    kybDocuments: true,
    kybReviewedBy: true,
  } as const;

  async getDeveloperProfileByUserId(userId: string) {
    const profile = await this.prisma.developerProfile.findUnique({
      where: { userId },
      omit: UsersService.PRIVATE_PROFILE_FIELDS,
      include: {
        properties: {
          where: { status: 'ACTIVE' },
          select: {
            id: true, slug: true, name: true, heroImageUrl: true, city: true,
            neighborhood: true, priceFrom: true, priceTo: true, currency: true,
            latitude: true, longitude: true, category: true,
          },
          orderBy: { createdAt: 'desc' },
        },
      },
    });
    if (!profile) throw new NotFoundException('Developer profile not found');
    return profile;
  }

  /**
   * A developer's public page: by profile id, or by name for a company whose
   * listings e-resi runs. Approved accounts keep their page with nothing live.
   */
  async getPublicDeveloperProfile(id: string) {
    const all = await publicDevelopers(this.prisma);
    const listed = all.find((d) => d.id === id);
    const profileId = listed && !listed.account ? null
      // Their page's address from before they joined still finds them.
      : listed?.id ?? all.find((d) => d.account && companyKey(d.companyName) === id)?.id ?? id;
    const profile = profileId && await this.prisma.developerProfile.findUnique({ where: { id: profileId }, omit: UsersService.PRIVATE_PROFILE_FIELDS });
    if (profile) {
      // Rejected or not yet checked: not something a buyer should be sent to.
      if (profile.kybStatus !== 'APPROVED') throw new NotFoundException('Developer not found');
      // Why a badge was paused is between e-resi and the developer.
      const { badgeRemovedBy: _b, badgeRemovedReason: _r, badgeRequirements: _q, badgeSubmission: _s, badgeSubmittedAt: _t, ...open } = profile;
      return { ...open, account: true, verified: !profile.badgeRemovedAt, properties: all.find((d) => d.id === profile.id)?.properties ?? [] };
    }
    if (!listed) throw new NotFoundException('Developer not found');
    return { ...listed, email: null, socials: null };
  }

  /** The developer answers a badge request. Changes nothing until an admin restores the badge. */
  async submitBadgeEvidence(
    userId: string,
    dto: { note?: string; links?: string[]; documents?: { url: string; label?: string }[] },
  ) {
    const profile = await this.prisma.developerProfile.findUnique({ where: { userId }, select: { id: true, companyName: true, badgeRemovedAt: true } });
    if (!profile) throw new NotFoundException('Developer profile not found');
    if (!profile.badgeRemovedAt) throw new BadRequestException('Your badge is active; nothing is needed');
    const links = (dto.links ?? []).map((l) => l.trim()).filter(Boolean).slice(0, 10);
    const documents = (dto.documents ?? []).filter((d) => d?.url?.trim()).slice(0, 10).map((d) => ({ url: d.url.trim(), label: d.label?.trim() || 'Document' }));
    const note = dto.note?.trim().slice(0, 2000) || '';
    if (!links.length && !documents.length && !note) throw new BadRequestException('Add a link, a document or a note');
    await this.prisma.developerProfile.update({ where: { userId }, data: { badgeSubmission: { note, links, documents }, badgeSubmittedAt: new Date() } });
    await this.events.developerBadgeEvidence(profile.id, profile.companyName).catch(() => undefined);
    return this.getDeveloperProfileByUserId(userId);
  }

  /**
   * A developer's own website, e-resi.com/by/<company>: only their company,
   * their live developments and rentals, their reels and the agents they work
   * with. Nothing from anyone else, so they can send it to clients freely.
   * Only checked accounts have one.
   */
  async getDeveloperSite(key: string) {
    const k = key.toLowerCase();
    const accounts = await this.prisma.developerProfile.findMany({
      where: { kybStatus: 'APPROVED', user: { isActive: true } },
      select: { id: true, companyName: true },
    });
    const hit = accounts.find((a) => a.id === key || companyKey(a.companyName) === k);
    if (!hit) throw new NotFoundException('Developer not found');
    const d = await this.prisma.developerProfile.findUnique({
      where: { id: hit.id },
      select: {
        id: true, companyName: true, logoUrl: true, description: true, website: true, phone: true, whatsapp: true, email: true,
        location: true, socials: true, establishedYear: true, completedProjects: true, badgeRemovedAt: true, siteTemplate: true, siteTagline: true,
      },
    });
    if (!d) throw new NotFoundException('Developer not found');
    const [sale, rent, reels, partners] = await Promise.all([
      this.prisma.property.findMany({
        where: { developerId: d.id, status: { in: ['ACTIVE', 'OFF_PLAN', 'SOLD_OUT'] } },
        orderBy: [{ isFeatured: 'desc' }, { createdAt: 'desc' }],
        select: {
          slug: true, name: true, heroImageUrl: true, heroVideoUrl: true, city: true, neighborhood: true, priceFrom: true, priceTo: true, currency: true,
          status: true, completionDate: true, category: true, has3DTour: true, hasVRTour: true, hasCinematicTour: true, tagline: true,
          unitTypes: { select: { bedrooms: true } },
        },
        take: 60,
      }),
      this.prisma.rentListing.findMany({
        where: { developerId: d.id, listedByAgentId: null, status: { in: ['AVAILABLE', 'PARTIALLY_AVAILABLE'] } },
        orderBy: { createdAt: 'desc' },
        select: { slug: true, name: true, heroImageUrl: true, neighborhood: true, city: true, priceFrom: true, currency: true, rentUnits: { select: { bedrooms: true } } },
        take: 30,
      }),
      this.prisma.reel.findMany({
        where: { developerId: d.id, status: 'PUBLISHED' },
        orderBy: { createdAt: 'desc' },
        select: { id: true, videoUrl: true, thumbnailUrl: true, caption: true },
        take: 12,
      }),
      this.prisma.agentPartnership.findMany({
        where: { developerId: d.id, status: 'ACTIVE', agent: { kybStatus: 'APPROVED', isListed: true } },
        select: { agent: { select: { id: true, displayName: true, logoUrl: true, photoUrl: true, kind: true, badgeRemovedAt: true } } },
        take: 24,
      }),
    ]);
    const beds = (b: { bedrooms: number }[]) => { const n = b.map((x) => x.bedrooms).filter((x) => x > 0); return n.length ? [Math.min(...n), Math.max(...n)] : null; };
    const { badgeRemovedAt, ...developer } = d;
    return {
      developer: { ...developer, key: companyKey(d.companyName) ?? d.id, verified: !badgeRemovedAt, siteTemplate: d.siteTemplate ?? 'ATELIER' },
      sale: sale.map(({ unitTypes, ...p }) => ({ ...p, beds: beds(unitTypes) })),
      rent: rent.map(({ rentUnits, ...r }) => ({ ...r, beds: beds(rentUnits) })),
      reels,
      partners: partners.map((p) => ({ ...p.agent, verified: !p.agent.badgeRemovedAt })),
    };
  }

  /** Public directory: every developer with something live. */
  async listPublicDevelopers(pagination: PaginationDto, q?: string) {
    const term = q?.trim().toLowerCase();
    const all = (await publicDevelopers(this.prisma)).filter((d) => !term
      || [d.companyName, d.location, ...d.properties.flatMap((p) => [p.name, p.neighborhood, p.city])].some((v) => v?.toLowerCase().includes(term)));
    const limit = pagination.limit ?? 20;
    const page = all.slice(pagination.skip, pagination.skip + limit);
    const reels = new Map((await this.prisma.reel.groupBy({
      by: ['developerId'], where: { status: 'PUBLISHED', developerId: { in: page.filter((d) => d.account).map((d) => d.id) } }, _count: true,
    })).map((r) => [r.developerId, r._count]));
    return {
      data: page.map(({ properties, ...d }) => ({
        ...d,
        photos: [...new Set(properties.map((p) => p.heroImageUrl).filter((u): u is string => !!u))].slice(0, 3),
        coverImageUrl: properties.find((p) => p.heroImageUrl)?.heroImageUrl ?? null,
        areas: [...new Set(properties.map((p) => p.neighborhood || p.city).filter(Boolean))],
        reels: reels.get(d.id) ?? 0,
        _count: { properties: properties.length },
      })),
      meta: paginateMeta(all.length, pagination.page ?? 1, limit),
    };
  }
}
