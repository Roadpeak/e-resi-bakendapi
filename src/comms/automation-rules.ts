/**
 * The automatic emails: who each one is for, when it fits a person, and the
 * personal details it carries. Every rule works from that person's real
 * numbers; when the numbers don't support the email, `facts` returns null and
 * nothing is sent. The words are defaults; admins edit them in Emails →
 * Automatic, and the {{names}} below are filled per person.
 */
import { Prisma, UserRole } from '@prisma/client';
import type { PrismaService } from '../prisma/prisma.service.js';

export interface Ctx { prisma: PrismaService; app: string; now: Date }
export interface Who {
  id: string; email: string; firstName: string; lastName: string; role: UserRole;
  createdAt: Date; lastSeenAt: Date | null;
  agentProfile: { id: string; displayName: string; kybStatus: string; kybRejectionReason: string | null } | null;
  developerProfile: { id: string; companyName: string; kybStatus: string } | null;
}
export interface Facts {
  vars: Record<string, string>;
  /** Where the button goes for this person. */
  cta: string;
  /** One line for the admin log: what this email told them. */
  summary: string;
}
export interface Copy {
  subject: string; preheader: string; heading: string; body: string; ctaLabel: string;
  cooldownDays: number; maxPerPerson: number | null;
}
export interface Rule {
  key: string;
  name: string;
  group: 'PRO' | 'SEEKER';
  /** Plain words for the admin page. */
  when: string;
  roles: UserRole[];
  /** Lower goes first when a person fits several. */
  priority: number;
  /** Can follow another automatic email after one day instead of the usual rest. */
  urgent?: boolean;
  /** {{names}} this email can use, for the editor. */
  variables: { name: string; about: string }[];
  defaults: Copy;
  /** Shown in the preview when nobody fits right now. */
  sample: Facts;
  /** Ids of people who may fit, cheaply; `facts` decides. */
  candidates(ctx: Ctx): Promise<string[]>;
  facts(ctx: Ctx, who: Who): Promise<Facts | null>;
}

const DAY = 86_400_000;
const ago = (ctx: Ctx, days: number) => new Date(ctx.now.getTime() - days * DAY);
const LIVE_SALE = ['ACTIVE', 'OFF_PLAN'] as const;
const LIVE_RENT = ['AVAILABLE', 'PARTIALLY_AVAILABLE'] as const;
const LIMIT = 400;
export const AWAY_DAYS = 5;

const n = (v: number) => v.toLocaleString('en-US');
const plural = (v: number, one: string, many: string) => `${n(v)} ${v === 1 ? one : many}`;
/** Names go into markdown; keep them from breaking a link or turning bold. */
const clean = (s: string) => s.replace(/[[\]*{}()]/g, '').replace(/\s+/g, ' ').trim();
const daysSince = (ctx: Ctx, d: Date) => Math.max(1, Math.floor((ctx.now.getTime() - d.getTime()) / DAY));
const daysWord = (d: number) => (d >= 14 ? `${Math.floor(d / 7)} weeks` : plural(d, 'day', 'days'));

function money(v: number | null | undefined, currency = 'KES') {
  if (!v) return '';
  if (v >= 1_000_000) return `${currency} ${(v / 1_000_000).toFixed(v >= 10_000_000 ? 0 : 1).replace(/\.0$/, '')}M`;
  if (v >= 1_000) return `${currency} ${Math.round(v / 1_000)}K`;
  return `${currency} ${n(v)}`;
}

const isPro = (who: Who) => who.role === 'AGENT' || who.role === 'DEVELOPER';
const portal = (who: Who) => (who.role === 'AGENT' ? '/agent' : '/dashboard');
const newListing = (who: Who) => (who.role === 'AGENT' ? '/agent/listings/new' : '/dashboard/developments/new');

/** People an email may go to at all: active, and not someone else's team member. */
const people = (roles: UserRole[], pro: boolean): Prisma.UserWhereInput => ({
  role: { in: roles }, isActive: true, suspendedAt: null,
  ...(pro && { staffMembership: null }),
});

// ─── What an agent or developer has listed ─────────────────────────────────

interface Listings {
  sale: { id: string; name: string; slug: string; createdAt: Date; updatedAt: Date }[];
  rent: { id: string; name: string; slug: string; createdAt: Date; updatedAt: Date }[];
}
const pick = { id: true, name: true, slug: true, createdAt: true, updatedAt: true } as const;

async function listingsOf(ctx: Ctx, who: Who, liveOnly = true): Promise<Listings> {
  const a = who.agentProfile?.id; const d = who.developerProfile?.id;
  if (!a && !d) return { sale: [], rent: [] };
  const [sale, rent] = await Promise.all([
    ctx.prisma.property.findMany({
      where: { ...(a ? { listedByAgentId: a } : { developerId: d }), ...(liveOnly && { status: { in: [...LIVE_SALE] } }) },
      select: pick, take: 200,
    }),
    ctx.prisma.rentListing.findMany({
      where: { ...(a ? { OR: [{ listedByAgentId: a }, { managingAgentId: a }] } : { developerId: d }), ...(liveOnly && { status: { in: [...LIVE_RENT] } }) },
      select: pick, take: 200,
    }),
  ]);
  return { sale, rent };
}
const count = (l: Listings) => l.sale.length + l.rent.length;

async function activity(ctx: Ctx, l: Listings, since: Date, until = ctx.now) {
  const sale = l.sale.map((p) => p.id); const rent = l.rent.map((r) => r.id);
  if (!sale.length && !rent.length) return { views: 0, saves: 0, taps: 0, tours: 0, enquiries: 0 };
  const on = { OR: [{ propertyId: { in: sale } }, { rentListingId: { in: rent } }], createdAt: { gte: since, lt: until } };
  const [events, enquiries] = await Promise.all([
    ctx.prisma.analyticsEvent.groupBy({ by: ['type'], where: { ...on, type: { in: ['PAGE_VIEW', 'PROPERTY_SAVED', 'CONTACT_CLICK', 'TOUR_START'] } }, _count: { _all: true } }),
    ctx.prisma.inquiry.count({ where: on }),
  ]);
  const of = (t: string) => events.find((e) => e.type === t)?._count._all ?? 0;
  return { views: of('PAGE_VIEW'), saves: of('PROPERTY_SAVED'), taps: of('CONTACT_CLICK'), tours: of('TOUR_START'), enquiries };
}

/** Owners (as user ids) of listings matching these conditions. */
async function ownersOf(ctx: Ctx, sale: Prisma.PropertyWhereInput, rent: Prisma.RentListingWhereInput | null) {
  const [p, r] = await Promise.all([
    ctx.prisma.property.findMany({
      where: sale, take: 2000,
      select: { developer: { select: { userId: true } }, listedByAgent: { select: { userId: true } } },
    }),
    rent ? ctx.prisma.rentListing.findMany({
      where: rent, take: 2000,
      select: { developer: { select: { userId: true } }, listedByAgent: { select: { userId: true } }, managingAgent: { select: { userId: true } } },
    }) : [],
  ]);
  const ids = new Set<string>();
  for (const x of p) { const u = x.listedByAgent?.userId ?? x.developer?.userId; if (u) ids.add(u); }
  for (const x of r) { const u = x.managingAgent?.userId ?? x.listedByAgent?.userId ?? x.developer?.userId; if (u) ids.add(u); }
  return [...ids].slice(0, LIMIT * 2);
}

/** Honest words about how busy e-resi is, for people with nothing listed yet. */
async function demand(ctx: Ctx) {
  const views = await ctx.prisma.analyticsEvent.count({ where: { type: 'PAGE_VIEW', createdAt: { gte: ago(ctx, 7) } } });
  return views >= 200
    ? `Homes on e-resi were opened **${n(views)} times** in the last 7 days.`
    : 'People come to e-resi every day to look for their next home.';
}

const ids = async (ctx: Ctx, where: Prisma.UserWhereInput) =>
  (await ctx.prisma.user.findMany({ where, select: { id: true }, take: LIMIT, orderBy: { lastSeenAt: 'asc' } })).map((u) => u.id);

// ─── For seekers: homes worth showing them ─────────────────────────────────

/** Where this person has been looking: areas of homes they saved or opened. */
async function areasOf(ctx: Ctx, userId: string) {
  const [saved, viewed] = await Promise.all([
    ctx.prisma.savedProperty.findMany({ where: { userId }, select: { property: { select: { neighborhood: true } } }, take: 50 }),
    ctx.prisma.analyticsEvent.findMany({
      where: { userId, type: 'PAGE_VIEW', createdAt: { gte: ago(ctx, 90) } },
      select: { property: { select: { neighborhood: true } }, rentListing: { select: { neighborhood: true } } }, take: 200, orderBy: { createdAt: 'desc' },
    }),
  ]);
  const tally = new Map<string, number>();
  const add = (a?: string | null, w = 1) => { if (a) tally.set(a, (tally.get(a) ?? 0) + w); };
  saved.forEach((s) => add(s.property.neighborhood, 3));
  viewed.forEach((v) => add(v.property?.neighborhood ?? v.rentListing?.neighborhood));
  return [...tally.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k).slice(0, 3);
}

interface Home { name: string; url: string; area: string | null; line: string; inArea: boolean }

async function newHomes(ctx: Ctx, who: Who, since: Date) {
  const areas = await areasOf(ctx, who.id);
  const homes: Home[] = [];
  if (who.role === 'TENANT') {
    const rows = await ctx.prisma.rentListing.findMany({
      where: { status: { in: [...LIVE_RENT] }, createdAt: { gte: since } },
      select: { name: true, slug: true, neighborhood: true, priceFrom: true, currency: true }, orderBy: { createdAt: 'desc' }, take: 60,
    });
    for (const r of rows) homes.push({
      name: clean(r.name), url: `${ctx.app}/rent/${r.slug}`, area: r.neighborhood, inArea: !!r.neighborhood && areas.includes(r.neighborhood),
      line: [r.neighborhood, r.priceFrom ? `${money(r.priceFrom, r.currency ?? 'KES')} a month` : ''].filter(Boolean).join(' · '),
    });
  } else {
    const rows = await ctx.prisma.property.findMany({
      where: { status: { in: [...LIVE_SALE] }, createdAt: { gte: since }, savedBy: { none: { userId: who.id } } },
      select: { name: true, slug: true, neighborhood: true, priceFrom: true, currency: true, status: true, completionDate: true }, orderBy: { createdAt: 'desc' }, take: 60,
    });
    for (const p of rows) homes.push({
      name: clean(p.name), url: `${ctx.app}/${p.slug}`, area: p.neighborhood, inArea: !!p.neighborhood && areas.includes(p.neighborhood),
      line: [p.neighborhood, p.priceFrom ? `from ${money(p.priceFrom, p.currency ?? 'KES')}` : '',
        who.role === 'INVESTOR' && p.status === 'OFF_PLAN' ? (p.completionDate ? `off-plan, ready ${p.completionDate.toLocaleString('en-GB', { month: 'short', year: 'numeric' })}` : 'off-plan') : ''].filter(Boolean).join(' · '),
    });
  }
  // Their areas first, then the newest.
  homes.sort((a, b) => Number(b.inArea) - Number(a.inArea));
  return { homes, areas };
}

const list = (homes: Home[]) => homes.slice(0, 3).map((h) => `- [${h.name}](${h.url})${h.line ? ` · ${clean(h.line)}` : ''}`).join('\n');

const ROLE_WORD: Partial<Record<UserRole, string>> = { BUYER: 'homes for sale', INVESTOR: 'investment homes', TENANT: 'homes to rent' };
const ROLE_TIP: Partial<Record<UserRole, string>> = {
  BUYER: 'Take the 3D tour before you visit, then book a viewing straight from the page.',
  INVESTOR: 'Off-plan homes show their payment plans and completion dates, and you can follow building progress from the page.',
  TENANT: 'Every rental shows the monthly rent upfront, and you can message the agent or book a viewing straight from the page.',
};
const browse = (ctx: Ctx, who: Who) => `${ctx.app}${who.role === 'TENANT' ? '/rent' : '/properties'}`;

// ─── The rules ─────────────────────────────────────────────────────────────

const PRO: UserRole[] = ['AGENT', 'DEVELOPER'];
const SEEKERS: UserRole[] = ['BUYER', 'INVESTOR', 'TENANT'];
const V = (name: string, about: string) => ({ name, about });

export const RULES: Rule[] = [
  {
    key: 'pro-waiting-enquiries', name: 'People are waiting for a reply', group: 'PRO', priority: 1, urgent: true, roles: PRO,
    when: 'Someone enquired about their listing over a day ago and hasn’t had a reply.',
    variables: [V('waiting', '“3 people”'), V('names', '“Wanjiru, Brian and 1 other”'), V('oldest', 'how long the first has waited')],
    defaults: {
      subject: '{{firstName}}, {{waiting}} are waiting to hear from you',
      preheader: 'A quick reply is often what turns an enquiry into a viewing.',
      heading: '{{names}} asked about your homes',
      body: 'Hi {{firstName}},\n\n{{waiting}} reached out about your listings on e-resi and haven’t had an answer yet. The first one has been waiting {{oldest}}.\n\nPeople usually ask a few places at once, so whoever answers first tends to get the viewing. A short reply is enough to keep them with you.',
      ctaLabel: 'Reply now', cooldownDays: 3, maxPerPerson: null,
    },
    sample: { vars: { waiting: '3 people', names: 'Wanjiru, Brian and 1 other', oldest: '2 days' }, cta: '/agent/inquiries', summary: '3 enquiries waiting' },
    async candidates(ctx) {
      const open = { status: 'NEW' as const, createdAt: { lt: ago(ctx, 1), gte: ago(ctx, 30) } };
      return ownersOf(ctx, { inquiries: { some: open } }, { inquiries: { some: open } });
    },
    async facts(ctx, who) {
      if (!isPro(who)) return null;
      const l = await listingsOf(ctx, who, false);
      const rows = await ctx.prisma.inquiry.findMany({
        where: { status: 'NEW', createdAt: { lt: ago(ctx, 1), gte: ago(ctx, 30) }, OR: [{ propertyId: { in: l.sale.map((p) => p.id) } }, { rentListingId: { in: l.rent.map((r) => r.id) } }] },
        select: { name: true, createdAt: true }, orderBy: { createdAt: 'asc' }, take: 50,
      });
      if (!rows.length) return null;
      const first = rows.map((r) => clean(r.name).split(' ')[0]).filter(Boolean);
      const unique = [...new Set(first)];
      const names = unique.length <= 2 ? unique.join(' and ') || 'People'
        : `${unique.slice(0, 2).join(', ')} and ${plural(rows.length - 2, 'other', 'others')}`;
      return {
        vars: { waiting: plural(rows.length, 'person', 'people'), names, oldest: daysWord(daysSince(ctx, rows[0].createdAt)) },
        cta: `${ctx.app}${portal(who)}/inquiries`, summary: `${plural(rows.length, 'enquiry', 'enquiries')} waiting`,
      };
    },
  },
  {
    key: 'pro-finish-verification', name: 'Finish verification', group: 'PRO', priority: 2, roles: PRO,
    when: 'They joined over a day ago and haven’t sent their papers, or their papers were turned down.',
    variables: [V('status', 'where their check stands, in a sentence')],
    defaults: {
      subject: '{{firstName}}, one step left before clients can find you',
      preheader: 'Verified accounts get the blue check on every listing.',
      heading: 'Get your blue check',
      body: 'Hi {{firstName}},\n\n{{status}}\n\nOnce you’re verified, your listings show the blue check, so buyers and tenants know they’re dealing with a real {{company}}. It takes a few minutes.',
      ctaLabel: 'Finish verification', cooldownDays: 7, maxPerPerson: 3,
    },
    sample: { vars: { status: 'You haven’t sent your papers yet, so your account isn’t verified.' }, cta: '/agent/profile', summary: 'Not verified yet' },
    candidates: (ctx) => ids(ctx, {
      ...people(PRO, true), createdAt: { lt: ago(ctx, 1) },
      OR: [{ agentProfile: { kybStatus: { in: ['NOT_SUBMITTED', 'REJECTED'] } } }, { developerProfile: { kybStatus: { in: ['NOT_SUBMITTED', 'REJECTED'] } } }],
    }),
    async facts(ctx, who) {
      const kyb = who.agentProfile?.kybStatus ?? who.developerProfile?.kybStatus;
      if (kyb !== 'NOT_SUBMITTED' && kyb !== 'REJECTED') return null;
      return {
        vars: { status: kyb === 'REJECTED' ? 'We couldn’t approve the papers you sent last time. You can see why and send them again from your profile.' : 'You haven’t sent your papers yet, so your account isn’t verified.' },
        cta: `${ctx.app}${portal(who)}/profile`, summary: kyb === 'REJECTED' ? 'Papers turned down' : 'Papers not sent',
      };
    },
  },
  {
    key: 'pro-first-listing', name: 'Add your first listing', group: 'PRO', priority: 3, roles: PRO,
    when: 'They joined over 2 days ago and haven’t listed anything.',
    variables: [V('demand', 'how busy e-resi was this week, in a sentence'), V('daysIn', 'how long since they joined')],
    defaults: {
      subject: 'Your first listing is waiting, {{firstName}}',
      preheader: 'Clients are browsing. Give them something of yours to find.',
      heading: 'Clients would love to see your homes',
      body: 'Hi {{firstName}},\n\nYou joined e-resi {{daysIn}} ago, but you haven’t listed anything yet. {{demand}}\n\nYour first listing gets its own page with photos, a 3D tour and a chat button, and you can share it anywhere. Most people finish it in one sitting.',
      ctaLabel: 'Add a listing', cooldownDays: 7, maxPerPerson: 3,
    },
    sample: { vars: { demand: 'Homes on e-resi were opened **2,480 times** in the last 7 days.', daysIn: '4 days' }, cta: '/agent/listings/new', summary: 'No listings yet' },
    candidates: (ctx) => ids(ctx, {
      ...people(PRO, true), createdAt: { lt: ago(ctx, 2) },
      OR: [
        { role: 'AGENT', agentProfile: { ownedListings: { none: {} }, listedRentListings: { none: {} }, managedRentListings: { none: {} } } },
        { role: 'DEVELOPER', developerProfile: { properties: { none: {} }, rentListings: { none: {} } } },
      ],
    }),
    async facts(ctx, who) {
      if (count(await listingsOf(ctx, who, false))) return null;
      return { vars: { demand: await demand(ctx), daysIn: daysWord(daysSince(ctx, who.createdAt)) }, cta: `${ctx.app}${newListing(who)}`, summary: 'No listings yet' };
    },
  },
  {
    key: 'pro-away', name: 'While you were away', group: 'PRO', priority: 4, roles: PRO,
    when: `They haven’t been on e-resi for ${AWAY_DAYS}+ days and have live listings.`,
    variables: [V('daysAway', 'how long they’ve been away'), V('activity', 'a list of what happened on their listings'), V('listings', '“4 live listings”')],
    defaults: {
      subject: '{{firstName}}, here’s what happened while you were away',
      preheader: 'Your listings kept working. Come and see who was looking.',
      heading: 'Your listings kept working',
      body: 'Hi {{firstName}},\n\nIt’s been {{daysAway}} since you were last on e-resi. Here’s what happened on your {{listings}} since then:\n\n{{activity}}\n\nNew photos, a fresh price or one more listing gives people another reason to get in touch. Clients would love to see more from you.',
      ctaLabel: 'See your dashboard', cooldownDays: 10, maxPerPerson: null,
    },
    sample: { vars: { daysAway: '6 days', listings: '4 live listings', activity: '- **312** views\n- **9** saves\n- **3** new enquiries' }, cta: '/agent', summary: '312 views, 9 saves, 3 enquiries' },
    async candidates(ctx) {
      const away = ago(ctx, AWAY_DAYS);
      const owners = await ownersOf(ctx, { status: { in: [...LIVE_SALE] } }, { status: { in: [...LIVE_RENT] } });
      return ids(ctx, { id: { in: owners }, ...people(PRO, true), OR: [{ lastSeenAt: { lt: away } }, { lastSeenAt: null }] });
    },
    async facts(ctx, who) {
      const seen = who.lastSeenAt ?? who.createdAt;
      if (seen > ago(ctx, AWAY_DAYS)) return null;
      const l = await listingsOf(ctx, who);
      if (!count(l)) return null;
      const since = seen < ago(ctx, 30) ? ago(ctx, 30) : seen;
      const a = await activity(ctx, l, since);
      const lines = [
        a.views && `- **${n(a.views)}** ${a.views === 1 ? 'view' : 'views'}`,
        a.saves && `- **${n(a.saves)}** ${a.saves === 1 ? 'save' : 'saves'}`,
        a.tours && `- **${n(a.tours)}** ${a.tours === 1 ? 'tour started' : 'tours started'}`,
        a.taps && `- **${n(a.taps)}** ${a.taps === 1 ? 'tap' : 'taps'} on your phone or WhatsApp`,
        a.enquiries && `- **${n(a.enquiries)}** new ${a.enquiries === 1 ? 'enquiry' : 'enquiries'}`,
      ].filter(Boolean) as string[];
      const activityText = lines.length ? lines.join('\n') : '- Your listings stayed live the whole time, ready for the next person who looks.';
      return {
        vars: { daysAway: daysWord(daysSince(ctx, seen)), activity: activityText, listings: plural(count(l), 'live listing', 'live listings') },
        cta: `${ctx.app}${portal(who)}`, summary: lines.length ? lines.map((x) => x.replace(/^- |\*\*/g, '')).join(', ') : 'Away, quiet listings',
      };
    },
  },
  {
    key: 'pro-weekly-wins', name: 'Your good week', group: 'PRO', priority: 5, roles: PRO,
    when: 'Their listings were opened 20+ times in the last 7 days.',
    variables: [V('views', 'views this week'), V('change', 'how that compares with the week before, when it’s better'), V('top', 'their most-viewed listing'), V('topViews', 'its views')],
    defaults: {
      subject: 'Your listings were seen {{views}} times this week',
      preheader: 'Here’s how your week went on e-resi.',
      heading: '{{views}} views this week',
      body: 'Hi {{firstName}},\n\nPeople opened your listings **{{views}} times** in the last 7 days{{change}}. **{{top}}** led the way with {{topViews}} views.\n\nWhile people are looking, it’s a good time to add your next listing or a short reel, so there’s more of yours for them to find.',
      ctaLabel: 'See the numbers', cooldownDays: 7, maxPerPerson: null,
    },
    sample: { vars: { views: '148', change: ', up 35% on the week before', top: 'Riverside Gardens', topViews: '61' }, cta: '/agent/analytics', summary: '148 views this week' },
    async candidates(ctx) {
      const rows = await ctx.prisma.analyticsEvent.groupBy({
        by: ['propertyId'], where: { type: 'PAGE_VIEW', createdAt: { gte: ago(ctx, 7) }, propertyId: { not: null } }, _count: { _all: true },
      });
      const rent = await ctx.prisma.analyticsEvent.groupBy({
        by: ['rentListingId'], where: { type: 'PAGE_VIEW', createdAt: { gte: ago(ctx, 7) }, rentListingId: { not: null } }, _count: { _all: true },
      });
      const p = rows.filter((r) => r._count._all >= 3).map((r) => r.propertyId!);
      const r = rent.filter((x) => x._count._all >= 3).map((x) => x.rentListingId!);
      if (!p.length && !r.length) return [];
      return ownersOf(ctx, { id: { in: p }, status: { in: [...LIVE_SALE] } }, r.length ? { id: { in: r }, status: { in: [...LIVE_RENT] } } : null);
    },
    async facts(ctx, who) {
      const l = await listingsOf(ctx, who);
      if (!count(l)) return null;
      const [week, before] = await Promise.all([activity(ctx, l, ago(ctx, 7)), activity(ctx, l, ago(ctx, 14), ago(ctx, 7))]);
      if (week.views < 20) return null;
      const [ps, rs] = await Promise.all([
        ctx.prisma.analyticsEvent.groupBy({ by: ['propertyId'], where: { type: 'PAGE_VIEW', createdAt: { gte: ago(ctx, 7) }, propertyId: { in: l.sale.map((x) => x.id) } }, _count: { _all: true } }),
        ctx.prisma.analyticsEvent.groupBy({ by: ['rentListingId'], where: { type: 'PAGE_VIEW', createdAt: { gte: ago(ctx, 7) }, rentListingId: { in: l.rent.map((x) => x.id) } }, _count: { _all: true } }),
      ]);
      const all = [
        ...ps.map((x) => ({ name: l.sale.find((s) => s.id === x.propertyId)?.name, v: x._count._all })),
        ...rs.map((x) => ({ name: l.rent.find((s) => s.id === x.rentListingId)?.name, v: x._count._all })),
      ].sort((a, b) => b.v - a.v);
      const up = before.views >= 5 && week.views > before.views * 1.1 ? Math.round(((week.views - before.views) / before.views) * 100) : 0;
      return {
        vars: { views: n(week.views), change: up ? `, up ${up}% on the week before` : '', top: clean(all[0]?.name ?? 'Your top listing'), topViews: n(all[0]?.v ?? week.views) },
        cta: `${ctx.app}${portal(who)}/analytics`, summary: `${n(week.views)} views this week${up ? ` (+${up}%)` : ''}`,
      };
    },
  },
  {
    key: 'pro-post-more', name: 'List one more', group: 'PRO', priority: 6, roles: PRO,
    when: 'They have 1–3 live listings and haven’t added one in 3 weeks.',
    variables: [V('listings', '“2 live listings”'), V('demand', 'how busy e-resi was this week'), V('lastAdded', 'how long since their last new listing')],
    defaults: {
      subject: '{{firstName}}, clients would love to see more from you',
      preheader: 'One more listing is one more way for people to find you.',
      heading: 'Got another home to show?',
      body: 'Hi {{firstName}},\n\nYou have {{listings}} on e-resi, and your last new one went up {{lastAdded}} ago. {{demand}}\n\nEvery listing is another page people can find, save and share. If you have another home, unit or rental on your books, it only takes a few minutes to add.',
      ctaLabel: 'Add a listing', cooldownDays: 14, maxPerPerson: null,
    },
    sample: { vars: { listings: '2 live listings', demand: 'Homes on e-resi were opened **2,480 times** in the last 7 days.', lastAdded: '4 weeks' }, cta: '/agent/listings/new', summary: '2 listings, last added 4 weeks ago' },
    async candidates(ctx) {
      const owners = await ownersOf(ctx, { status: { in: [...LIVE_SALE] } }, { status: { in: [...LIVE_RENT] } });
      return ids(ctx, { id: { in: owners }, ...people(PRO, true), lastSeenAt: { gte: ago(ctx, 60) } });
    },
    async facts(ctx, who) {
      const all = await listingsOf(ctx, who, false);
      const live = await listingsOf(ctx, who);
      const c = count(live);
      if (c < 1 || c > 3) return null;
      const last = [...all.sale, ...all.rent].reduce((m, x) => (x.createdAt > m ? x.createdAt : m), new Date(0));
      if (last > ago(ctx, 21)) return null;
      return {
        vars: { listings: plural(c, 'live listing', 'live listings'), demand: await demand(ctx), lastAdded: daysWord(daysSince(ctx, last)) },
        cta: `${ctx.app}${newListing(who)}`, summary: `${plural(c, 'listing', 'listings')}, last added ${daysWord(daysSince(ctx, last))} ago`,
      };
    },
  },
  {
    key: 'pro-reels', name: 'Post a reel', group: 'PRO', priority: 7, roles: PRO,
    when: 'They have live listings but have never posted a reel.',
    variables: [V('top', 'one of their listings')],
    defaults: {
      subject: 'Show people around {{top}} in 45 seconds',
      preheader: 'Reels show up in the e-resi feed where people browse.',
      heading: 'Let people walk through {{top}}',
      body: 'Hi {{firstName}},\n\nA reel is a short video of a home: a walk from the door to the balcony, the view, the kitchen. Reels play in the e-resi feed, where people scroll through homes, and they link straight to your listing.\n\nYou can film one on your phone today.',
      ctaLabel: 'Post a reel', cooldownDays: 21, maxPerPerson: 3,
    },
    sample: { vars: { top: 'Riverside Gardens' }, cta: '/agent/reels', summary: 'No reels yet' },
    async candidates(ctx) {
      const owners = await ownersOf(ctx, { status: { in: [...LIVE_SALE] } }, { status: { in: [...LIVE_RENT] } });
      return ids(ctx, { id: { in: owners }, ...people(PRO, true), reels: { none: {} }, lastSeenAt: { gte: ago(ctx, 90) } });
    },
    async facts(ctx, who) {
      const l = await listingsOf(ctx, who);
      if (!count(l)) return null;
      const reels = await ctx.prisma.reel.count({ where: { OR: [{ ownerUserId: who.id }, ...(who.agentProfile ? [{ agentId: who.agentProfile.id }] : []), ...(who.developerProfile ? [{ developerId: who.developerProfile.id }] : [])] } });
      if (reels) return null;
      const top = [...l.sale, ...l.rent].sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())[0];
      return { vars: { top: clean(top.name) }, cta: `${ctx.app}${portal(who)}/reels`, summary: 'No reels yet' };
    },
  },
  {
    key: 'pro-refresh-listing', name: 'Freshen up a listing', group: 'PRO', priority: 8, roles: PRO,
    when: 'One of their live listings hasn’t been touched in 45+ days.',
    variables: [V('listing', 'the listing’s name'), V('age', 'how long since it was last updated')],
    defaults: {
      subject: 'Is {{listing}} still up to date?',
      preheader: 'A quick check keeps people trusting what they see.',
      heading: 'A quick check on {{listing}}',
      body: 'Hi {{firstName}},\n\n**{{listing}}** hasn’t been updated in {{age}}. If anything has changed, like the price, which units are left, new photos or building progress, people would love to see it.\n\nAn up-to-date listing is one people trust enough to call about.',
      ctaLabel: 'Update it', cooldownDays: 30, maxPerPerson: null,
    },
    sample: { vars: { listing: 'Riverside Gardens', age: '7 weeks' }, cta: '/agent/listings', summary: 'Riverside Gardens not updated in 7 weeks' },
    candidates: (ctx) => ownersOf(ctx, { status: { in: [...LIVE_SALE] }, updatedAt: { lt: ago(ctx, 45) } }, { status: { in: [...LIVE_RENT] }, updatedAt: { lt: ago(ctx, 45) } }),
    async facts(ctx, who) {
      const l = await listingsOf(ctx, who);
      const old = [...l.sale.map((x) => ({ ...x, rent: false })), ...l.rent.map((x) => ({ ...x, rent: true }))]
        .filter((x) => x.updatedAt < ago(ctx, 45)).sort((a, b) => a.updatedAt.getTime() - b.updatedAt.getTime())[0];
      if (!old) return null;
      const where = old.rent ? `${portal(who)}/rentals` : who.role === 'AGENT' ? `/agent/listings/${old.slug}` : `/dashboard/properties/${old.slug}`;
      const age = daysWord(daysSince(ctx, old.updatedAt));
      return { vars: { listing: clean(old.name), age }, cta: `${ctx.app}${where}`, summary: `${clean(old.name)} not updated in ${age}` };
    },
  },

  // ─── Buyers, investors and tenants ───────────────────────────────────────
  {
    key: 'seeker-saved-news', name: 'News on a home you saved', group: 'SEEKER', priority: 9, roles: ['BUYER', 'INVESTOR'],
    when: 'A development they saved posted building progress since they last visited.',
    variables: [V('listing', 'the home they saved'), V('update', 'the progress update’s title'), V('percent', 'how far along it is, in a sentence')],
    defaults: {
      subject: 'New progress at {{listing}}',
      preheader: 'A home you saved has an update.',
      heading: '{{listing}} has moved on',
      body: 'Hi {{firstName}},\n\nYou saved **{{listing}}**, and there’s news since you last looked: **{{update}}**. {{percent}}\n\nSee the latest photos, and if it’s still on your list, book a viewing or ask the team a question from the page.',
      ctaLabel: 'See the update', cooldownDays: 10, maxPerPerson: null,
    },
    sample: { vars: { listing: 'Riverside Gardens', update: 'Roof slab complete', percent: 'It’s now **70%** built.' }, cta: '/riverside-gardens', summary: 'Riverside Gardens: Roof slab complete' },
    candidates: (ctx) => ids(ctx, {
      ...people(['BUYER', 'INVESTOR'], false),
      savedProperties: { some: { property: { constructionUpdates: { some: { createdAt: { gte: ago(ctx, 30) } } } } } },
    }),
    async facts(ctx, who) {
      const seen = who.lastSeenAt ?? who.createdAt;
      const saved = await ctx.prisma.savedProperty.findMany({
        where: { userId: who.id, property: { status: { in: [...LIVE_SALE] } } },
        select: { createdAt: true, property: { select: { name: true, slug: true, constructionUpdates: { where: { createdAt: { gte: seen > ago(ctx, 30) ? seen : ago(ctx, 30) } }, orderBy: { createdAt: 'desc' }, take: 1, select: { title: true, percentComplete: true, createdAt: true } } } } },
      });
      const hit = saved.find((s) => s.property.constructionUpdates[0] && s.property.constructionUpdates[0].createdAt > s.createdAt);
      if (!hit) return null;
      const u = hit.property.constructionUpdates[0];
      return {
        vars: { listing: clean(hit.property.name), update: clean(u.title), percent: u.percentComplete > 0 ? `It’s now **${u.percentComplete}%** built.` : '' },
        cta: `${ctx.app}/${hit.property.slug}`, summary: `${clean(hit.property.name)}: ${clean(u.title)}`,
      };
    },
  },
  {
    key: 'seeker-new-homes', name: 'New homes since your last visit', group: 'SEEKER', priority: 10, roles: SEEKERS,
    when: `They haven’t been on e-resi for ${AWAY_DAYS}+ days and new homes went up since, picked from the areas they looked at.`,
    variables: [V('daysAway', 'how long they’ve been away'), V('newCount', '“12 new homes”'), V('areaLine', 'a line about the areas they looked at, when it fits'), V('homes', 'a list of up to 3 homes with links'), V('kind', '“homes for sale”, “homes to rent”…')],
    defaults: {
      subject: '{{firstName}}, {{newCount}} since you last looked',
      preheader: 'Fresh listings, picked for you.',
      heading: 'New on e-resi since you were here',
      body: 'Hi {{firstName}},\n\nIt’s been {{daysAway}} since your last visit, and {{newCount}} have gone up on e-resi since then{{areaLine}}. A few we think you’ll like:\n\n{{homes}}\n\nSave the ones you like, and we’ll keep you posted on them.',
      ctaLabel: 'See what’s new', cooldownDays: 7, maxPerPerson: null,
    },
    sample: { vars: { daysAway: '8 days', newCount: '12 new homes', areaLine: ', including 4 in Kilimani, where you’ve been looking', homes: '- [Riverside Gardens](https://e-resi.com) · Kilimani · from KES 8.5M\n- [The Cove](https://e-resi.com) · Westlands · from KES 12M', kind: 'homes for sale' }, cta: '/properties', summary: '12 new homes, 4 in Kilimani' },
    candidates: (ctx) => ids(ctx, { ...people(SEEKERS, false), OR: [{ lastSeenAt: { lt: ago(ctx, AWAY_DAYS) } }, { lastSeenAt: null }] }),
    async facts(ctx, who) {
      const seen = who.lastSeenAt ?? who.createdAt;
      if (seen > ago(ctx, AWAY_DAYS)) return null;
      const { homes, areas } = await newHomes(ctx, who, seen < ago(ctx, 45) ? ago(ctx, 45) : seen);
      if (!homes.length) return null;
      const near = homes.filter((h) => h.inArea);
      const topArea = areas.find((a) => near.some((h) => h.area === a));
      const inTop = topArea ? near.filter((h) => h.area === topArea).length : 0;
      const word = who.role === 'TENANT' ? ['new rental', 'new rentals'] : ['new home', 'new homes'];
      return {
        vars: {
          daysAway: daysWord(daysSince(ctx, seen)), newCount: plural(homes.length, word[0], word[1]), homes: list(homes),
          areaLine: topArea && homes.length > 1 ? `, including ${inTop} in ${clean(topArea)}, where you’ve been looking` : '',
          kind: ROLE_WORD[who.role] ?? 'homes',
        },
        cta: browse(ctx, who), summary: `${plural(homes.length, word[0], word[1])}${topArea ? `, ${inTop} in ${clean(topArea)}` : ''}`,
      };
    },
  },
  {
    key: 'seeker-saved-follow-up', name: 'Still thinking about it?', group: 'SEEKER', priority: 11, roles: SEEKERS,
    when: 'They saved a home 3+ days ago but haven’t asked about it or booked a viewing.',
    variables: [V('listing', 'the home they saved'), V('savedAgo', 'how long ago they saved it'), V('others', 'a line about their other saved homes')],
    defaults: {
      subject: 'Still thinking about {{listing}}?',
      preheader: 'Book a viewing or ask a question, it’s free.',
      heading: '{{listing}} is still on your list',
      body: 'Hi {{firstName}},\n\nYou saved **{{listing}}** {{savedAgo}} ago.{{others}} If it’s still on your mind, the next step is easy: take the tour again, ask the team a question, or book a viewing at a time that suits you.\n\nAsking costs nothing and there’s no obligation.',
      ctaLabel: 'Take another look', cooldownDays: 14, maxPerPerson: 3,
    },
    sample: { vars: { listing: 'Riverside Gardens', savedAgo: '5 days', others: ' You have 2 other homes saved too.' }, cta: '/riverside-gardens', summary: 'Saved Riverside Gardens 5 days ago' },
    candidates: (ctx) => ids(ctx, { ...people(SEEKERS, false), savedProperties: { some: { createdAt: { lt: ago(ctx, 3), gte: ago(ctx, 60) } } } }),
    async facts(ctx, who) {
      const saved = await ctx.prisma.savedProperty.findMany({
        where: { userId: who.id, property: { status: { in: [...LIVE_SALE] } } }, orderBy: { createdAt: 'desc' },
        select: { createdAt: true, propertyId: true, property: { select: { name: true, slug: true } } },
      });
      const asked = new Set([
        ...(await ctx.prisma.inquiry.findMany({ where: { userId: who.id, propertyId: { not: null } }, select: { propertyId: true } })).map((i) => i.propertyId),
        ...(await ctx.prisma.booking.findMany({ where: { userId: who.id }, select: { propertyId: true } })).map((b) => b.propertyId),
      ]);
      const pickOne = saved.find((s) => !asked.has(s.propertyId) && s.createdAt < ago(ctx, 3) && s.createdAt >= ago(ctx, 60));
      if (!pickOne) return null;
      const others = saved.length - 1;
      return {
        vars: { listing: clean(pickOne.property.name), savedAgo: daysWord(daysSince(ctx, pickOne.createdAt)), others: others > 0 ? ` You have ${plural(others, 'other home', 'other homes')} saved too.` : '' },
        cta: `${ctx.app}/${pickOne.property.slug}`, summary: `Saved ${clean(pickOne.property.name)} ${daysWord(daysSince(ctx, pickOne.createdAt))} ago`,
      };
    },
  },
  {
    key: 'seeker-come-back', name: 'We haven’t seen you', group: 'SEEKER', priority: 12, roles: SEEKERS,
    when: `They haven’t been on e-resi for ${AWAY_DAYS}+ days (sent when there’s nothing newer to tell them).`,
    variables: [V('daysAway', 'how long they’ve been away'), V('tip', 'a tip for their role'), V('kind', '“homes for sale”, “homes to rent”…'), V('liveCount', 'how many homes are on e-resi now, in a sentence')],
    defaults: {
      subject: 'Your next home could be one tap away, {{firstName}}',
      preheader: 'Pick up where you left off.',
      heading: 'Come back and have a look',
      body: 'Hi {{firstName}},\n\nIt’s been {{daysAway}} since you were on e-resi. {{liveCount}}\n\n{{tip}}',
      ctaLabel: 'Browse homes', cooldownDays: 14, maxPerPerson: 4,
    },
    sample: { vars: { daysAway: '9 days', tip: ROLE_TIP.BUYER!, kind: 'homes for sale', liveCount: 'There are **240 homes for sale** on e-resi right now.' }, cta: '/properties', summary: 'Away 9 days' },
    candidates: (ctx) => ids(ctx, { ...people(SEEKERS, false), OR: [{ lastSeenAt: { lt: ago(ctx, AWAY_DAYS) } }, { lastSeenAt: null }] }),
    async facts(ctx, who) {
      const seen = who.lastSeenAt ?? who.createdAt;
      if (seen > ago(ctx, AWAY_DAYS)) return null;
      const live = who.role === 'TENANT'
        ? await ctx.prisma.rentListing.count({ where: { status: { in: [...LIVE_RENT] } } })
        : await ctx.prisma.property.count({ where: { status: { in: who.role === 'INVESTOR' ? ['OFF_PLAN', 'ACTIVE'] : [...LIVE_SALE] } } });
      const kind = ROLE_WORD[who.role] ?? 'homes';
      return {
        vars: {
          daysAway: daysWord(daysSince(ctx, seen)), tip: ROLE_TIP[who.role] ?? ROLE_TIP.BUYER!, kind,
          liveCount: live >= 10 ? `There are **${n(live)} ${kind}** on e-resi right now.` : `New ${kind} go up on e-resi every week.`,
        },
        cta: browse(ctx, who), summary: `Away ${daysWord(daysSince(ctx, seen))}`,
      };
    },
  },
  {
    key: 'seeker-getting-started', name: 'Getting started', group: 'SEEKER', priority: 13, roles: SEEKERS,
    when: 'They joined 2–10 days ago and haven’t saved or asked about anything yet.',
    variables: [V('tip', 'a tip for their role'), V('kind', '“homes for sale”, “homes to rent”…')],
    defaults: {
      subject: 'Three ways to find your place faster, {{firstName}}',
      preheader: 'Tours, saves and chat: how people use e-resi.',
      heading: 'Make e-resi work for you',
      body: 'Hi {{firstName}},\n\nThanks for joining e-resi. Here’s how people find {{kind}} here:\n\n- **Take the tour.** Walk through a home in 3D before you visit.\n- **Save what you like.** We’ll tell you when something changes.\n- **Ask straight away.** Message the team or book a viewing from any listing.\n\n{{tip}}',
      ctaLabel: 'Start browsing', cooldownDays: 30, maxPerPerson: 1,
    },
    sample: { vars: { tip: ROLE_TIP.INVESTOR!, kind: 'investment homes' }, cta: '/properties', summary: 'New, nothing saved yet' },
    candidates: (ctx) => ids(ctx, { ...people(SEEKERS, false), createdAt: { lt: ago(ctx, 2), gte: ago(ctx, 10) }, savedProperties: { none: {} }, inquiries: { none: {} } }),
    async facts(ctx, who) {
      if (who.createdAt > ago(ctx, 2) || who.createdAt < ago(ctx, 10)) return null;
      const [s, i] = await Promise.all([ctx.prisma.savedProperty.count({ where: { userId: who.id } }), ctx.prisma.inquiry.count({ where: { userId: who.id } })]);
      if (s || i) return null;
      return { vars: { tip: ROLE_TIP[who.role] ?? ROLE_TIP.BUYER!, kind: ROLE_WORD[who.role] ?? 'homes' }, cta: browse(ctx, who), summary: 'New, nothing saved yet' };
    },
  },
];

export const RULE = new Map(RULES.map((r) => [r.key, r]));

// ─── Owners e-resi lists for (not on e-resi yet) ─────────────────────────────

export interface OwnerRule {
  key: string; kind: 'REMINDER' | 'UNFINISHED'; name: string; when: string;
  variables: { name: string; about: string }[]; defaults: Copy;
}
const OWNER_VARS = [
  V('name', 'the listing'), V('firstName', 'the contact’s first name'), V('company', 'the owner'),
  V('activity', 'its numbers since listing, or that it’s live and waiting'), V('since', 'how long it has been listed'),
  V('views', 'total views'), V('who', '“buyers” or “tenants”'),
];
export const OWNER_RULES: OwnerRule[] = [
  {
    key: 'owner-claim-unfinished', kind: 'UNFINISHED', name: 'Nearly there',
    when: 'They opened their claim link over a day ago but didn’t finish signing up. Sent once.',
    variables: OWNER_VARS,
    defaults: {
      subject: 'You were nearly there with {{name}}', preheader: '', heading: 'Finish taking over {{name}}',
      body: 'You opened the link to manage {{name}} on e-resi but didn’t finish signing up.\n\n{{activity}} Anything {{who}} send about it is kept for you, ready as soon as you sign up.\n\nIt only takes a couple of minutes. If something stopped you, contact us on e-resi.com and we’ll help.',
      ctaLabel: 'Sign up and manage it', cooldownDays: 30, maxPerPerson: 1,
    },
  },
  {
    key: 'owner-claim-reminder', kind: 'REMINDER', name: 'Claim your listing',
    when: 'Their listing has been live a week or more and they haven’t claimed it.',
    variables: OWNER_VARS,
    defaults: {
      subject: '{{firstName}}, {{name}} is ready for you on e-resi', preheader: '', heading: '{{name}} is waiting for you',
      body: '{{activity}}\n\nRight now our team looks after it and answers {{who}} for you. Sign up to take it over: see who is interested, reply to them yourself, and update prices, units and photos whenever you like.\n\nIt takes about two minutes, and the listing stays live exactly as it is.',
      ctaLabel: 'Sign up and manage it', cooldownDays: 10, maxPerPerson: 3,
    },
  },
];
export const OWNER_RULE = new Map(OWNER_RULES.map((r) => [r.key, r]));
