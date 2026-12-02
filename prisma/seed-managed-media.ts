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
 */
import { gunzipSync } from 'zlib';
import type { ConfigService } from '@nestjs/config';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { StorageService, type UploadFolder } from '../src/media/storage.service.js';

interface Shot { file: number; title: string }
interface Bundle {
  files: { name: string; mime: string; data: string }[];
  listings: {
    name: string; hero: number; gallery: Shot[]; logo?: number; developerLogo?: number;
    types: { name: string; photos: Shot[]; plan?: number }[];
    plans: { file: number; name: string; bedrooms?: number; bathrooms?: number; sqm?: number }[];
    brochure?: { file: number; name: string };
    /** More PDFs for the listing's documents, such as floor plan packs. */
    documents?: { file: number; name: string }[];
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
      const up = async (i: number, folder: UploadFolder) => {
        const f = bundle.files[i];
        const buffer = Buffer.from(f.data, 'base64');
        for (let attempt = 1; ; attempt += 1) {
          try { return { ...(await storage.upload(folder, f.name, buffer, f.mime)), mimeType: f.mime }; }
          catch (err) {
            if (attempt === 3) throw err;
            await new Promise((r) => setTimeout(r, attempt * 2000));
          }
        }
      };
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
    console.log(apply ? `\n${done} drafts filled. Nothing was published and no emails were sent.` : '\nNothing was changed. Run again with --apply to upload.');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(`Failed: ${(err as Error).message}`);
  process.exit(1);
});
