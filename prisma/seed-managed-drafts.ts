/**
 * Create researched developments as DRAFTS run by e-resi (Admin → Listings).
 *
 *   node dist/prisma/seed-managed-drafts.js            # shows what it would do
 *   node dist/prisma/seed-managed-drafts.js --apply    # creates the drafts
 *   ... --batch=1                                  # an earlier batch; default is the newest
 *   npm run seed:drafts:dev -- --apply                 # development, via tsx
 *
 * Nobody is emailed, and drafts stay out of search, listings and the sitemap.
 * As with any draft, someone who has its exact address can open the page. The
 * team adds photos, reads the private notes, then presses Publish, which emails
 * the owner (if emails are on for them).
 *
 * Safe to run again: a development whose name already exists is left exactly as
 * it is, so edits made in admin are never overwritten.
 *
 * Drafts belong to ADMIN_EMAIL if given, else whoever created the newest
 * managed listing, else the oldest active admin. That person answers its chats.
 */
import { PrismaClient, type AmenityType } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { claimCode } from '../src/managed-listings/managed-contact.js';
import { subdomainProblem } from '../src/properties/custom-domain.js';
import { slugify, uniqueSlug, uniqueSlug as uniqueRentSlug } from '../src/rent-listings/slug.util.js';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { BATCH as BATCH_1, type DraftListing, type DraftRental } from './managed-drafts/batch-1.js';
import { BATCH as BATCH_2 } from './managed-drafts/batch-2.js';
import { BATCH as BATCH_3 } from './managed-drafts/batch-3.js';
import { BATCH as BATCH_4 } from './managed-drafts/batch-4.js';
import { BATCH as BATCH_5 } from './managed-drafts/batch-5.js';
import { BATCH as BATCH_6 } from './managed-drafts/batch-6.js';
import { BATCH as BATCH_7 } from './managed-drafts/batch-7.js';
import { BATCH as BATCH_8 } from './managed-drafts/batch-8.js';
import { BATCH as BATCH_9 } from './managed-drafts/batch-9.js';
import { BATCH as BATCH_10 } from './managed-drafts/batch-10.js';
import { BATCH as BATCH_11 } from './managed-drafts/batch-11.js';

/**
 * One batch per run, the newest unless --batch=N says otherwise. Drafts are
 * matched by name, so going back over an old batch would recreate any that the
 * team has since renamed or deleted.
 */
const BATCHES: (DraftListing | DraftRental)[][] = [BATCH_1, BATCH_2, BATCH_3, BATCH_4, BATCH_5, BATCH_6, BATCH_7, BATCH_8, BATCH_9, BATCH_10, BATCH_11];

/** Positions from OpenStreetMap. Distances are straight-line, as in the wizard. */
const LANDMARKS: [string, AmenityType, number, number][] = [
  ['Westgate Shopping Mall', 'MALL', -1.256782, 36.803189],
  ['Sarit Centre', 'MALL', -1.260903, 36.801831],
  ['Yaya Centre', 'MALL', -1.293069, 36.787752],
  ['Prestige Plaza', 'MALL', -1.301184, 36.787371],
  ['Chandarana Foodplus, Riverside Square', 'SUPERMARKET', -1.268932, 36.789377],
  ['MP Shah Hospital', 'HOSPITAL', -1.263596, 36.812093],
  ['Aga Khan University Hospital', 'HOSPITAL', -1.261793, 36.823841],
  ['The Nairobi Hospital', 'HOSPITAL', -1.296712, 36.804414],
  ['Kenyatta National Hospital', 'HOSPITAL', -1.300831, 36.807236],
  ['Upper Hill School', 'SCHOOL', -1.299768, 36.817154],
  ['Uhuru Park', 'PARK', -1.289947, 36.816721],
  ['Westlands Primary School', 'SCHOOL', -1.258868, 36.797609],
  ['Consolata School', 'SCHOOL', -1.267485, 36.804059],
  ['Kilimani Primary School', 'SCHOOL', -1.293023, 36.783321],
  ['Kenya High School', 'SCHOOL', -1.273982, 36.781804],
  ['University of Nairobi, Chiromo', 'SCHOOL', -1.273699, 36.806308],
  ['Nairobi Arboretum', 'PARK', -1.277312, 36.799901],
  ['Karura Forest', 'PARK', -1.252335, 36.805343],
  ['Villa Rosa Kempinski', 'HOTEL', -1.271483, 36.809092],
];

function km(aLat: number, aLng: number, bLat: number, bLng: number) {
  const rad = Math.PI / 180;
  const h = Math.sin(((bLat - aLat) * rad) / 2) ** 2
    + Math.cos(aLat * rad) * Math.cos(bLat * rad) * Math.sin(((bLng - aLng) * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

/** The seven closest, at most two of a kind. */
function nearby(d: DraftListing) {
  const perType = new Map<AmenityType, number>();
  return LANDMARKS
    .map(([name, type, latitude, longitude]) => ({ name, type, latitude, longitude, d: km(d.latitude, d.longitude, latitude, longitude) }))
    .sort((a, b) => a.d - b.d)
    .filter((l) => { const n = (perType.get(l.type) ?? 0) + 1; perType.set(l.type, n); return n <= 2 && l.d <= 4; })
    .slice(0, 7)
    .map(({ d: dist, ...l }) => ({ ...l, distance: `${dist.toFixed(1)} km` }));
}

function privateNotes(d: DraftListing | DraftRental) {
  const text = [
    `Researched by e-resi on ${d.researchedOn ?? '2 Dec 2026'}. Check before publishing:`,
    ...d.notes.map((n) => `- ${n}`),
    ...(d.exactPin ? [] : ['- MAP PIN is on the street, not the exact plot. Move it if you know the spot.']),
    ...('kind' in d ? ['- RENTAL: created hidden (archived). Publish puts it live and emails the owner. Check what is free first.'] : []),
  ].join('\n');
  // The admin form refuses longer notes, which would block saving the contact.
  if (text.length > 2000) throw new Error(`Notes for ${d.name} are ${text.length} characters; the limit is 2000`);
  return text;
}

/** The same shape the admin wizard saves, so the listing opens like any other. */
function submissionData(d: DraftListing, places: ReturnType<typeof nearby>) {
  const s = (v?: number) => (v === undefined ? '' : String(v));
  return {
    development: {
      name: d.name, heroImageUrl: '', type: 'Apartments', category: 'Residential', status: d.stage,
      expectedCompletion: d.completion ?? '', country: 'Kenya', county: d.county ?? 'Nairobi County', city: d.city ?? 'Nairobi', area: d.neighborhood,
      mapsPin: '', gpsCoordinates: `${d.latitude}, ${d.longitude}`,
      nearbyPlaces: places.map(({ name, type, distance }) => ({ name, type, distance })),
      numberOfUnits: d.numberOfUnits ?? '', unitTypes: d.units.map((u) => u.name),
      unitLayouts: d.units.map((u, i) => ({
        key: `seed-${i}`, name: u.name, bedrooms: s(u.bedrooms), bathrooms: s(u.bathrooms), sqm: s(u.sqm), sqft: '',
        priceFrom: s(u.priceFrom), priceTo: s(u.priceTo), available: '0', reserved: '0', sold: '0', photos: [],
      })),
      bedrooms: '', bathrooms: '', parking: d.parking ?? '', amenities: d.features, securityFeatures: [], utilities: [],
      startingPrice: s(d.priceFrom), currency: d.currency ?? 'KES', priceRange: '', paymentPlans: d.paymentPlans, mortgageOptions: '',
      shortDescription: d.tagline, fullDescription: d.description,
    },
    media: { hasOwnMedia: false, uploads: {}, services: {} },
  };
}

async function main() {
  const apply = process.argv.includes('--apply');
  const number = Number(process.argv.find((a) => a.startsWith('--batch='))?.slice(8) ?? BATCHES.length);
  const batch = BATCHES[number - 1];
  if (!batch) throw new Error(`There is no such batch; choose 1 to ${BATCHES.length}`);
  console.log(`Batch ${number} of ${BATCHES.length}`);
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
  try {
    const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
    const admins = { role: 'ADMIN' as const, isActive: true };
    const admin = email
      ? await prisma.user.findFirst({ where: { ...admins, email } })
      : (await prisma.managedListing.findFirst({
          where: { createdBy: admins }, orderBy: { createdAt: 'desc' }, select: { createdBy: true },
        }))?.createdBy ?? await prisma.user.findFirst({ where: admins, orderBy: { createdAt: 'asc' } });
    if (!admin) throw new Error(email ? `No active admin with the email ${email}` : 'No active admin account');

    let made = 0;
    for (const d of batch) {
      if ('kind' in d) { made += await rental(prisma, d, apply, admin.id); continue; }
      if (d.tagline.length > 200) throw new Error(`Tagline for ${d.name} is over 200 characters`);
      const notes = privateNotes(d);
      const existing = await prisma.property.findFirst({
        where: { name: { equals: d.name, mode: 'insensitive' } }, select: { slug: true, status: true },
      });
      if (existing) { console.log(`skip    ${d.name}: already there as /${existing.slug} (${existing.status})`); continue; }
      if (!apply) { console.log(`would create  ${d.name} (${d.neighborhood}, ${d.units.length} unit types)`); continue; }

      const slug = await uniqueSlug(prisma as unknown as PrismaService, slugify(d.name));
      const subdomain = !subdomainProblem(slug)
        && !(await prisma.property.findUnique({ where: { subdomain: slug }, select: { id: true } })) ? slug : null;
      const places = nearby(d);
      // One statement, so a failure leaves no half-filled draft behind.
      await prisma.property.create({
        data: {
          slug, subdomain, status: 'DRAFT', name: d.name, tagline: d.tagline, description: d.description, category: d.category,
          developerName: d.contact.ownerName,
          addressLine: d.addressLine, neighborhood: d.neighborhood, city: d.city ?? 'Nairobi', county: d.county ?? 'Nairobi County',
          latitude: d.latitude, longitude: d.longitude,
          priceFrom: d.priceFrom, priceTo: d.priceTo, currency: d.currency ?? 'KES',
          tags: d.units.map((u) => u.name), features: d.features, unitFeatures: d.unitFeatures, areaDescription: d.areaDescription,
          completionDate: d.completion ? new Date(`${d.completion}-01T00:00:00.000Z`) : undefined,
          submissionData: submissionData(d, places),
          managed: { create: { ...d.contact, notes, code: claimCode(), createdById: admin.id } },
          unitTypes: { create: d.units.map((u, order) => ({ ...u, order })) },
          amenities: { create: places },
        },
      });
      made += 1;
      console.log(`created ${d.name}: draft /${slug}`);
    }
    console.log(apply ? `\n${made} drafts created for ${admin.email}. They are not listed publicly and no emails were sent.`
      : '\nNothing was changed. Run again with --apply to create them.');
  } finally {
    await prisma.$disconnect();
  }
}

/**
 * A rental with its units, hidden until published. No development page: it
 * stands alone, like an agent's listing, with the owner as the contact.
 */
async function rental(prisma: PrismaClient, d: DraftRental, apply: boolean, adminId: string) {
  if (d.tagline.length > 200) throw new Error(`Tagline for ${d.name} is over 200 characters`);
  const notes = privateNotes(d);
  const existing = await prisma.rentListing.findFirst({ where: { name: { equals: d.name, mode: 'insensitive' } }, select: { slug: true, status: true } });
  if (existing) { console.log(`skip    ${d.name}: already there as /rent/${existing.slug} (${existing.status})`); return 0; }
  const rents = d.units.map((u) => u.pricePerMonth);
  if (!apply) { console.log(`would create  rental ${d.name} (${d.neighborhood}, ${d.units.length} unit types, ${d.contact.ownerKind ?? 'DEVELOPER'})`); return 0; }
  const slug = await uniqueRentSlug(prisma as unknown as PrismaService, slugify(d.name));
  await prisma.rentListing.create({
    data: {
      slug, name: d.name, tagline: d.tagline, description: d.description, category: d.category,
      status: 'ARCHIVED', furnishing: d.furnishing, minLeaseTerm: d.minLeaseTerm ?? 12,
      hideExactLocation: !!d.hideExactLocation, features: d.features,
      neighborhood: d.neighborhood, city: d.city ?? 'Nairobi', county: d.county ?? 'Nairobi County',
      latitude: d.latitude, longitude: d.longitude,
      priceFrom: Math.min(...rents), priceTo: Math.max(...rents) > Math.min(...rents) ? Math.max(...rents) : undefined,
      tags: d.units.map((u) => u.unitType),
      managerKind: d.contact.ownerKind === 'AGENCY' || d.contact.ownerKind === 'AGENT' ? 'AGENT' : d.contact.ownerKind === 'LANDLORD' ? 'OWNER' : 'DEVELOPER',
      managed: { create: { ...d.contact, notes, code: claimCode(), createdById: adminId } },
      rentUnits: {
        create: d.units.map((u) => ({
          label: u.label, unitType: u.unitType, bedrooms: u.bedrooms, bathrooms: u.bathrooms, sqm: u.sqm,
          pricePerMonth: u.pricePerMonth, furnishing: u.furnishing ?? d.furnishing, features: u.features ?? [],
          available: 1, total: 1,
        })),
      },
    },
  });
  console.log(`created rental ${d.name}: hidden /rent/${slug}`);
  return 1;
}

main().catch((err) => {
  console.error(`Seed failed: ${(err as Error).message}`);
  process.exit(1);
});
