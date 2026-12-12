import type { Prisma } from '@prisma/client';
import { MANAGED_BY_ERESI } from '../managed-listings/managed-contact.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { slugify } from '../rent-listings/slug.util.js';

/**
 * Who builds the homes on e-resi, for the public developer pages.
 *
 * Some developers have their own account, checked by the team. Many more only
 * have listings e-resi runs for them. Both get a page: the first by profile
 * id, the second by the company's name, so every company behind a live
 * listing can be found, and only a checked account is ever called verified.
 */

const LIVE = { status: { in: ['ACTIVE' as const, 'OFF_PLAN' as const] } };

/** The address of a company that has no account: its name. Null when nothing readable is left. */
export const companyKey = (name: string) => slugify(name).replace(/-+/g, '-').replace(/^-|-$/g, '') || null;

export interface PublicDeveloper {
  id: string;
  companyName: string;
  /** Shows the blue badge: a checked account whose badge an admin has not paused. */
  verified: boolean;
  /** Has its own checked account (badge or not), as opposed to listings e-resi runs. */
  account: boolean;
  logoUrl: string | null;
  description: string | null;
  location: string | null;
  website: string | null;
  phone: string | null;
  whatsapp: string | null;
  establishedYear: number | null;
  completedProjects: number;
  updatedAt: Date;
  /** Their live developments, the newest first. */
  properties: {
    id: string; slug: string; name: string; heroImageUrl: string | null; city: string; neighborhood: string | null;
    priceFrom: number | null; priceTo: number | null; currency: string; latitude: number | null; longitude: number | null; category: string;
  }[];
}

/** Every company with something live, the ones with most to see first. */
export async function publicDevelopers(prisma: PrismaService): Promise<PublicDeveloper[]> {
  const rows = await prisma.property.findMany({
    where: {
      ...LIVE,
      OR: [{ developer: { kybStatus: 'APPROVED' } }, MANAGED_BY_ERESI],
    },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true, slug: true, name: true, heroImageUrl: true, city: true, neighborhood: true, priceFrom: true, priceTo: true,
      currency: true, latitude: true, longitude: true, category: true, updatedAt: true,
      developer: {
        select: {
          id: true, companyName: true, logoUrl: true, description: true, location: true, website: true, phone: true, whatsapp: true,
          establishedYear: true, completedProjects: true, updatedAt: true, badgeRemovedAt: true,
        },
      },
      managed: { select: { ownerName: true, logoUrl: true, about: true, website: true, phone: true, whatsapp: true, showContact: true } },
    },
  });

  // A company that has joined keeps the listings e-resi still runs for it.
  const joined = new Map(rows.flatMap((r) => (r.developer ? [[companyKey(r.developer.companyName), r.developer.id] as const] : [])));
  const found = new Map<string, PublicDeveloper>();
  for (const { developer: d, managed: m, updatedAt, ...property } of rows) {
    const key = m && !d ? companyKey(m.ownerName) : null;
    const id = d?.id ?? (key && (joined.get(key) ?? key));
    if (!id) continue;
    const has = found.get(id);
    const phone = m?.showContact ? m.phone : null;
    const whatsapp = m?.showContact ? (m.whatsapp ?? m.phone) : null;
    if (d && !has?.account) {
      const { badgeRemovedAt, ...dev } = d;
      found.set(id, { ...dev, account: true, verified: !badgeRemovedAt, properties: [...(has?.properties ?? []), property] });
      continue;
    }
    if (!has) {
      found.set(id, {
        id, companyName: m!.ownerName, account: false, verified: false, logoUrl: m!.logoUrl, description: m!.about, location: null, website: m!.website,
        phone, whatsapp, establishedYear: null, completedProjects: 0, updatedAt, properties: [property],
      });
      continue;
    }
    has.properties.push(property);
    // What one listing leaves out, another may have.
    if (!has.account && m) {
      has.logoUrl ??= m.logoUrl; has.description ??= m.about; has.website ??= m.website;
      has.phone ??= phone; has.whatsapp ??= whatsapp;
      if (updatedAt > has.updatedAt) has.updatedAt = updatedAt;
    }
  }
  return [...found.values()].sort((a, b) => b.properties.length - a.properties.length || Number(b.account) - Number(a.account) || a.companyName.localeCompare(b.companyName));
}

/** Narrows a property list to one company, by the id its public page uses. */
export async function byDeveloper(prisma: PrismaService, id: string): Promise<Prisma.PropertyWhereInput> {
  const dev = (await publicDevelopers(prisma)).find((d) => d.id === id);
  return { id: { in: dev?.properties.map((p) => p.id) ?? [] } };
}
