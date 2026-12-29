/**
 * The automatic emails: who each one is for, when it fits a person, and the
 * personal details it carries. Every rule works from that person's real
 * numbers; when the numbers don't support the email, `facts` returns null and
 * nothing is sent. The words are defaults; admins edit them in Emails →
 * Automatic, and the {{names}} below are filled per person.
 */
import { Prisma, UserRole } from '@prisma/client';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { TourKind } from '../managed-listings/claim-tour.js';
import type { InviteMailKind } from '../invites/invite-tour.js';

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
  /** false: email only, never on the notifications page (it's for people who are away). */
  inApp?: boolean;
  /** {{names}} this email can use, for the editor. */
  variables: { name: string; about: string }[];
  defaults: Copy;
  /** Shown in the preview when nobody fits right now. */
  sample: Facts;
  /** A picture showing the feature (web public/email/features/<demo>.png), shown above the words. */
  demo?: string;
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
  // Areas of reels they asked the advisor about.
  const asked = await ctx.prisma.interestSignal.findMany({ where: { userId, createdAt: { gte: ago(ctx, 90) } }, select: { neighborhood: true }, take: 50 });
  asked.forEach((a) => add(a.neighborhood, 3));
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


// ─── Listing websites ──────────────────────────────────────────────────────

/** The web catalogue has more than 20 designs (web lib/branding/templates.ts); say so without a number that goes stale. */
const SITE_TEMPLATES = 'more than 20';
const SITE_EXAMPLES = 'Dark Luxury, Showcase and Prestige';

/** A listing website nobody has touched: standard design, nothing restyled, rearranged or reworded. */
const UNTOUCHED = {
  OR: [{ templateKey: null }, { templateKey: 'CLASSIC' }],
  brandColor: null, brandFont: null, heroStyle: null, ctaLabel: null, navbarStyle: null,
  sectionOrder: { isEmpty: true }, hiddenSections: { isEmpty: true }, sectionCopy: { equals: Prisma.AnyNull },
} satisfies Prisma.PropertyWhereInput;

interface Site {
  name: string; slug: string; createdAt: Date; customDomain: string | null; templateKey: string | null;
  brandColor: string | null; brandFont: string | null; heroStyle: string | null; ctaLabel: string | null; navbarStyle: string | null;
  sectionOrder: string[]; hiddenSections: string[]; sectionCopy: Prisma.JsonValue;
}
const untouched = (s: Site) => (!s.templateKey || s.templateKey === 'CLASSIC') && !s.brandColor && !s.brandFont && !s.heroStyle
  && !s.ctaLabel && !s.navbarStyle && !s.sectionOrder.length && !s.hiddenSections.length && (s.sectionCopy == null);

/** Their own live developments or listings, oldest first, with what the website editor changes. */
async function sitesOf(ctx: Ctx, who: Who): Promise<Site[]> {
  const a = who.agentProfile?.id; const d = who.developerProfile?.id;
  if (!a && !d) return [];
  return ctx.prisma.property.findMany({
    where: { ...(a ? { listedByAgentId: a } : { developerId: d }), status: { in: [...LIVE_SALE] } },
    select: { name: true, slug: true, createdAt: true, customDomain: true, templateKey: true, brandColor: true, brandFont: true, heroStyle: true, ctaLabel: true, navbarStyle: true, sectionOrder: true, hiddenSections: true, sectionCopy: true },
    orderBy: { createdAt: 'asc' }, take: 100,
  });
}
/** Where the owner edits a listing's website. */
const siteLink = (who: Who, slug: string, page: 'customise' | 'domain') =>
  who.role === 'AGENT' ? `/agent/listings/${slug}/${page}` : `/dashboard/properties/${slug}/${page}`;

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
    key: 'pro-reels-listing', name: 'A reel for a listing', group: 'PRO', priority: 7, roles: PRO,
    when: 'They have a live listing with no reel linked to it (whether or not they have posted reels before).',
    variables: [V('top', 'a listing with no reel'), V('others', 'how many more listings have no reel, in a sentence')],
    defaults: {
      subject: 'Post a reel of {{top}} so buyers find it',
      preheader: 'Film it on your phone, link {{top}} to it, and it shows in the feed buyers scroll.',
      heading: '{{top}} needs a reel',
      body: 'Hi {{firstName}},\n\n**{{top}}** doesn’t have a reel yet. Reels are short videos of a home, and they play in the e-resi feed where buyers and tenants scroll through homes every day.\n\nFilm 30 to 45 seconds on your phone: the entrance, the living room, the view, the kitchen. When you post it, **choose {{top}} as the home it shows**. Then everyone who watches can tap straight through to the listing, and the reel brings it in front of people browsing who would never have searched for it.{{others}}',
      ctaLabel: 'Post a reel', cooldownDays: 14, maxPerPerson: 4,
    },
    sample: { vars: { top: 'Riverside Gardens', others: ' 3 more of your listings have no reel yet either.' }, cta: '/agent/reels?new=1', summary: 'Riverside Gardens has no reel' },
    async candidates(ctx) {
      const owners = await ownersOf(ctx, { status: { in: [...LIVE_SALE] }, reels: { none: { status: 'PUBLISHED' } } }, { status: { in: [...LIVE_RENT] }, reels: { none: { status: 'PUBLISHED' } } });
      return ids(ctx, { id: { in: owners }, ...people(PRO, true), lastSeenAt: { gte: ago(ctx, 90) } });
    },
    async facts(ctx, who) {
      const l = await listingsOf(ctx, who);
      if (!count(l)) return null;
      const [saleReels, rentReels] = await Promise.all([
        ctx.prisma.reel.findMany({ where: { status: 'PUBLISHED', propertyId: { in: l.sale.map((p) => p.id) } }, select: { propertyId: true } }),
        ctx.prisma.reel.findMany({ where: { status: 'PUBLISHED', rentListingId: { in: l.rent.map((r) => r.id) } }, select: { rentListingId: true } }),
      ]);
      const has = new Set([...saleReels.map((r) => r.propertyId), ...rentReels.map((r) => r.rentListingId)]);
      // The newest listing without one first: it is the one most worth showing off.
      const bare = [...l.sale, ...l.rent].filter((x) => !has.has(x.id)).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      if (!bare.length) return null;
      const more = bare.length - 1;
      return {
        vars: { top: clean(bare[0].name), others: more ? ` ${plural(more, 'more of your listings has', 'more of your listings have')} no reel yet either.` : '' },
        cta: `${ctx.app}${portal(who)}/reels?new=1`, summary: `${clean(bare[0].name)} has no reel${more ? ` (+${more} more)` : ''}`,
      };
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

  // ─── Features they haven't tried ─────────────────────────────────────────
  {
    key: 'pro-feature-team', name: 'Add your team', group: 'PRO', priority: 8.1, roles: PRO,
    when: 'A developer or agency with live listings or recent enquiries who hasn’t added anyone to their team.',
    variables: [V('listings', '“6 live listings”'), V('enquiries', 'enquiries in the last 30 days, in a sentence'), V('team', '“agents”, “sales team”…')],
    defaults: {
      subject: '{{firstName}}, you don’t have to do it all yourself',
      preheader: 'Add your team to e-resi, each with the pages they need.',
      heading: 'Bring your team in',
      body: 'Hi {{firstName}},\n\n{{company}} has {{listings}} on e-resi.{{enquiries}} That’s a lot for one login.\n\nWith **Team**, you invite your {{team}} by email and choose exactly which pages each person can open: listings, enquiries, chats, viewings. Everyone works from their own login, replies reach buyers faster, and you can see who did what.\n\nIt takes a minute to invite the first person.',
      ctaLabel: 'Add your team', cooldownDays: 45, maxPerPerson: 2,
    },
    sample: { vars: { listings: '6 live listings', enquiries: ' 14 people enquired in the last 30 days.', team: 'sales team' }, cta: '/dashboard/team', summary: '6 listings, no team' },
    candidates: (ctx) => ids(ctx, {
      ...people(PRO, true), lastSeenAt: { gte: ago(ctx, 60) },
      OR: [
        { role: 'DEVELOPER', developerProfile: { staff: { none: { status: { not: 'REVOKED' } } } } },
        { role: 'AGENT', agentProfile: { kind: 'COMPANY', staff: { none: { status: { not: 'REVOKED' } } } } },
      ],
    }),
    async facts(ctx, who) {
      const dev = who.developerProfile?.id; const agent = who.agentProfile?.id;
      if (agent) {
        const a = await ctx.prisma.agentProfile.findUnique({ where: { id: agent }, select: { kind: true } });
        if (a?.kind !== 'COMPANY') return null;
      }
      const team = await ctx.prisma.developerStaff.count({ where: { ...(dev ? { developerId: dev } : { agentId: agent }), status: { not: 'REVOKED' } } });
      if (team) return null;
      const l = await listingsOf(ctx, who);
      const act = await activity(ctx, l, ago(ctx, 30));
      if (!count(l) && act.enquiries < 3) return null;
      return {
        vars: {
          listings: plural(count(l), 'live listing', 'live listings'),
          enquiries: act.enquiries ? ` ${plural(act.enquiries, 'person', 'people')} enquired in the last 30 days.` : '',
          team: dev ? 'sales team' : 'agents',
        },
        cta: `${ctx.app}${portal(who)}/team`, summary: `${plural(count(l), 'listing', 'listings')}, no team`,
      };
    },
  },
  {
    key: 'pro-feature-website', name: 'Your own website', group: 'PRO', priority: 8.2, roles: ['AGENT'],
    when: 'An agent with live listings whose own website isn’t switched on.',
    variables: [V('listings', '“6 live listings”'), V('address', 'the free address they could use')],
    defaults: {
      subject: '{{firstName}}, your listings deserve a home of their own',
      preheader: 'A website with your name on it, filled with your listings.',
      heading: 'Your own website, ready in minutes',
      body: 'Hi {{firstName}},\n\nYou have {{listings}} on e-resi. With your own website, they all live under your name at an address like **{{address}}**, always up to date, with your colours, your photo and your reels.\n\nPut it on your business card, your WhatsApp status and your social pages. Buyers who come through it reach you, not anyone else.',
      ctaLabel: 'Set up my website', cooldownDays: 45, maxPerPerson: 2,
    },
    sample: { vars: { listings: '6 live listings', address: 'aminahomes.e-resi.com' }, cta: '/agent/website', summary: 'No website yet' },
    async candidates(ctx) {
      const owners = await ownersOf(ctx, { status: { in: [...LIVE_SALE] } }, { status: { in: [...LIVE_RENT] } });
      return ids(ctx, { id: { in: owners }, ...people(['AGENT'], true), agentProfile: { siteActivatedAt: null }, lastSeenAt: { gte: ago(ctx, 60) } });
    },
    async facts(ctx, who) {
      if (!who.agentProfile) return null;
      const a = await ctx.prisma.agentProfile.findUnique({ where: { id: who.agentProfile.id }, select: { siteActivatedAt: true, siteHandle: true, displayName: true } });
      if (!a || a.siteActivatedAt) return null;
      const l = await listingsOf(ctx, who);
      if (!count(l)) return null;
      const handle = (a.siteHandle ?? a.displayName).toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 24) || 'yourname';
      return { vars: { listings: plural(count(l), 'live listing', 'live listings'), address: `${handle}.e-resi.com` }, cta: `${ctx.app}/agent/website`, summary: 'No website yet' };
    },
  },
  {
    key: 'pro-feature-open-to-agents', name: 'Let agents sell it', group: 'PRO', priority: 8.3, roles: ['DEVELOPER'],
    when: 'A developer with live developments who hasn’t opened any to agents or partnered with one.',
    variables: [V('listing', 'one of their developments'), V('agents', 'how many verified agents are on e-resi, in a sentence')],
    defaults: {
      subject: 'Let agents help you sell {{listing}}',
      preheader: 'Set your commission once; verified agents ask to sell it.',
      heading: 'More people selling {{listing}}',
      body: 'Hi {{firstName}},\n\nYou can open **{{listing}}** to agents on e-resi. You set the commission and how many agents you want; verified agents ask to sell it and you choose who.{{agents}}\n\nEach agent shares their own link, so you see exactly who brought every buyer, and you both see the same record of every sale.',
      ctaLabel: 'Open it to agents', cooldownDays: 45, maxPerPerson: 2,
    },
    sample: { vars: { listing: 'Riverside Gardens', agents: ' There are 40 verified agents on e-resi today.' }, cta: '/dashboard/mandates', summary: 'Not open to agents' },
    candidates: (ctx) => ids(ctx, {
      ...people(['DEVELOPER'], true), lastSeenAt: { gte: ago(ctx, 60) },
      developerProfile: { mandates: { none: {} }, agentPartnerships: { none: {} }, properties: { some: { status: { in: [...LIVE_SALE] } } } },
    }),
    async facts(ctx, who) {
      const dev = who.developerProfile?.id; if (!dev) return null;
      const [mandates, partners] = await Promise.all([ctx.prisma.mandate.count({ where: { developerId: dev } }), ctx.prisma.agentPartnership.count({ where: { developerId: dev } })]);
      if (mandates || partners) return null;
      const l = await listingsOf(ctx, who);
      if (!l.sale.length) return null;
      const agents = await ctx.prisma.agentProfile.count({ where: { kybStatus: 'APPROVED', isListed: true } });
      return {
        vars: { listing: clean(l.sale[0].name), agents: agents >= 10 ? ` There are ${n(agents)} verified agents on e-resi today.` : '' },
        cta: `${ctx.app}/dashboard/mandates`, summary: 'Not open to agents',
      };
    },
  },
  {
    key: 'pro-feature-own-address', name: 'An address for your development', group: 'PRO', priority: 8.4, roles: ['DEVELOPER'],
    when: 'A developer whose live developments don’t have their own web address yet.',
    variables: [V('listing', 'the development'), V('example', 'an example address')],
    defaults: {
      subject: 'Give {{listing}} an address of its own',
      preheader: 'Easy to remember, easy to print on a billboard.',
      heading: '{{listing}}, at its own address',
      body: 'Hi {{firstName}},\n\n**{{listing}}** already has its own website on e-resi. Give it an address of its own, like **{{example}}**, and put it on your billboards, brochures and adverts.\n\nGet a new address through us and we set it all up, or connect one you already own: we show you what to change, or do it with you.',
      ctaLabel: 'Choose an address', cooldownDays: 60, maxPerPerson: 1,
    },
    sample: { vars: { listing: 'Riverside Gardens', example: 'riversidegardens.co.ke' }, cta: '/dashboard/properties', summary: 'No own address' },
    candidates: (ctx) => ids(ctx, {
      ...people(['DEVELOPER'], true), lastSeenAt: { gte: ago(ctx, 60) },
      developerProfile: { properties: { some: { status: { in: [...LIVE_SALE] }, customDomain: null }, none: { customDomain: { not: null } } } },
    }),
    async facts(ctx, who) {
      const dev = who.developerProfile?.id; if (!dev) return null;
      const props = await ctx.prisma.property.findMany({ where: { developerId: dev, status: { in: [...LIVE_SALE] } }, select: { name: true, slug: true, customDomain: true }, orderBy: { createdAt: 'asc' } });
      if (!props.length || props.some((p) => p.customDomain)) return null;
      const p = props[0];
      return {
        vars: { listing: clean(p.name), example: `${p.slug.replace(/-/g, '')}.co.ke` },
        cta: `${ctx.app}/dashboard/properties/${p.slug}/domain`, summary: `${clean(p.name)}: no own address`,
      };
    },
  },
  {
    key: 'pro-feature-developments', name: 'Developments open to agents', group: 'PRO', priority: 8.5, roles: ['AGENT'],
    when: 'An agent who has never asked to sell a development, while some are open to agents.',
    variables: [V('open', 'how many developments are open'), V('best', 'the highest commission on offer'), V('example', 'one open development')],
    defaults: {
      subject: '{{open}} open to agents on e-resi right now',
      preheader: 'Commission agreed upfront. Ask to sell the ones you like.',
      heading: 'New homes to sell, commission agreed first',
      body: 'Hi {{firstName}},\n\nDevelopers on e-resi open their projects to agents, with the commission shown upfront. Right now there are {{open}}, with commission up to **{{best}}**, including **{{example}}**.\n\nAsk to sell the ones that suit your buyers. Once a developer accepts you, the development joins your listings with a link that’s only yours, and every buyer who comes through it is credited to you.',
      ctaLabel: 'See what’s open', cooldownDays: 30, maxPerPerson: 3,
    },
    sample: { vars: { open: '8 developments', best: '3%', example: 'Riverside Gardens' }, cta: '/agent/mandates', summary: '8 developments open, never asked' },
    async candidates(ctx) {
      if (!(await ctx.prisma.mandate.count({ where: { status: 'OPEN' } }))) return [];
      return ids(ctx, {
        ...people(['AGENT'], true), lastSeenAt: { gte: ago(ctx, 60) },
        agentProfile: { kybStatus: 'APPROVED', mandateRequests: { none: {} }, partnerships: { none: {} } },
      });
    },
    async facts(ctx, who) {
      const agent = who.agentProfile?.id; if (!agent || who.agentProfile?.kybStatus !== 'APPROVED') return null;
      const [asked, partners, open] = await Promise.all([
        ctx.prisma.mandateRequest.count({ where: { agentId: agent } }),
        ctx.prisma.agentPartnership.count({ where: { agentId: agent } }),
        ctx.prisma.mandate.findMany({ where: { status: 'OPEN', property: { status: { in: [...LIVE_SALE] } } }, select: { commissionPercent: true, property: { select: { name: true } } }, orderBy: { commissionPercent: 'desc' }, take: 50 }),
      ]);
      if (asked || partners || !open.length) return null;
      return {
        vars: { open: plural(open.length, 'development', 'developments'), best: `${open[0].commissionPercent}%`, example: clean(open[0].property.name) },
        cta: `${ctx.app}/agent/mandates`, summary: `${plural(open.length, 'development', 'developments')} open, never asked`,
      };
    },
  },

  // ─── Websites: every listing has one, so tell people what they can do with it ─
  {
    key: 'pro-site-intro', name: 'Every listing has a website', group: 'PRO', priority: 8.05, roles: PRO,
    when: 'Has a live development or listing whose website they have never touched: standard design, no colours or sections changed, no own address.',
    variables: [V('listing', 'one of their listings'), V('address', 'where its website is live now'), V('templates', 'how many designs there are')],
    defaults: {
      subject: '{{firstName}}, {{listing}} already has its own website',
      preheader: 'Built automatically in seconds. Make it yours and connect your own domain.',
      heading: 'Did you know {{listing}} has its own website?',
      body: 'Hi {{firstName}},\n\nEvery development you list on e-resi gets its own world-class website, built automatically within seconds. **{{listing}}**’s is live right now at {{address}}.\n\nMake it yours: pick from {{templates}} designs, set your colours and fonts, choose which sections show and rewrite any heading. Then connect your own domain so buyers type your name, not ours.\n\nIt costs nothing extra and keeps itself up to date: change a price or add photos and the website changes with it.',
      ctaLabel: 'Customise the website', cooldownDays: 60, maxPerPerson: 1,
    },
    sample: { vars: { listing: 'Riverside Gardens', address: 'e-resi.com/riverside-gardens', templates: SITE_TEMPLATES }, cta: '/dashboard/properties/riverside-gardens/customise', summary: 'Riverside Gardens: website never customised' },
    candidates: async (ctx) => ids(ctx, { id: { in: await ownersOf(ctx, { status: { in: [...LIVE_SALE] }, customDomain: null, ...UNTOUCHED }, null) }, ...people(PRO, true), lastSeenAt: { gte: ago(ctx, 60) } }),
    async facts(ctx, who) {
      const sites = await sitesOf(ctx, who);
      if (!sites.length || sites.some((s) => !untouched(s) || s.customDomain)) return null;
      const s = sites[0];
      return {
        vars: { listing: clean(s.name), address: `[e-resi.com/${s.slug}](${ctx.app}/${s.slug})`, templates: SITE_TEMPLATES },
        cta: `${ctx.app}${siteLink(who, s.slug, 'customise')}`, summary: `${clean(s.name)}: website never customised`,
      };
    },
  },
  {
    key: 'pro-site-save-money', name: 'Don’t pay for a property website', group: 'PRO', priority: 8.1, roles: PRO,
    when: 'Listed something in the last 30 days and has not customised its website yet.',
    variables: [V('listing', 'their newest listing')],
    defaults: {
      subject: 'Don’t pay for {{listing}}’s website',
      preheader: 'It was built the moment you listed it. Five minutes makes it yours.',
      heading: 'Your next property website is already built',
      body: 'Hi {{firstName}},\n\nA website for a new project usually takes weeks and costs a lot. **{{listing}}** got one on e-resi within seconds of being listed, at no extra cost, with tours, floor plans, prices, enquiries and viewing bookings built in.\n\nSpend five minutes making it yours: a design that suits the project, your colours, your own domain. Then put the money you saved into marketing.',
      ctaLabel: 'Make it mine', cooldownDays: 30, maxPerPerson: 3,
    },
    sample: { vars: { listing: 'Riverside Gardens' }, cta: '/dashboard/properties/riverside-gardens/customise', summary: 'Riverside Gardens: new, website not customised' },
    candidates: async (ctx) => ids(ctx, { id: { in: await ownersOf(ctx, { status: { in: [...LIVE_SALE] }, createdAt: { gte: ago(ctx, 30) }, ...UNTOUCHED }, null) }, ...people(PRO, true), lastSeenAt: { gte: ago(ctx, 60) } }),
    async facts(ctx, who) {
      const s = (await sitesOf(ctx, who)).filter((x) => x.createdAt >= ago(ctx, 30) && untouched(x)).sort((a, b) => +b.createdAt - +a.createdAt)[0];
      if (!s) return null;
      return { vars: { listing: clean(s.name) }, cta: `${ctx.app}${siteLink(who, s.slug, 'customise')}`, summary: `${clean(s.name)}: new, website not customised` };
    },
  },
  {
    key: 'pro-site-templates', name: 'Try a new website design', group: 'PRO', priority: 8.6, roles: PRO,
    when: 'Every live listing is still on the standard design, and they have either changed something else on the website or listed it 3+ weeks ago.',
    variables: [V('listing', 'the listing to restyle'), V('templates', 'how many designs there are'), V('examples', 'a few design names')],
    defaults: {
      subject: 'Try a new look for {{listing}}',
      preheader: '{{templates}} website designs, previewed with your own photos.',
      heading: '{{templates}} designs, one click each',
      body: 'Hi {{firstName}},\n\n**{{listing}}** is still on our standard website design. You can switch it to any of {{templates}} designs, like {{examples}}, and preview each one with your own photos and prices before you choose.\n\nYour content, tours and enquiry forms come with you. Only the look changes, and you can switch back any time.',
      ctaLabel: 'Browse designs', cooldownDays: 45, maxPerPerson: 2,
    },
    sample: { vars: { listing: 'Riverside Gardens', templates: SITE_TEMPLATES, examples: SITE_EXAMPLES }, cta: '/dashboard/properties/riverside-gardens/customise', summary: 'Riverside Gardens: still on the standard design' },
    candidates: async (ctx) => ids(ctx, { id: { in: await ownersOf(ctx, { status: { in: [...LIVE_SALE] }, OR: [{ templateKey: null }, { templateKey: 'CLASSIC' }] }, null) }, ...people(PRO, true), lastSeenAt: { gte: ago(ctx, 60) } }),
    async facts(ctx, who) {
      const sites = await sitesOf(ctx, who);
      if (!sites.length || sites.some((s) => s.templateKey && s.templateKey !== 'CLASSIC')) return null;
      // Someone who has already tinkered is the warmest; otherwise give a new listing three weeks first.
      const s = sites.find((x) => !untouched(x)) ?? sites.find((x) => x.createdAt <= ago(ctx, 21));
      if (!s) return null;
      return {
        vars: { listing: clean(s.name), templates: SITE_TEMPLATES, examples: SITE_EXAMPLES },
        cta: `${ctx.app}${siteLink(who, s.slug, 'customise')}`, summary: `${clean(s.name)}: still on the standard design`,
      };
    },
  },
  {
    key: 'pro-site-agent-listing-domain', name: 'Your own domain for a listing', group: 'PRO', priority: 8.45, roles: ['AGENT'],
    when: 'An agent whose own live listings have no web address of their own.',
    variables: [V('listing', 'one of their listings'), V('example', 'an example address')],
    defaults: {
      subject: 'Put {{listing}} on its own domain',
      preheader: 'Its website is ready. Give it an address you can print.',
      heading: '{{listing}}, at its own address',
      body: 'Hi {{firstName}},\n\n**{{listing}}** already has its own website on e-resi. Connect a domain like **{{example}}** and put it on your signboards, flyers and WhatsApp status.\n\nBuy a new address through us and we set it all up, or connect one you already own: we show you what to change, or do it with you.',
      ctaLabel: 'Connect a domain', cooldownDays: 60, maxPerPerson: 1,
    },
    sample: { vars: { listing: 'Kileleshwa 3 bed', example: 'kileleshwa3bed.co.ke' }, cta: '/agent/listings/kileleshwa-3-bed/domain', summary: 'Listing has no own address' },
    candidates: (ctx) => ids(ctx, {
      ...people(['AGENT'], true), lastSeenAt: { gte: ago(ctx, 60) },
      agentProfile: { ownedListings: { some: { status: { in: [...LIVE_SALE] }, customDomain: null }, none: { customDomain: { not: null } } } },
    }),
    async facts(ctx, who) {
      const sites = await sitesOf(ctx, who);
      if (!sites.length || sites.some((s) => s.customDomain)) return null;
      const s = sites[0];
      return { vars: { listing: clean(s.name), example: `${s.slug.replace(/-/g, '')}.co.ke` }, cta: `${ctx.app}/agent/listings/${s.slug}/domain`, summary: `${clean(s.name)}: no own address` };
    },
  },
  {
    key: 'pro-site-agent-template', name: 'A new look for your agent website', group: 'PRO', priority: 8.7, roles: ['AGENT'],
    when: 'An agent whose website has been on for 2+ weeks, still on the standard design, with no other design unlocked.',
    variables: [V('address', 'their website address'), V('designs', 'how many designs they can pick from')],
    defaults: {
      subject: 'Your website could look like this',
      preheader: 'New designs for {{address}}, previewed with your own listings.',
      heading: 'Try a new design for your website',
      body: 'Hi {{firstName}},\n\nYour website at **{{address}}** is still on the standard design. There are {{designs}} to choose from, and you can preview any of them with your own listings, photo and colours before switching.\n\nA fresh look is a good reason to share your link again on WhatsApp and social media.',
      ctaLabel: 'See the designs', cooldownDays: 60, maxPerPerson: 2,
    },
    sample: { vars: { address: 'aminahomes.e-resi.com', designs: '8 designs' }, cta: '/agent/website', summary: 'Website on the standard design' },
    candidates: (ctx) => ids(ctx, {
      ...people(['AGENT'], true), lastSeenAt: { gte: ago(ctx, 60) },
      agentProfile: { siteActivatedAt: { lte: ago(ctx, 14) }, siteTemplate: 'CLASSIC', templateUnlocks: { none: {} } },
    }),
    async facts(ctx, who) {
      if (!who.agentProfile) return null;
      const a = await ctx.prisma.agentProfile.findUnique({ where: { id: who.agentProfile.id }, select: { siteActivatedAt: true, siteTemplate: true, siteHandle: true, siteCustomDomain: true, _count: { select: { templateUnlocks: true } } } });
      if (!a?.siteActivatedAt || a.siteTemplate !== 'CLASSIC' || a._count.templateUnlocks) return null;
      const designs = await ctx.prisma.agentSiteTemplate.count({ where: { isActive: true } });
      if (designs < 2) return null;
      return { vars: { address: a.siteCustomDomain ?? `${a.siteHandle}.e-resi.com`, designs: plural(designs, 'design', 'designs') }, cta: `${ctx.app}/agent/website`, summary: 'Website on the standard design' };
    },
  },
  {
    key: 'pro-site-agent-domain', name: 'Your own domain for your website', group: 'PRO', priority: 8.75, roles: ['AGENT'],
    when: 'An agent whose website has been on for a week or more on the free e-resi address, with no domain of their own.',
    variables: [V('address', 'their e-resi address'), V('example', 'an example domain')],
    defaults: {
      subject: 'Make {{address}} yours: connect your own domain',
      preheader: 'Your name, your address. We set it up.',
      heading: 'Your website, at your own address',
      body: 'Hi {{firstName}},\n\nYour website is live at **{{address}}**. Connect your own domain, like **{{example}}**, and it becomes the address on your business card, your email signature and your social pages.\n\nBuy one through us and we do everything, or connect one you already own in a few minutes.',
      ctaLabel: 'Connect my domain', cooldownDays: 60, maxPerPerson: 2,
    },
    sample: { vars: { address: 'aminahomes.e-resi.com', example: 'aminahomes.co.ke' }, cta: '/agent/website', summary: 'Website without own domain' },
    candidates: (ctx) => ids(ctx, {
      ...people(['AGENT'], true), lastSeenAt: { gte: ago(ctx, 60) },
      agentProfile: { siteActivatedAt: { lte: ago(ctx, 7) }, siteCustomDomain: null },
    }),
    async facts(ctx, who) {
      if (!who.agentProfile) return null;
      const a = await ctx.prisma.agentProfile.findUnique({ where: { id: who.agentProfile.id }, select: { siteActivatedAt: true, siteHandle: true, siteCustomDomain: true } });
      if (!a?.siteActivatedAt || a.siteCustomDomain || !a.siteHandle) return null;
      return { vars: { address: `${a.siteHandle}.e-resi.com`, example: `${a.siteHandle}.co.ke` }, cta: `${ctx.app}/agent/website`, summary: 'Website without own domain' };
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
    key: 'seeker-reel-asked', name: 'More like the reel you asked about', group: 'SEEKER', priority: 10.5, roles: SEEKERS,
    when: 'They asked the advisor about a reel 1 to 21 days ago. Shows homes in the same area and of the same kind (sale or rent), the features they asked about first.',
    variables: [V('reelHome', 'the home in the reel, or “homes in Kilimani”'), V('area', 'the reel’s area'), V('askedLine', 'what they asked about, when it was a feature'), V('homes', 'up to 3 matching homes with links'), V('kind', '“homes for sale” or “homes to rent”')],
    defaults: {
      subject: '{{firstName}}, more like {{reelHome}}',
      preheader: 'Homes picked from the reel you asked about.',
      heading: 'Picked from the reel you asked about',
      body: 'Hi {{firstName}},\n\nYou asked about **{{reelHome}}** while watching a reel{{askedLine}}. Here are a few {{kind}} in {{area}} you might like too:\n\n{{homes}}\n\nTake a tour, save the ones you like, or ask the advisor anything about them.',
      ctaLabel: 'See them on e-resi', cooldownDays: 14, maxPerPerson: 4,
    },
    sample: { vars: { reelHome: 'Cheval Riverside', area: 'Riverside', askedLine: ', and whether it has a pool', homes: '- [Riverside Gardens](https://e-resi.com) · Riverside · from KES 14M\n- [The Cove](https://e-resi.com) · Westlands · from KES 12M', kind: 'homes for sale' }, cta: '/properties', summary: 'Asked about Cheval Riverside; 2 homes in Riverside' },
    async candidates(ctx) {
      const rows = await ctx.prisma.interestSignal.findMany({
        where: { userId: { not: null }, createdAt: { lt: ago(ctx, 1), gte: ago(ctx, 21) } }, distinct: ['userId'], select: { userId: true }, take: LIMIT,
      });
      return ids(ctx, { ...people(SEEKERS, false), id: { in: rows.map((r) => r.userId!) } });
    },
    async facts(ctx, who) {
      const sig = await ctx.prisma.interestSignal.findFirst({
        where: { userId: who.id, createdAt: { lt: ago(ctx, 1), gte: ago(ctx, 21) } }, orderBy: { createdAt: 'desc' },
        select: { neighborhood: true, city: true, deal: true, propertyId: true, rentListingId: true, tags: true, reel: { select: { title: true } } },
      });
      if (!sig) return null;
      const area = sig.neighborhood ?? sig.city;
      if (!area) return null;
      const rent = sig.deal === 'RENT';
      const where = { neighborhood: { contains: area, mode: 'insensitive' as const } };
      const linked = sig.propertyId
        ? (await ctx.prisma.property.findUnique({ where: { id: sig.propertyId }, select: { name: true } }))?.name
        : sig.rentListingId ? (await ctx.prisma.rentListing.findUnique({ where: { id: sig.rentListingId }, select: { name: true } }))?.name : null;
      const wanted = new RegExp(sig.tags.map((t) => ({ view: 'view', dsq: 'dsq|servant', ensuite: 'en-?suite', backup: 'backup|generator' } as Record<string, string>)[t] ?? t).join('|') || '^$', 'i');
      const homes = rent
        ? (await ctx.prisma.rentListing.findMany({
          where: { ...where, status: { in: [...LIVE_RENT] }, ...(sig.rentListingId && { id: { not: sig.rentListingId } }) }, take: 30, orderBy: { updatedAt: 'desc' },
          select: { name: true, slug: true, neighborhood: true, priceFrom: true, currency: true, features: true },
        })).map((r) => ({ name: clean(r.name), url: `${ctx.app}/rent/${r.slug}`, line: [r.neighborhood, r.priceFrom ? `${r.currency} ${r.priceFrom.toLocaleString('en-US')} a month` : null].filter(Boolean).join(' · '), fit: r.features.some((f) => wanted.test(f)) }))
        : (await ctx.prisma.property.findMany({
          where: { ...where, status: { in: [...LIVE_SALE] }, ...(sig.propertyId && { id: { not: sig.propertyId } }) }, take: 30, orderBy: { updatedAt: 'desc' },
          select: { name: true, slug: true, neighborhood: true, priceFrom: true, currency: true, features: true },
        })).map((p) => ({ name: clean(p.name), url: `${ctx.app}/${p.slug}`, line: [p.neighborhood, p.priceFrom ? `from ${p.currency} ${p.priceFrom >= 1e6 ? `${Number((p.priceFrom / 1e6).toFixed(1))}M` : p.priceFrom.toLocaleString('en-US')}` : null].filter(Boolean).join(' · '), fit: p.features.some((f) => wanted.test(f)) }));
      if (!homes.length) return null;
      homes.sort((a, b) => Number(b.fit) - Number(a.fit));
      const reelHome = clean(linked ?? sig.reel?.title ?? `homes in ${area}`);
      const asked = sig.tags.slice(0, 2).map((t) => ({ pool: 'a pool', gym: 'a gym', view: 'the view', parking: 'parking', security: 'security', furnished: 'furnishing', garden: 'a garden', balcony: 'a balcony', dsq: 'a DSQ', ensuite: 'en-suite rooms' } as Record<string, string>)[t] ?? t);
      const list = homes.slice(0, 3).map((h) => `- [${h.name}](${h.url})${h.line ? ` · ${clean(h.line)}` : ''}`).join('\n');
      return {
        vars: { reelHome, area: clean(area), askedLine: asked.length ? `, and about ${asked.join(' and ')}` : '', homes: list, kind: rent ? 'homes to rent' : 'homes for sale' },
        cta: `${ctx.app}${rent ? '/rent' : '/properties'}`, summary: `Asked about ${reelHome}; ${homes.length > 3 ? 3 : homes.length} in ${clean(area)}`,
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
    key: 'seeker-come-back', name: 'We haven’t seen you', group: 'SEEKER', priority: 12, roles: SEEKERS, inApp: false,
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
  // ─── e-resi Exchange, for people already on e-resi ─────────────────────────
  {
    key: 'pro-agent-opportunities', name: 'Sales opportunities to earn from', group: 'PRO', priority: 7.5, roles: ['AGENT'], demo: 'earn',
    when: 'An agent who hasn’t joined any Exchange campaign while campaigns are open to every agent.',
    variables: [V('open', 'how many opportunities are open, e.g. “3 opportunities”'), V('best', 'the best-paying one, in a sentence')],
    defaults: {
      subject: '{{firstName}}, {{open}} to earn commission on e-resi',
      preheader: 'Developers pay a set commission for every unit you sell.',
      heading: '{{open}} open to you',
      body: 'Hi {{firstName}},\n\nDevelopers on e-resi are paying agents to sell their homes.{{best}}\n\nJoin one, register your buyer before the first viewing, and that buyer is protected for you. The developer confirms the sale, and your commission goes to your wallet, paid to M-Pesa or your bank.',
      ctaLabel: 'See opportunities', cooldownDays: 21, maxPerPerson: 4,
    },
    sample: { vars: { open: '3 opportunities', best: ' Riverside Gardens pays KES 150,000 for every unit sold.' }, cta: '/agent/opportunities', summary: '3 open, none joined' },
    async candidates(ctx) {
      const live = await ctx.prisma.exchangeCampaign.count({ where: { status: 'ACTIVE', openToAll: true } });
      if (!live) return [];
      const joined = await ctx.prisma.exchangePartner.findMany({ where: { agentProfileId: { not: null }, participations: { some: {} } }, select: { agentProfileId: true } });
      return ids(ctx, { ...people(['AGENT'], true), lastSeenAt: { gte: ago(ctx, 90) }, agentProfile: { id: { notIn: joined.map((j) => j.agentProfileId!) } } });
    },
    async facts(ctx, who) {
      if (!who.agentProfile) return null;
      const partner = await ctx.prisma.exchangePartner.findUnique({ where: { agentProfileId: who.agentProfile.id }, select: { _count: { select: { participations: true } } } });
      if (partner?._count.participations) return null;
      const live = await ctx.prisma.exchangeCampaign.findMany({
        where: { status: 'ACTIVE', openToAll: true }, orderBy: { createdAt: 'desc' }, take: 50,
        select: { kind: true, commission: true, commissionType: true, askingPrice: true, costPerLead: true, currency: true, property: { select: { name: true, priceFrom: true } } },
      });
      if (!live.length) return null;
      const worth = (c: (typeof live)[number]) => (c.kind === 'SALES' ? (c.commissionType === 'PERCENT' ? ((c.askingPrice ?? c.property.priceFrom ?? 0) * (c.commission ?? 0)) / 100 : c.commission ?? 0) : 0);
      const best = [...live].sort((a, b) => worth(b) - worth(a))[0];
      const amount = worth(best);
      return {
        vars: {
          open: plural(live.length, 'opportunity', 'opportunities'),
          best: amount ? ` ${clean(best.property.name)} pays ${best.currency} ${n(Math.round(amount))} for every unit sold.` : best.costPerLead ? ` ${clean(best.property.name)} pays ${best.currency} ${n(best.costPerLead)} for every verified buyer enquiry.` : '',
        },
        cta: `${ctx.app}/agent/opportunities`, summary: `${live.length} open, none joined`,
      };
    },
  },
  {
    key: 'pro-exchange-sales', name: 'Agents sell it on commission', group: 'PRO', priority: 8.25, roles: ['DEVELOPER'], demo: 'agents',
    when: 'A developer with a live development who has never run an Exchange sales campaign.',
    variables: [V('listing', 'one of their developments'), V('agents', 'how many agents are on e-resi, in a sentence')],
    defaults: {
      subject: 'Let agents sell {{listing}}, and pay only when they do',
      preheader: 'Set a commission once. Agents bring buyers; you confirm each sale.',
      heading: 'A sales team you pay only on sales',
      body: 'Hi {{firstName}},\n\nStart a sales campaign for **{{listing}}**: set the commission once, and agents on e-resi see it, register their buyers and bring them to viewings.{{agents}}\n\nEvery buyer is registered before the first viewing, so nobody argues over who brought whom. You confirm each sale, and commission is only owed then.',
      ctaLabel: 'Start a sales campaign', cooldownDays: 30, maxPerPerson: 3,
    },
    sample: { vars: { listing: 'Riverside Gardens', agents: ' There are 120 agents on e-resi today.' }, cta: '/dashboard/exchange/new?kind=SALES', summary: 'No sales campaign' },
    candidates: (ctx) => ids(ctx, {
      ...people(['DEVELOPER'], true), lastSeenAt: { gte: ago(ctx, 90) },
      developerProfile: { exchangeCampaigns: { none: { kind: 'SALES' } }, properties: { some: { status: { in: [...LIVE_SALE] } } } },
    }),
    async facts(ctx, who) {
      const dev = who.developerProfile?.id; if (!dev) return null;
      if (await ctx.prisma.exchangeCampaign.count({ where: { developerId: dev, kind: 'SALES' } })) return null;
      const l = await listingsOf(ctx, who);
      if (!l.sale.length) return null;
      const agents = await ctx.prisma.agentProfile.count();
      return { vars: { listing: clean(l.sale[0].name), agents: agents >= 10 ? ` There are ${n(agents)} agents on e-resi today.` : '' }, cta: `${ctx.app}/dashboard/exchange/new?kind=SALES`, summary: 'No sales campaign' };
    },
  },
  {
    key: 'pro-exchange-leads', name: 'Pay only for real buyers', group: 'PRO', priority: 8.35, roles: ['DEVELOPER'], demo: 'results',
    when: 'A developer with a live development who has never run an Exchange lead campaign.',
    variables: [V('listing', 'one of their developments')],
    defaults: {
      subject: 'Advertising for {{listing}} where you pay only for real buyers',
      preheader: 'Set a budget and a price per lead. Duplicates and fakes cost nothing.',
      heading: 'Pay for buyers, not for clicks',
      body: 'Hi {{firstName}},\n\nStart a lead campaign for **{{listing}}**: set a budget and what you’ll pay per lead. Partner sites and agents send you interested buyers, and you pay only for enquiries that pass our checks.\n\nDuplicates, fake numbers and people who already contacted you cost nothing, and you can dispute any lead. When the budget is used, the campaign stops on its own.',
      ctaLabel: 'Start a lead campaign', cooldownDays: 30, maxPerPerson: 3,
    },
    sample: { vars: { listing: 'Riverside Gardens' }, cta: '/dashboard/exchange/new?kind=LEAD', summary: 'No lead campaign' },
    candidates: (ctx) => ids(ctx, {
      ...people(['DEVELOPER'], true), lastSeenAt: { gte: ago(ctx, 90) },
      developerProfile: { exchangeCampaigns: { none: { kind: 'LEAD' } }, properties: { some: { status: { in: [...LIVE_SALE] } } } },
    }),
    async facts(ctx, who) {
      const dev = who.developerProfile?.id; if (!dev) return null;
      if (await ctx.prisma.exchangeCampaign.count({ where: { developerId: dev, kind: 'LEAD' } })) return null;
      const l = await listingsOf(ctx, who);
      if (!l.sale.length) return null;
      return { vars: { listing: clean(l.sale[0].name) }, cta: `${ctx.app}/dashboard/exchange/new?kind=LEAD`, summary: 'No lead campaign' };
    },
  },
  {
    key: 'pro-exchange-partners', name: 'Shown on other property sites', group: 'PRO', priority: 8.55, roles: ['DEVELOPER'], demo: 'partners',
    when: 'A developer with a live development and no Exchange campaign at all.',
    variables: [V('listing', 'one of their developments')],
    defaults: {
      subject: 'Show {{listing}} on other property sites, automatically',
      preheader: 'Partner sites show it with live prices and units. Enquiries come back to you.',
      heading: 'One listing, many places',
      body: 'Hi {{firstName}},\n\nProperty sites partnered with e-resi can show **{{listing}}** with its photos, prices and available units, taken straight from your listing, as soon as you run an Exchange campaign for it.\n\nChange a price or mark a unit sold on e-resi and it updates everywhere. Enquiries from those sites come back to your e-resi inbox.',
      ctaLabel: 'Open Exchange', cooldownDays: 45, maxPerPerson: 2,
    },
    sample: { vars: { listing: 'Riverside Gardens' }, cta: '/dashboard/exchange', summary: 'No Exchange campaign' },
    candidates: (ctx) => ids(ctx, {
      ...people(['DEVELOPER'], true), lastSeenAt: { gte: ago(ctx, 90) },
      developerProfile: { exchangeCampaigns: { none: {} }, properties: { some: { status: { in: [...LIVE_SALE] } } } },
    }),
    async facts(ctx, who) {
      const dev = who.developerProfile?.id; if (!dev) return null;
      if (await ctx.prisma.exchangeCampaign.count({ where: { developerId: dev } })) return null;
      const l = await listingsOf(ctx, who);
      if (!l.sale.length) return null;
      return { vars: { listing: clean(l.sale[0].name) }, cta: `${ctx.app}/dashboard/exchange`, summary: 'No Exchange campaign' };
    },
  },
];

export const RULE = new Map(RULES.map((r) => [r.key, r]));

// ─── Owners e-resi lists for (not on e-resi yet) ─────────────────────────────

export interface OwnerRule {
  key: string; kind: 'REMINDER' | 'UNFINISHED' | TourKind; name: string; when: string;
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
  // ─── The feature tour: one thing e-resi does for them per email, with a picture of it ───
  {
    key: 'owner-tour-website', kind: 'TOUR_WEBSITE', name: 'Tour: its own website',
    when: 'Developers we listed for. Tour emails start 3 days after the “listed” email, one feature at a time, days apart, until they claim.',
    variables: OWNER_VARS,
    defaults: {
      subject: '{{name}} already has its own website', preheader: '', heading: '{{name}} already has its own website',
      body: 'We built {{name}} a full website on e-resi: photos, floor plans, prices, a map, and a button for buyers to book a viewing.\n\nOnce you claim it, choose from ready-made designs, change the colours and words, and give it an address of its own. No web designer and no hosting bill.',
      ctaLabel: 'Claim {{name}}', cooldownDays: 4, maxPerPerson: 1,
    },
  },
  {
    key: 'owner-tour-agent-site', kind: 'TOUR_AGENT_SITE', name: 'Tour: your agency website',
    when: 'Agencies and agents we listed for, as part of the tour.',
    variables: OWNER_VARS,
    defaults: {
      subject: '{{company}}, your listings on a website of your own', preheader: '', heading: 'A website for {{company}}, ready to switch on',
      body: 'On e-resi, {{company}} gets its own website with every home you market, {{name}} included: your logo, your colours and your reels, at an address you choose.\n\nEvery listing also gets a page you can share on WhatsApp and social media, with your contact on it.',
      ctaLabel: 'Claim {{name}}', cooldownDays: 4, maxPerPerson: 1,
    },
  },
  {
    key: 'owner-tour-leads', kind: 'TOUR_LEADS', name: 'Tour: every enquiry in one place',
    when: 'Every owner we listed for, as part of the tour.',
    variables: OWNER_VARS,
    defaults: {
      subject: 'Everyone asking about {{name}}, in one place', preheader: '', heading: 'Know everyone who’s interested',
      body: 'Visitors leave their number to see yours, so you always know who was interested. Enquiries, chats and viewing requests land in one inbox, and you get a weekly summary of views and leads.\n\n{{activity}}\n\nClaim it to see who they are and reply yourself.',
      ctaLabel: 'See my leads', cooldownDays: 4, maxPerPerson: 1,
    },
  },
  {
    key: 'owner-tour-agents', kind: 'TOUR_AGENTS', name: 'Tour: agents sell it on commission',
    when: 'Developers we listed for, as part of the tour.',
    variables: OWNER_VARS,
    defaults: {
      subject: 'Let agents sell {{name}}, and pay only when they do', preheader: '', heading: 'A sales team you pay only on sales',
      body: 'Set a commission once. Verified agents on e-resi see {{name}}, register their buyers and bring them to viewings.\n\nEvery buyer is registered before the first viewing, so nobody argues over who brought whom. You confirm each sale, and commission is only owed then.',
      ctaLabel: 'Claim {{name}}', cooldownDays: 4, maxPerPerson: 1,
    },
  },
  {
    key: 'owner-tour-earn', kind: 'TOUR_EARN', name: 'Tour: earn commission on developments',
    when: 'Agencies and agents we listed for, as part of the tour.',
    variables: OWNER_VARS,
    defaults: {
      subject: 'Earn commission on developments you don’t list', preheader: '', heading: 'Sell for developers, get paid per sale',
      body: 'Developers on e-resi post sales opportunities with a set commission for every unit you sell. Join one, register your buyer, and that buyer is protected for you.\n\nSome also pay for each verified buyer enquiry you send through your link. Earnings collect in your wallet and are paid to M-Pesa or your bank.',
      ctaLabel: 'Claim {{name}} and start', cooldownDays: 4, maxPerPerson: 1,
    },
  },
  {
    key: 'owner-tour-partners', kind: 'TOUR_PARTNERS', name: 'Tour: shown on other property sites',
    when: 'Developers we listed for, as part of the tour.',
    variables: OWNER_VARS,
    defaults: {
      subject: 'Show {{name}} on other property sites, automatically', preheader: '', heading: 'One listing, many places',
      body: 'Property sites partnered with e-resi can show {{name}} with its photos, prices and available units, taken straight from your listing.\n\nChange a price or mark a unit sold on e-resi and it updates everywhere. Enquiries from those sites come back to your e-resi inbox. Nothing to copy by hand.',
      ctaLabel: 'Claim {{name}}', cooldownDays: 4, maxPerPerson: 1,
    },
  },
  {
    key: 'owner-tour-results', kind: 'TOUR_RESULTS', name: 'Tour: pay only for results',
    when: 'Developers we listed for, as part of the tour.',
    variables: OWNER_VARS,
    defaults: {
      subject: 'Advertising for {{name}} where you pay only for real buyers', preheader: '', heading: 'Pay for buyers, not for clicks',
      body: 'Set a budget and a price per lead. Partner sites and agents send you buyers interested in {{name}}, and you pay only for enquiries that pass our checks.\n\nDuplicates, fake numbers and people who already contacted you cost nothing, and you can dispute any lead. When the budget is used, the campaign stops on its own.',
      ctaLabel: 'Claim {{name}}', cooldownDays: 4, maxPerPerson: 1,
    },
  },
  {
    key: 'owner-tour-team', kind: 'TOUR_TEAM', name: 'Tour: bring your team',
    when: 'Developers and agencies we listed for, as part of the tour.',
    variables: OWNER_VARS,
    defaults: {
      subject: 'Bring your sales team to {{name}}', preheader: '', heading: 'Everyone on the team, each with their own login',
      body: 'Invite your team by email and choose the pages each person can open: listings, enquiries, chats, viewings and reservations.\n\nYour {{who}} get faster replies, and you can see who handled what.',
      ctaLabel: 'Claim {{name}}', cooldownDays: 4, maxPerPerson: 1,
    },
  },
  {
    key: 'owner-tour-reels', kind: 'TOUR_REELS', name: 'Tour: reels and the AI Advisor',
    when: 'Every owner we listed for, as part of the tour.',
    variables: OWNER_VARS,
    defaults: {
      subject: 'Short videos that sell {{name}}', preheader: '', heading: 'Reels, tours and an AI that recommends you',
      body: 'Post reels of {{name}}: walkthroughs, views, finishes. Each reel links straight to the listing, so a viewer can enquire or book a viewing in one tap.\n\nOur AI Advisor suggests {{name}} to {{who}} whose budget, area and needs match it, and 3D and video tours let them look around before they visit.',
      ctaLabel: 'Claim {{name}}', cooldownDays: 4, maxPerPerson: 1,
    },
  },
];
export const OWNER_RULE = new Map(OWNER_RULES.map((r) => [r.key, r]));

// ─── People the team invited, who haven't joined yet ─────────────────────────

export interface InviteRule {
  key: string; kind: InviteMailKind;
  /** Which invites this version is for: agents (agencies and individuals) or developers. */
  invites: ('AGENT' | 'DEVELOPER')[];
  name: string; when: string; variables: { name: string; about: string }[]; defaults: Copy;
}
const INVITE_VARS = [
  V('name', 'who was invited: the agency, agent or developer'), V('firstName', 'the contact’s first name, or the name'),
  V('invitedBy', '“The e-resi team”, or “David from the e-resi team” when a person invited them'), V('referrer', 'the team member who invited them'), V('site', 'the website address reserved from their name (agents)'),
  V('market', 'one sentence of live numbers: what is on e-resi right now'),
  V('developments', 'developments for sale on e-resi'), V('rentals', 'rentals on e-resi'),
  V('opportunities', 'developers’ sales opportunities open to agents'), V('views', 'page views across e-resi in the last 30 days'),
  V('chats', 'conversations with the e-resi Advisor in the last 30 days'), V('agents', 'verified agents on e-resi'),
];
const TOUR_WHEN = 'Starts 3 days after the invitation, one feature per email, days apart, until they join.';
export const INVITE_RULES: InviteRule[] = [
  {
    key: 'invite-intro-agent', kind: 'INTRO', invites: ['AGENT'], name: 'Invitation (agents)',
    when: 'Sent once, soon after an invite with automatic emails is created.',
    variables: INVITE_VARS,
    defaults: {
      subject: '{{firstName}}, we’ve reserved a free website for {{name}}', preheader: '', heading: 'Your invitation to e-resi',
      body: '{{invitedBy}} has invited {{name}} to join e-resi, the Kenyan property platform built to help agents sell and let faster.\n\nWe’ve reserved {{site}} for you: a website of your own with every home you sell or let, your logo and your number on every listing. It’s free, and there are no commissions to e-resi.\n\n{{market}}\n\nOn e-resi you can sell developers’ units on commission, with every buyer you register protected for you, and get every enquiry, chat and viewing request in one inbox. Because you were invited, you’re verified the moment you sign up: no documents, no waiting.',
      ctaLabel: 'Accept my invitation', cooldownDays: 365, maxPerPerson: 1,
    },
  },
  {
    key: 'invite-intro-developer', kind: 'INTRO', invites: ['DEVELOPER'], name: 'Invitation (developers)',
    when: 'Sent once, soon after an invite with automatic emails is created.',
    variables: INVITE_VARS,
    defaults: {
      subject: '{{firstName}}, an invitation for {{name}} to sell on e-resi', preheader: '', heading: 'Your invitation to e-resi',
      body: '{{invitedBy}} has invited {{name}} to e-resi, the Kenyan platform built to help developers sell homes, especially off-plan.\n\nEvery development gets its own website with prices, floor plans and available units, and verified agents can sell it for you on a commission you set, paid only when a sale is confirmed.\n\n{{market}}\n\nIt’s free to start, and because you were invited you’re verified the moment you sign up.',
      ctaLabel: 'Accept my invitation', cooldownDays: 365, maxPerPerson: 1,
    },
  },
  {
    key: 'invite-unfinished-agent', kind: 'UNFINISHED', invites: ['AGENT'], name: 'Nearly there (agents)',
    when: 'They opened their invitation over a day ago but didn’t sign up. Sent once.',
    variables: INVITE_VARS,
    defaults: {
      subject: '{{site}} is still waiting for you', preheader: '', heading: 'You were nearly there',
      body: 'You opened your e-resi invitation but didn’t finish signing up. Your details are already filled in, so it takes about a minute.\n\nWe’re still holding {{site}} for {{name}}. Once you sign up it goes live with your listings, and buyers can reach you straight from it.\n\nIf something stopped you, contact us on e-resi.com and we’ll help.',
      ctaLabel: 'Finish signing up', cooldownDays: 30, maxPerPerson: 1,
    },
  },
  {
    key: 'invite-unfinished-developer', kind: 'UNFINISHED', invites: ['DEVELOPER'], name: 'Nearly there (developers)',
    when: 'They opened their invitation over a day ago but didn’t sign up. Sent once.',
    variables: INVITE_VARS,
    defaults: {
      subject: 'You were nearly there, {{firstName}}', preheader: '', heading: 'Finish joining e-resi',
      body: 'You opened your e-resi invitation but didn’t finish signing up. Your details are already filled in, so it takes about a minute.\n\nOnce you’re in, add a development and it gets its own website, ready to share with buyers and with agents who can sell it for you.\n\nIf something stopped you, contact us on e-resi.com and we’ll help.',
      ctaLabel: 'Finish signing up', cooldownDays: 30, maxPerPerson: 1,
    },
  },
  {
    key: 'invite-reminder-agent', kind: 'REMINDER', invites: ['AGENT'], name: 'What you’re missing (agents)',
    when: 'A week after the invitation, then every few weeks, with live numbers, until they join.',
    variables: INVITE_VARS,
    defaults: {
      subject: 'What {{name}} is missing on e-resi this month', preheader: '', heading: 'Buyers are looking. Are you there?',
      body: '{{market}}\n\nAgents on e-resi get those buyers’ enquiries straight to their inbox, earn commission selling developers’ units, and share listings that tell them who opened what. Without an account, {{name}} isn’t part of it.\n\nYour invitation still stands: free, no commissions to e-resi, verified from day one, and {{site}} is still reserved for you.',
      ctaLabel: 'Join e-resi free', cooldownDays: 14, maxPerPerson: 3,
    },
  },
  {
    key: 'invite-reminder-developer', kind: 'REMINDER', invites: ['DEVELOPER'], name: 'What you’re missing (developers)',
    when: 'A week after the invitation, then every few weeks, with live numbers, until they join.',
    variables: INVITE_VARS,
    defaults: {
      subject: 'Buyers and agents on e-resi this month', preheader: '', heading: 'Your buyers are already here',
      body: '{{market}}\n\nDevelopers on e-resi put each project in front of them with its own website, let verified agents sell it on commission, and see every enquiry and viewing request in one place. {{name}} isn’t on it yet.\n\nYour invitation still stands, and it’s free to start.',
      ctaLabel: 'Join e-resi free', cooldownDays: 14, maxPerPerson: 3,
    },
  },
  {
    key: 'invite-tour-agent-site', kind: 'TOUR_AGENT_SITE', invites: ['AGENT'], name: 'Tour: your own website',
    when: TOUR_WHEN, variables: INVITE_VARS,
    defaults: {
      subject: 'A website for {{name}}, ready to switch on', preheader: '', heading: 'Your own website, free',
      body: 'Every agent and agency on e-resi gets a website of their own, {{site}}, with every home they sell or let, their logo and colours, and their reels.\n\nPick a ready-made design, change the words, and share it on WhatsApp and social media. No web designer and no hosting bill. Each listing also gets a page with your contact on it.',
      ctaLabel: 'Claim my website', cooldownDays: 4, maxPerPerson: 1,
    },
  },
  {
    key: 'invite-tour-earn', kind: 'TOUR_EARN', invites: ['AGENT'], name: 'Tour: earn on developments',
    when: TOUR_WHEN, variables: INVITE_VARS,
    defaults: {
      subject: 'Earn commission on developments you don’t list', preheader: '', heading: 'Sell for developers, get paid per sale',
      body: 'Developers on e-resi post sales opportunities with a set commission for every unit an agent sells. Join one, register your buyer before the first viewing, and that buyer is protected for you, so nobody argues over who brought whom.\n\nSome developers also pay for each verified buyer enquiry you send through your link. Earnings collect in your wallet and are paid to M-Pesa or your bank.',
      ctaLabel: 'See the opportunities', cooldownDays: 4, maxPerPerson: 1,
    },
  },
  {
    key: 'invite-tour-website', kind: 'TOUR_WEBSITE', invites: ['DEVELOPER'], name: 'Tour: a website per development',
    when: TOUR_WHEN, variables: INVITE_VARS,
    defaults: {
      subject: 'A full website for every development, free', preheader: '', heading: 'Every project gets its own website',
      body: 'Add a development on e-resi and it gets a full website: photos, floor plans, prices, available units, a map, and a button for buyers to book a viewing.\n\nChoose a design, change the colours and words, and give it an address of its own. No web designer, no hosting bill, and it updates the moment you change a price or mark a unit sold.',
      ctaLabel: 'Join e-resi free', cooldownDays: 4, maxPerPerson: 1,
    },
  },
  {
    key: 'invite-tour-agents', kind: 'TOUR_AGENTS', invites: ['DEVELOPER'], name: 'Tour: agents sell on commission',
    when: TOUR_WHEN, variables: INVITE_VARS,
    defaults: {
      subject: 'A sales team you pay only when they sell', preheader: '', heading: 'Let agents sell your units',
      body: 'Set a commission once. Verified agents on e-resi see your development, register their buyers and bring them to viewings.\n\nEvery buyer is registered before the first viewing, so there are no disputes over who brought whom. You confirm each sale, and commission is only owed then.',
      ctaLabel: 'Join e-resi free', cooldownDays: 4, maxPerPerson: 1,
    },
  },
  {
    key: 'invite-tour-leads', kind: 'TOUR_LEADS', invites: ['AGENT', 'DEVELOPER'], name: 'Tour: every enquiry in one place',
    when: TOUR_WHEN, variables: INVITE_VARS,
    defaults: {
      subject: 'Every enquiry, chat and viewing in one inbox', preheader: '', heading: 'Know everyone who’s interested',
      body: 'On e-resi, visitors leave their number to see yours, so you always know who was interested. Enquiries, chats and viewing requests land in one inbox, and links you share show you who opened them.\n\nYou get a weekly summary of views and leads, so you know which homes are working and who to call back first.',
      ctaLabel: 'Join e-resi free', cooldownDays: 4, maxPerPerson: 1,
    },
  },
  {
    key: 'invite-tour-partners', kind: 'TOUR_PARTNERS', invites: ['DEVELOPER'], name: 'Tour: shown on other property sites',
    when: TOUR_WHEN, variables: INVITE_VARS,
    defaults: {
      subject: 'One listing, shown on many property sites', preheader: '', heading: 'List once, appear everywhere',
      body: 'Property sites partnered with e-resi can show your developments with their photos, prices and available units, taken straight from your listing.\n\nChange a price or mark a unit sold and it updates everywhere. Enquiries from those sites come back to your e-resi inbox.',
      ctaLabel: 'Join e-resi free', cooldownDays: 4, maxPerPerson: 1,
    },
  },
  {
    key: 'invite-tour-results', kind: 'TOUR_RESULTS', invites: ['DEVELOPER'], name: 'Tour: pay only for real buyers',
    when: TOUR_WHEN, variables: INVITE_VARS,
    defaults: {
      subject: 'Advertising where you pay only for real buyers', preheader: '', heading: 'Pay for buyers, not for clicks',
      body: 'Set a budget and a price per lead. Partner sites and agents send you buyers, and you pay only for enquiries that pass our checks.\n\nDuplicates, fake numbers and people who already contacted you cost nothing, and when the budget is used the campaign stops on its own.',
      ctaLabel: 'Join e-resi free', cooldownDays: 4, maxPerPerson: 1,
    },
  },
  {
    key: 'invite-tour-team', kind: 'TOUR_TEAM', invites: ['AGENT', 'DEVELOPER'], name: 'Tour: your whole team',
    when: TOUR_WHEN + ' Agencies and developers only.', variables: INVITE_VARS,
    defaults: {
      subject: 'Bring your whole team onto e-resi', preheader: '', heading: 'One account, your whole team',
      body: 'Give each person on your team their own login and choose exactly which pages they can open: listings, leads, viewings or payments.\n\nEveryone works from the same enquiries and the same listings, and you can see who replied to whom.',
      ctaLabel: 'Join e-resi free', cooldownDays: 4, maxPerPerson: 1,
    },
  },
  {
    key: 'invite-tour-reels', kind: 'TOUR_REELS', invites: ['AGENT', 'DEVELOPER'], name: 'Tour: reels that link to listings',
    when: TOUR_WHEN, variables: INVITE_VARS,
    defaults: {
      subject: 'Short videos that send buyers straight to your listing', preheader: '', heading: 'Reels that sell',
      body: 'Post short property videos on e-resi. Each reel links straight to the home it shows, so a buyer who likes what they see can enquire in one tap.\n\nReels show in the e-resi feed and on your own website, and you see who liked and asked about each one.',
      ctaLabel: 'Join e-resi free', cooldownDays: 4, maxPerPerson: 1,
    },
  },
];
export const INVITE_RULE = new Map(INVITE_RULES.map((r) => [r.key, r]));
