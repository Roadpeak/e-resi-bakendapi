/**
 * Attach prepared photos, logos, floor plans and brochures to managed drafts.
 *
 *   node dist/prisma/seed-managed-media.js < batch-2.json.gz            # shows what it would do
 *   node dist/prisma/seed-managed-media.js --apply < batch-2.json.gz    # uploads and attaches
 *
 * The bundle comes in on stdin, so developers' images never enter this
 * repository. It is built by hand from each developer's own site.
 *
 * Only a managed draft with no cover and no media is filled; anything the team
 * has already started on, or published, is left alone. Uploads happen first and
 * the database is written in one go, so a failed run can simply be repeated.
 *
 * A bundle marked `"mode": "add"` tops up listings that are already in use,
 * live ones included. It only adds: covers, photos, plans and logos that exist
 * stay as they are, and anything already there by name is skipped. The
 * corrections it makes are listed in the bundle, each against the old value.
 */
import { gunzipSync } from 'zlib';
import type { ConfigService } from '@nestjs/config';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { StorageService, type UploadFolder } from '../src/media/storage.service.js';

interface Shot { file: number; title: string }
interface Bundle {
  mode?: 'add';
  files: { name: string; mime: string; data: string }[];
  listings: {
    /** A rental (RentListing), filled with a cover and photos only. */
    rent?: boolean;
    name: string; hero: number; gallery: Shot[]; logo?: number; developerLogo?: number;
    types: { name: string; photos: Shot[]; plan?: number }[];
    plans: { file: number; name: string; bedrooms?: number; bathrooms?: number; sqm?: number }[];
    brochure?: { file: number; name: string };
    /** More PDFs for the listing's documents, such as floor plan packs. */
    documents?: { file: number; name: string }[];
    /** Add mode: amenities to append, and corrections applied only over the old value. */
    features?: string[];
    baths?: [type: string, was: number, now: number][];
    captions?: [was: string, now: string][];
    /** Add mode: a logo to use instead of one that cannot be seen, matched by its address. */
    replaceLogo?: { file: number; was: string };
  }[];
}

/** Facts the floor plans settled. Applied only while the seeded value is still there. */
const FIXES: Record<string, { baths?: [type: string, was: number, now: number][]; notes?: [was: string, now: string][] }> = {
  'Seasons Riverside': {
    baths: [['2 Bedroom · 96 sqm', 2, 1]],
    notes: [['Bathrooms are from an agent’s floor plans; the 2 bedroom apartments are an estimate.', 'Bathrooms are from floor plans.']],
  },
  'Pandora Residences': {
    baths: [['3 Bedroom + Study + DSQ · 156 sqm', 1, 3], ['3 Bedroom + Study + DSQ · 161 sqm', 1, 3], ['4 Bedroom + DSQ · 213 sqm', 1, 4]],
    notes: [['BATHROOMS are not published for any home and default to 1. Fill them in from the floor plans before publishing.',
      'BATHROOMS are counted from the developer’s floor plans, without the DSQ’s. The 4 bedroom plan is the 194 sqm home in Tower 2, so confirm the 213 sqm one.']],
  },
  'Stellar Bay': {
    notes: [['The prospect list had inquiries@stellarbay.net, which the site does not show.', 'Its brochure shows inquiries@stellarbay.net instead, so try both. The brochure also says 741 homes, not 697.']],
  },
};

async function stdin() {
  if (process.stdin.isTTY) throw new Error('Pass the bundle on stdin');
  const chunks: Buffer[] = [];
  for await (const c of process.stdin) chunks.push(c as Buffer);
  return JSON.parse(gunzipSync(Buffer.concat(chunks)).toString('utf8')) as Bundle;
}

type Db = InstanceType<typeof PrismaClient>;

/** Tops up one listing that is already in use. */
async function addTo(prisma: Db, storage: StorageService, bundle: Bundle, l: Bundle['listings'][number], apply: boolean) {
  const p = await prisma.property.findFirst({
    where: { name: { equals: l.name, mode: 'insensitive' } },
    include: { managed: true, media: true, floorPlans: true, unitTypes: { include: { media: true } } },
  });
  if (!p?.managed || p.managed.status !== 'MANAGED') { console.log(`skip  ${l.name}: not a listing we manage`); return false; }
  const managed = p.managed;
  const same = (a?: string | null, b?: string | null) => (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase();
  const renamed = (t: string | null) => l.captions?.find(([was]) => same(was, t))?.[1] ?? t;

  const gallery = l.gallery.filter((g) => !p.media.some((m) => same(renamed(m.title), g.title)));
  const plans = l.plans.filter((x) => !p.floorPlans.some((f) => same(f.name, x.name)));
  const logo = l.logo !== undefined && !p.media.some((m) => m.title === '__logo__') ? l.logo : undefined;
  const swap = l.replaceLogo && p.media.find((m) => m.title === '__logo__' && m.url === l.replaceLogo?.was);
  const developerLogo = l.developerLogo !== undefined && !managed.logoUrl ? l.developerLogo : undefined;
  const types = l.types.flatMap((t) => {
    const row = p.unitTypes.find((u) => u.name === t.name);
    if (!row) { console.log(`      ${l.name}: no home type called ${t.name}`); return []; }
    return [{ row, photos: row.media.length ? [] : t.photos, plan: row.floorPlanUrl ? undefined : t.plan }];
  }).filter((t) => t.photos.length || t.plan !== undefined);
  const features = (l.features ?? []).filter((f) => !p.features.some((x) => same(x, f)));
  const baths = (l.baths ?? []).filter(([n, was]) => p.unitTypes.some((u) => u.name === n && u.bathrooms === was));
  const captions = (l.captions ?? []).filter(([was]) => p.media.some((m) => same(m.title, was)));

  const parts = [
    [gallery.length, 'photos'], [types.reduce((n, t) => n + t.photos.length, 0), 'home type photos'],
    [plans.length, 'floor plans'], [types.filter((t) => t.plan !== undefined).length, 'home type plans'],
    [Number(logo !== undefined) + Number(!!swap) + Number(developerLogo !== undefined), 'logos'], [features.length, 'amenities'],
    [baths.length, 'bathroom corrections'], [captions.length, 'captions'],
  ].filter(([n]) => n).map(([n, what]) => `${n} ${what}`).join(', ');
  if (!parts) { console.log(`skip  ${l.name}: nothing to add`); return false; }
  if (!apply) { console.log(`would add to ${l.name} (${p.status}): ${parts}`); return false; }

  const up = (i: number, folder: UploadFolder) => upload(storage, bundle.files[i], folder);
  const photo = async (s: Shot, at: { propertyId: string } | { unitTypeId: string }, order: number) => {
    const { url, sizeBytes, mimeType } = await up(s.file, s.title === '__logo__' ? 'logos' : 'properties');
    return { ...at, type: 'PHOTO' as const, url, title: s.title, order, sizeBytes, mimeType };
  };
  const last = Math.max(-1, ...p.media.filter((m) => m.title !== '__logo__').map((m) => m.order));
  const media = [];
  for (const [i, g] of gallery.entries()) media.push(await photo(g, { propertyId: p.id }, last + 1 + i));
  if (logo !== undefined) media.push(await photo({ file: logo, title: '__logo__' }, { propertyId: p.id }, 999));
  const swapUrl = swap && l.replaceLogo ? (await up(l.replaceLogo.file, 'logos')).url : undefined;
  const developerLogoUrl = developerLogo === undefined ? undefined : (await up(developerLogo, 'logos')).url;
  const planRows = [];
  for (const [i, { file, ...x }] of plans.entries()) {
    planRows.push({ ...x, order: p.floorPlans.length + i, propertyId: p.id, imageUrl: (await up(file, 'properties')).url });
  }
  const typeRows = [];
  for (const t of types) {
    const rows = [];
    for (const [i, s] of t.photos.entries()) rows.push(await photo(s, { unitTypeId: t.row.id }, i));
    media.push(...rows);
    typeRows.push({
      id: t.row.id, coverImageUrl: t.row.coverImageUrl ? undefined : rows[0]?.url,
      floorPlanUrl: t.plan === undefined ? undefined : (await up(t.plan, 'properties')).url,
    });
  }
  const data = p.submissionData as { development?: { unitLayouts?: { name: string; bathrooms: string }[] } } | null;
  for (const [name, , now] of baths) {
    const row = data?.development?.unitLayouts?.find((u) => u.name === name);
    if (row) row.bathrooms = String(now);
  }

  await prisma.$transaction([
    prisma.property.update({
      where: { id: p.id },
      data: { ...(features.length ? { features: [...p.features, ...features] } : {}), ...(baths.length && data ? { submissionData: data } : {}) },
    }),
    prisma.mediaAsset.createMany({ data: media }),
    prisma.floorPlan.createMany({ data: planRows }),
    ...typeRows.map(({ id, ...d }) => prisma.unitType.update({ where: { id }, data: d })),
    ...baths.map(([name, was, now]) => prisma.unitType.updateMany({ where: { propertyId: p.id, name, bathrooms: was }, data: { bathrooms: now } })),
    ...captions.map(([was, now]) => prisma.mediaAsset.updateMany({ where: { propertyId: p.id, title: was }, data: { title: now } })),
    ...(swap && swapUrl ? [prisma.mediaAsset.update({ where: { id: swap.id }, data: { url: swapUrl } })] : []),
    ...(developerLogoUrl ? [prisma.managedListing.update({ where: { id: managed.id }, data: { logoUrl: developerLogoUrl } })] : []),
  ]);
  console.log(`added to ${l.name}: ${parts}`);
  return true;
}

async function upload(storage: StorageService, f: Bundle['files'][number], folder: UploadFolder) {
  const buffer = Buffer.from(f.data, 'base64');
  for (let attempt = 1; ; attempt += 1) {
    try { return { ...(await storage.upload(folder, f.name, buffer, f.mime)), mimeType: f.mime }; }
    catch (err) {
      if (attempt === 3) throw err;
      await new Promise((r) => setTimeout(r, attempt * 2000));
    }
  }
}

/** A hidden managed rental with no pictures yet: its cover, photos and the owner's logo. */
async function fillRental(prisma: PrismaClient, storage: StorageService, bundle: Bundle, l: Bundle['listings'][number], apply: boolean) {
  const r = await prisma.rentListing.findFirst({
    where: { name: { equals: l.name, mode: 'insensitive' } },
    include: { managed: true, _count: { select: { media: true } } },
  });
  if (!r) { console.log(`skip  ${l.name}: rental not found`); return false; }
  if (!r.managed || r.managed.status !== 'MANAGED' || r.status !== 'ARCHIVED') { console.log(`skip  ${l.name}: not a hidden managed rental (${r.status})`); return false; }
  if (r.heroImageUrl || r._count.media) { console.log(`skip  ${l.name}: it already has photos`); return false; }
  const summary = `${l.gallery.length + 1} photos${l.developerLogo === undefined ? '' : ', logo'}`;
  if (!apply) { console.log(`would add to rental ${l.name}: ${summary}`); return false; }
  const hero = (await upload(storage, bundle.files[l.hero], 'properties')).url;
  const media = [];
  for (const [order, g] of l.gallery.entries()) {
    const { url, sizeBytes, mimeType } = await upload(storage, bundle.files[g.file], 'properties');
    media.push({ rentListingId: r.id, type: 'PHOTO' as const, url, title: g.title, order, sizeBytes, mimeType });
  }
  const logo = l.developerLogo === undefined || r.managed.logoUrl ? undefined : (await upload(storage, bundle.files[l.developerLogo], 'logos')).url;
  await prisma.$transaction([
    prisma.rentListing.update({ where: { id: r.id }, data: { heroImageUrl: hero } }),
    prisma.mediaAsset.createMany({ data: media }),
    ...(logo ? [prisma.managedListing.update({ where: { id: r.managed.id }, data: { logoUrl: logo } })] : []),
  ]);
  console.log(`added to rental ${l.name}: ${summary}`);
  return true;
}

async function main() {
  const apply = process.argv.includes('--apply');
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  const bundle = await stdin();
  const storage = new StorageService({ get: (k: string, d?: string) => process.env[k] ?? d } as unknown as ConfigService);
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
  try {
    let done = 0;
    for (const l of bundle.listings) {
      if (bundle.mode === 'add') { if (await addTo(prisma, storage, bundle, l, apply)) done += 1; continue; }
      if (l.rent) { if (await fillRental(prisma, storage, bundle, l, apply)) done += 1; continue; }
      const p = await prisma.property.findFirst({
        where: { name: { equals: l.name, mode: 'insensitive' } },
        include: { managed: true, unitTypes: { include: { _count: { select: { media: true } } } }, _count: { select: { media: true, floorPlans: true } } },
      });
      if (!p) { console.log(`skip  ${l.name}: not found`); continue; }
      const managed = p.managed;
      if (p.status !== 'DRAFT' || !managed) { console.log(`skip  ${l.name}: not a managed draft (${p.status})`); continue; }
      if (p.heroImageUrl || p._count.media || p._count.floorPlans || p.unitTypes.some((t) => t._count.media || t.coverImageUrl || t.floorPlanUrl)) {
        console.log(`skip  ${l.name}: it already has photos or plans`); continue;
      }
      const types = l.types.map((t) => ({ ...t, row: p.unitTypes.find((u) => u.name === t.name) }));
      const missing = types.filter((t) => !t.row).map((t) => t.name);
      const photos = l.gallery.length + types.reduce((n, t) => n + (t.row ? t.photos.length : 0), 1);
      const summary = `${photos} photos, ${l.plans.length} floor plans${l.logo === undefined && l.developerLogo === undefined ? '' : ', logo'}${l.brochure ? ', brochure' : ''}${l.documents?.length ? `, ${l.documents.length} more PDF` : ''}`
        + (missing.length ? ` (no home type called ${missing.join(', ')})` : '');
      if (!apply) { console.log(`would add to ${l.name}: ${summary}`); continue; }

      // Each row gets its own copy: deleting one in admin deletes its file.
      const up = (i: number, folder: UploadFolder) => upload(storage, bundle.files[i], folder);
      const shots = async (list: Shot[], at: { propertyId: string } | { unitTypeId: string }) => {
        const rows = [];
        for (const [order, s] of list.entries()) {
          const { url: src, sizeBytes, mimeType } = await up(s.file, 'properties');
          rows.push({ ...at, type: 'PHOTO' as const, url: src, title: s.title, order, sizeBytes, mimeType });
        }
        return rows;
      };

      const hero = (await up(l.hero, 'properties')).url;
      const media = await shots(l.gallery, { propertyId: p.id });
      if (l.logo !== undefined) {
        const { url: src, sizeBytes, mimeType } = await up(l.logo, 'logos');
        media.push({ propertyId: p.id, type: 'PHOTO', url: src, title: '__logo__', order: 999, sizeBytes, mimeType });
      }
      const developerLogo = l.developerLogo === undefined ? undefined : (await up(l.developerLogo, 'logos')).url;
      const plans = [];
      for (const [order, { file, ...plan }] of l.plans.entries()) {
        plans.push({ ...plan, order, propertyId: p.id, imageUrl: (await up(file, 'properties')).url });
      }
      const typeRows = [];
      for (const t of types) {
        if (!t.row) continue;
        const rows = await shots(t.photos, { unitTypeId: t.row.id });
        typeRows.push({
          id: t.row.id, rows, coverImageUrl: rows[0]?.url,
          floorPlanUrl: t.plan === undefined ? undefined : (await up(t.plan, 'properties')).url,
        });
      }
      const pdfs = [];
      for (const d of [...(l.brochure ? [l.brochure] : []), ...(l.documents ?? [])]) pdfs.push({ ...(await up(d.file, 'documents')), name: d.name });

      const fix = FIXES[p.name];
      const notes = (fix?.notes ?? []).reduce((n, [was, now]) => n.replace(was, now), managed.notes ?? '');
      const layouts = fix?.baths ?? [];
      const data = p.submissionData as { development?: { heroImageUrl?: string; unitLayouts?: { name: string; bathrooms: string }[] } } | null;
      if (data?.development) {
        data.development.heroImageUrl = hero;
        for (const [name, , now] of layouts) {
          const row = data.development.unitLayouts?.find((u) => u.name === name);
          if (row) row.bathrooms = String(now);
        }
      }

      await prisma.$transaction([
        prisma.property.update({ where: { id: p.id }, data: { heroImageUrl: hero, ...(data ? { submissionData: data } : {}) } }),
        prisma.mediaAsset.createMany({ data: [...media, ...typeRows.flatMap((t) => t.rows)] }),
        prisma.floorPlan.createMany({ data: plans }),
        ...typeRows.map(({ id, coverImageUrl, floorPlanUrl }) => prisma.unitType.update({ where: { id }, data: { coverImageUrl, floorPlanUrl } })),
        ...layouts.map(([name, was, now]) => prisma.unitType.updateMany({ where: { propertyId: p.id, name, bathrooms: was }, data: { bathrooms: now } })),
        prisma.managedListing.update({ where: { id: managed.id }, data: { ...(developerLogo ? { logoUrl: developerLogo } : {}), ...(notes.length <= 2000 ? { notes } : {}) } }),
        ...(pdfs.length && managed.createdById ? [prisma.document.createMany({
          data: pdfs.map((d) => ({ propertyId: p.id, userId: managed.createdById as string, name: d.name, url: d.url, type: d.mimeType, sizeBytes: d.sizeBytes })),
        })] : []),
      ]);
      done += 1;
      console.log(`added to ${l.name}: ${summary}`);
    }
    console.log(apply ? `\n${done} listings ${bundle.mode === 'add' ? 'topped up' : 'filled'}. Nothing was published and no emails were sent.` : '\nNothing was changed. Run again with --apply to upload.');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(`Failed: ${(err as Error).message}`);
  process.exit(1);
});
