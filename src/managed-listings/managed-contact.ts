import { BadRequestException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { randomBytes } from 'crypto';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { ManagedContactDto, UpdateManagedContactDto } from './dto/managed-listings.dto.js';

const ALPHABET = 'abcdefghijkmnpqrstuvwxyz23456789'; // no 0/o/1/l lookalikes

/** Unguessable: whoever holds it can take the listing over (32^20). */
export function claimCode(): string {
  let code = '';
  for (const b of randomBytes(20)) code += ALPHABET[b % ALPHABET.length];
  return code;
}

const text = (v?: string | null) => v?.trim() || null;

/** Form fields → columns, for the ones that were sent. */
export function contactData(dto: UpdateManagedContactDto) {
  return {
    ...(dto.ownerKind !== undefined && { ownerKind: dto.ownerKind }),
    ...(dto.ownerName !== undefined && { ownerName: dto.ownerName.trim() }),
    ...(dto.contactName !== undefined && { contactName: text(dto.contactName) }),
    ...(dto.email !== undefined && { email: text(dto.email)?.toLowerCase() ?? null }),
    ...(dto.phone !== undefined && { phone: text(dto.phone) }),
    ...(dto.whatsapp !== undefined && { whatsapp: text(dto.whatsapp) }),
    ...(dto.website !== undefined && { website: text(dto.website) }),
    ...(dto.logoUrl !== undefined && { logoUrl: text(dto.logoUrl) }),
    ...(dto.about !== undefined && { about: text(dto.about) }),
    ...(dto.notes !== undefined && { notes: text(dto.notes) }),
    ...(dto.showContact !== undefined && { showContact: dto.showContact }),
    ...(dto.emailsEnabled !== undefined && { emailsEnabled: dto.emailsEnabled }),
  };
}

/** The nested create that marks a new listing as run by e-resi. */
export function managedCreate(dto: ManagedContactDto | undefined, adminId: string): Prisma.ManagedListingCreateWithoutPropertyInput {
  if (!dto?.ownerName?.trim()) throw new BadRequestException('Enter the name of the developer or landlord');
  if (!dto.email?.trim() && !dto.phone?.trim() && !dto.whatsapp?.trim()) {
    throw new BadRequestException('Add an email or phone number for the developer or landlord');
  }
  return {
    ...contactData(dto),
    ownerName: dto.ownerName.trim(),
    code: claimCode(),
    createdBy: { connect: { id: adminId } },
  };
}

/** What public payloads may read. Email, notes and the claim code stay out. */
export const PUBLIC_MANAGED_SELECT = {
  status: true, ownerKind: true, ownerName: true, phone: true, whatsapp: true, showContact: true,
  logoUrl: true, about: true, website: true,
} as const;

type PublicManaged = {
  ownerKind?: string; ownerName: string; phone: string | null; whatsapp: string | null; showContact: boolean;
  logoUrl: string | null; about: string | null; website: string | null;
};

/**
 * An e-resi-run listing has no developer account behind it, but every public
 * page shows one, so present the contact in the developer's shape.
 */
export function managedAsDeveloper(m: PublicManaged) {
  return {
    id: null, userId: null,
    companyName: m.ownerName,
    /** DEVELOPER, AGENCY, AGENT or LANDLORD: pages say "Agency" rather than "Developer" for an agency. */
    ownerKind: m.ownerKind ?? 'DEVELOPER',
    logoUrl: m.logoUrl,
    description: m.about,
    website: m.website,
    establishedYear: null,
    completedProjects: 0,
    phone: m.showContact ? m.phone : null,
    whatsapp: m.showContact ? (m.whatsapp ?? m.phone) : null,
  };
}

/** Listings e-resi still runs: marked managed, and owned by no account. */
export const MANAGED_BY_ERESI = {
  developerId: null,
  listedByAgentId: null,
  managed: { status: 'MANAGED' as const },
};

/** Who answers chats on a listing e-resi runs: the admin who created it, else any active admin. */
export async function managedDeskUserId(
  prisma: PrismaService,
  target: { propertyId?: string | null; rentListingId?: string | null },
): Promise<string | null> {
  const m = await prisma.managedListing.findFirst({
    where: {
      status: 'MANAGED',
      ...(target.propertyId ? { propertyId: target.propertyId } : { rentListingId: target.rentListingId ?? '' }),
    },
    select: { createdBy: { select: { id: true, isActive: true, role: true } } },
  });
  if (!m) return null;
  if (m.createdBy?.isActive && m.createdBy.role === 'ADMIN') return m.createdBy.id;
  const admin = await prisma.user.findFirst({
    where: { role: 'ADMIN', isActive: true }, orderBy: { createdAt: 'asc' }, select: { id: true },
  });
  return admin?.id ?? null;
}
