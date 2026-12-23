/**
 * Create personal partner invites for agencies and agents the team researched.
 *
 *   node dist/prisma/seed-invites.js < batch.json            # shows what it would do
 *   node dist/prisma/seed-invites.js --apply < batch.json    # creates the invites
 *
 * The list comes in on stdin, so the contacts never enter this repository.
 * Each entry: { kind: 'AGENT'|'DEVELOPER', agentKind?: 'COMPANY'|'INDIVIDUAL',
 * name, contactName?, email, phone?, area?, source, notes? }.
 *
 * Email is required. Anyone already on e-resi, already invited (any invite to
 * that address that isn't revoked), or who asked us to stop emailing them is
 * skipped, so a batch can be run again safely. Invites are created with
 * automatic emails on: nothing is sent until automatic emails are switched on
 * in Admin → Emails → Automatic, and then within its invitation limit per day.
 */
import { randomBytes } from 'crypto';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';

interface Entry {
  kind: 'AGENT' | 'DEVELOPER'; agentKind?: 'COMPANY' | 'INDIVIDUAL';
  name: string; contactName?: string; email: string; phone?: string; area?: string; source: string; notes?: string;
}

const APPLY = process.argv.includes('--apply');
const REFERRER = 'e-resi team';
const ALPHABET = 'abcdefghijkmnpqrstuvwxyz23456789';
const EMAIL = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;

const code = () => { let c = ''; for (const b of randomBytes(10)) c += ALPHABET[b % ALPHABET.length]; return c; };

function message(e: Entry) {
  const where = e.area ? ` in ${e.area}` : '';
  if (e.kind === 'DEVELOPER') {
    return `We'd love to have ${e.name} on e-resi. Every development gets its own website, verified agents can sell your units on a commission you set, and every enquiry lands in one inbox. It's free to start, and you're verified the moment you sign up.`;
  }
  return e.agentKind === 'INDIVIDUAL'
    ? `We came across your work${where} and would love to have you on e-resi. You get a free website with your listings, developers' units to sell on commission with your buyers protected, and every enquiry in one inbox. No commissions to e-resi, and you're verified the moment you sign up.`
    : `We came across ${e.name}${where} and would love to have your agency on e-resi. You get a free website with all your listings, developers' units to sell on commission with your buyers protected, team logins, and every enquiry in one inbox. No commissions to e-resi, and you're verified the moment you sign up.`;
}

async function readStdin() {
  const chunks: Buffer[] = [];
  for await (const c of process.stdin) chunks.push(c as Buffer);
  return Buffer.concat(chunks).toString('utf8');
}

async function main() {
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });
  try {
    const list = JSON.parse(await readStdin()) as Entry[];
    const admin = await prisma.user.findFirst({ where: { email: 'info@e-resi.com' }, select: { id: true } })
      ?? await prisma.user.findFirst({ where: { role: 'ADMIN' }, orderBy: { createdAt: 'asc' }, select: { id: true } });
    if (!admin) throw new Error('No admin account to create the invites under');

    const emails = list.map((e) => e.email?.trim().toLowerCase()).filter(Boolean);
    const [users, invites, stopped] = await Promise.all([
      prisma.user.findMany({ where: { email: { in: emails } }, select: { email: true } }),
      prisma.partnerInvite.findMany({ where: { email: { in: emails }, status: { not: 'REVOKED' } }, select: { email: true } }),
      prisma.emailSuppression.findMany({ where: { email: { in: emails } }, select: { email: true } }),
    ]);
    const taken = new Map<string, string>();
    for (const u of users) taken.set(u.email.toLowerCase(), 'already on e-resi');
    for (const i of invites) if (i.email) taken.set(i.email.toLowerCase(), 'already invited');
    for (const s of stopped) taken.set(s.email.toLowerCase(), 'asked us to stop emailing');

    let made = 0;
    const skipped: Record<string, number> = {};
    for (const e of list) {
      const email = e.email?.trim().toLowerCase();
      const why = !email || !EMAIL.test(email) ? 'no valid email'
        : !e.name?.trim() ? 'no name'
          : taken.get(email);
      if (why) { skipped[why] = (skipped[why] ?? 0) + 1; continue; }
      taken.set(email!, 'twice in this batch');
      const kind = e.kind === 'DEVELOPER' ? 'DEVELOPER' : 'AGENT';
      const agentKind = kind === 'AGENT' ? (e.agentKind ?? 'COMPANY') : null;
      console.log(`${APPLY ? 'create' : 'would create'}  ${kind === 'AGENT' ? (agentKind === 'COMPANY' ? 'agency' : 'agent ') : 'devel.'}  ${e.name}  <${email}>`);
      made += 1;
      if (!APPLY) continue;
      let c = code();
      while (await prisma.partnerInvite.findUnique({ where: { code: c }, select: { id: true } })) c = code();
      await prisma.partnerInvite.create({
        data: {
          code: c, kind, agentKind, name: e.name.trim().slice(0, 120), contactName: e.contactName?.trim().slice(0, 80) || null,
          email, phone: e.phone?.trim().slice(0, 30) || null, message: message(e), referrer: REFERRER,
          notes: [e.area && `Area: ${e.area}`, e.notes].filter(Boolean).join('\n') || null,
          source: e.source.slice(0, 300), autoEmails: true, createdById: admin.id,
        },
      });
    }
    console.log(`\n${APPLY ? 'Created' : 'Would create'} ${made} invites.`);
    for (const [why, n] of Object.entries(skipped)) console.log(`Skipped ${n}: ${why}`);
    if (!APPLY) console.log('\nDry run. Add --apply to create them.');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
