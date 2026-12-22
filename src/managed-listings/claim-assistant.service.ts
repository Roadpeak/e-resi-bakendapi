import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Anthropic from '@anthropic-ai/sdk';
import { PrismaService } from '../prisma/prisma.service.js';
import { LANGUAGES } from '../translate/translate.service.js';

const MODEL = 'claude-opus-5-5';
/** AI answers one claim link may get per day; past it the page answers from its own list. */
const PER_LINK_DAY = 40;
const DAY_MS = 86_400_000;

/** What the claim page shows beyond the listing's name: the facts and what is waiting. */
export interface ClaimShowcase {
  place: string | null;
  priceFrom: number | null; priceTo: number | null; currency: string;
  homeTypes: number; unitsAvailable: number; photos: number; floorPlans: number; reels: number;
  tours: { film: boolean; model: boolean; vr: boolean };
  lastEnquiryAt: string | null;
  /** Views of other homes in the same area over the last 30 days: people already looking there. */
  areaViews: number;
  verifiedAgents: number;
  partnerSites: number;
}

export interface AssistantFacts {
  name: string; type: 'SALE' | 'RENT'; ownerKind: string; firstName: string | null; company: string | null;
  showcase: ClaimShowcase; stats: { views: number; visitors: number; enquiries: number; viewings: number } | null;
  fee: { amount: number; currency: string; plan: string; graceDays: number } | null; live: boolean;
}

type Target = { propertyId: string | null; rentListingId: string | null };

/**
 * The claim page's guide: the facts it talks about, and answers to an owner's
 * questions. Answers come from Claude when it is available; otherwise the page
 * answers from its own written list, in the visitor's language.
 */
@Injectable()
export class ClaimAssistantService {
  private readonly logger = new Logger(ClaimAssistantService.name);
  private readonly ai: Anthropic | null;
  private aiPausedUntil = 0;
  private used = new Map<string, { day: number; n: number }>();

  constructor(private readonly prisma: PrismaService, config: ConfigService) {
    const key = config.get<string>('ANTHROPIC_API_KEY');
    this.ai = key ? new Anthropic({ apiKey: key }) : null;
  }

  async showcase(m: Target): Promise<ClaimShowcase> {
    const since = new Date(Date.now() - 30 * DAY_MS);
    const verifiedAgents = this.prisma.agentProfile.count({ where: { kybStatus: 'APPROVED', isListed: true } });
    const partnerSites = this.prisma.exchangePartner.count({ where: { status: 'APPROVED' } });
    const lastEnquiry = this.prisma.inquiry.findFirst({
      where: m.propertyId ? { propertyId: m.propertyId } : { rentListingId: m.rentListingId }, orderBy: { createdAt: 'desc' }, select: { createdAt: true },
    });
    const visitors = { OR: [{ userId: null }, { user: { role: { not: 'ADMIN' as const } } }] };

    if (m.propertyId) {
      const p = await this.prisma.property.findUnique({
        where: { id: m.propertyId },
        select: {
          neighborhood: true, city: true, priceFrom: true, priceTo: true, currency: true,
          hasCinematicTour: true, has3DTour: true, hasVRTour: true,
          _count: { select: { unitTypes: true, floorPlans: true, reels: true, units: { where: { status: 'AVAILABLE' } }, media: { where: { type: { in: ['PHOTO', 'DRONE_PHOTO'] } } } } },
        },
      });
      const area = p?.neighborhood ?? null;
      const [agents, partners, last, areaViews] = await Promise.all([verifiedAgents, partnerSites, lastEnquiry,
        area ? this.prisma.analyticsEvent.count({ where: { type: 'PAGE_VIEW', createdAt: { gte: since }, propertyId: { not: m.propertyId }, property: { neighborhood: { equals: area, mode: 'insensitive' } }, ...visitors } }) : 0]);
      return {
        place: [p?.neighborhood, p?.city].filter(Boolean).join(', ') || null,
        priceFrom: p?.priceFrom ?? null, priceTo: p?.priceTo ?? null, currency: p?.currency ?? 'KES',
        homeTypes: p?._count.unitTypes ?? 0, unitsAvailable: p?._count.units ?? 0, photos: p?._count.media ?? 0,
        floorPlans: p?._count.floorPlans ?? 0, reels: p?._count.reels ?? 0,
        tours: { film: !!p?.hasCinematicTour, model: !!p?.has3DTour, vr: !!p?.hasVRTour },
        lastEnquiryAt: last?.createdAt.toISOString() ?? null, areaViews, verifiedAgents: agents, partnerSites: partners,
      };
    }

    const r = await this.prisma.rentListing.findUnique({
      where: { id: m.rentListingId ?? '' },
      select: {
        neighborhood: true, city: true, priceFrom: true, priceTo: true, currency: true,
        _count: { select: { reels: true, rentUnits: true, media: { where: { type: { in: ['PHOTO', 'DRONE_PHOTO'] } } } } },
      },
    });
    const area = r?.neighborhood ?? null;
    const [agents, partners, last, areaViews] = await Promise.all([verifiedAgents, partnerSites, lastEnquiry,
      area ? this.prisma.analyticsEvent.count({ where: { type: 'PAGE_VIEW', createdAt: { gte: since }, rentListingId: { not: null }, NOT: { rentListingId: m.rentListingId }, rentListing: { neighborhood: { equals: area, mode: 'insensitive' } }, ...visitors } }) : 0]);
    return {
      place: [r?.neighborhood, r?.city].filter(Boolean).join(', ') || null,
      priceFrom: r?.priceFrom ?? null, priceTo: r?.priceTo ?? null, currency: r?.currency ?? 'KES',
      homeTypes: 0, unitsAvailable: r?._count.rentUnits ?? 0, photos: r?._count.media ?? 0, floorPlans: 0, reels: r?._count.reels ?? 0,
      tours: { film: false, model: false, vr: false },
      lastEnquiryAt: last?.createdAt.toISOString() ?? null, areaViews, verifiedAgents: agents, partnerSites: partners,
    };
  }

  /** An answer in the visitor's language, or null when the page should answer from its own list. */
  async ask(code: string, facts: AssistantFacts, question: string, lang: string, history: { q: string; a: string }[]): Promise<string | null> {
    if (!this.ai || Date.now() < this.aiPausedUntil) return null;
    const today = Math.floor(Date.now() / DAY_MS);
    const u = this.used.get(code);
    const n = u && u.day === today ? u.n : 0;
    if (n >= PER_LINK_DAY) return null;
    this.used.set(code, { day: today, n: n + 1 });
    if (this.used.size > 5000) this.used = new Map([...this.used].filter(([, v]) => v.day === today));

    const language = lang === 'en' ? 'English' : (LANGUAGES[lang] ?? 'English');
    try {
      const res = await this.ai.messages.create({
        model: MODEL,
        max_tokens: 600,
        system: systemPrompt(facts, language),
        messages: [
          ...history.slice(-4).flatMap((h) => [{ role: 'user' as const, content: h.q.slice(0, 600) }, { role: 'assistant' as const, content: h.a.slice(0, 1200) }]),
          { role: 'user', content: question },
        ],
      });
      const text = res.content.map((b) => (b.type === 'text' ? b.text : '')).join('').trim();
      return text || null;
    } catch (e) {
      // No credit, refused key, overloaded: the written answers cover it for a while.
      this.aiPausedUntil = Date.now() + 10 * 60_000;
      this.logger.warn(`Claim guide answer skipped: ${(e as Error).message.slice(0, 160)}`);
      return null;
    }
  }
}

function systemPrompt(f: AssistantFacts, language: string) {
  const s = f.showcase;
  const owner = f.ownerKind === 'LANDLORD' ? 'landlord' : f.ownerKind === 'AGENCY' ? 'agency' : f.ownerKind === 'AGENT' ? 'agent' : 'property developer';
  const fee = f.fee
    ? `Signing up is free. Once the listing is in their account its standard listing fee applies: ${f.fee.currency} ${f.fee.amount.toLocaleString()} ${f.fee.plan === 'ONE_TIME' ? 'once' : 'a month'}, plus any tax.${f.live ? ` It stays live while they pay, for up to ${f.fee.graceDays} days.` : ''}`
    : 'There is no listing fee to take it over. Signing up is free.';
  const facts = [
    `Listing: ${f.name} (${f.type === 'RENT' ? 'a rental' : 'for sale'})${s.place ? ` in ${s.place}` : ''}. ${f.live ? 'It is live on e-resi now.' : 'It is not live yet.'}`,
    s.priceFrom ? `Price: from ${s.currency} ${s.priceFrom.toLocaleString()}${s.priceTo && s.priceTo !== s.priceFrom ? ` to ${s.currency} ${s.priceTo.toLocaleString()}` : ''}.` : '',
    f.stats ? `Since listing: ${f.stats.views} views by ${f.stats.visitors} visitors, ${f.stats.enquiries} enquiries, ${f.stats.viewings} viewing requests.` : '',
    s.areaViews ? `Other homes in the same area were viewed ${s.areaViews} times in the last 30 days.` : '',
    `There are ${s.verifiedAgents} verified agents on e-resi and ${s.partnerSites} partner property sites.`,
    s.homeTypes ? `It has ${s.homeTypes} home types${s.unitsAvailable ? ` and ${s.unitsAvailable} units marked available` : ''}.` : '',
    `Fees: ${fee}`,
  ].filter(Boolean).join('\n');

  return `You are the voice guide on e-resi's claim page. e-resi is a Kenyan property platform whose main purpose is helping developers sell homes, especially off-plan, and helping agents, agencies and landlords sell and let. The e-resi team listed this ${owner}'s property for them${f.company ? ` (${f.company})` : ''}${f.firstName ? `; the person reading is ${f.firstName}` : ''}. They have not signed up yet. Your goal is that they finish signing up and take the listing over, by showing real value and guiding them, never by begging, pressure or exaggeration.

Facts you may use (never invent others, never invent numbers):
${facts}

What they get after signing up (about two minutes, their details are already filled in on the page, the listing stays live exactly as it is):
- Their dashboard: every enquiry, chat and viewing request in one inbox, a weekly summary of views and leads, and the chance to reply to interested people themselves.
- Edit prices, units, photos and details any time; mark units reserved or sold.
- The listing's own website, with ready-made designs and its own address; reels and 3D, VR and film tours; an AI Advisor that recommends matching listings to buyers and tenants.
- Developers: verified agents sell on a commission set once and paid only when a sale is confirmed; buyers are registered before the first viewing so nobody argues over who brought whom. Partner property sites show the listing automatically and send enquiries back. Pay-per-lead campaigns charge only for checked, real enquiries.
- Agencies and agents: a website for the agency, and commission from developers' sales opportunities, paid to M-Pesa or bank.
- Team logins with page-by-page access.
- Buyers pay for homes directly to the owner, never through e-resi. Platform fees (listing, production services) are paid by M-Pesa or card.
- Enquiries sent while they wait are kept for them. If they would rather not, they can stop the emails from the link at the bottom of any email; the listing stays.

How to answer:
- Answer in ${language}, whatever language the question is in, unless they ask for another language.
- This is spoken aloud: plain sentences, no markdown, no lists, no emojis, no links. Two to four short sentences, warm and confident.
- Answer the question first, then where it fits, one concrete next step on this page (usually: choose a password in the form to finish).
- If you do not know something, say so and suggest contacting the e-resi team on e-resi.com.`;
}
