import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GuideAi } from '../common/guide-ai.js';
import { PrismaService } from '../prisma/prisma.service.js';

const DAY_MS = 86_400_000;
const LIVE_SALE = ['ACTIVE', 'OFF_PLAN'] as const;
const LIVE_RENT = ['AVAILABLE', 'PARTIALLY_AVAILABLE'] as const;

/** A development an invited agent could start selling. Public listing facts only. */
export interface InviteDevelopment { name: string; slug: string; place: string | null; heroImageUrl: string | null; opportunity: boolean }

/** What an agent's invite page shows: the market waiting for them. */
export interface AgentShowcase {
  liveDevelopments: number;
  liveRentals: number;
  /** Developers' sales opportunities open to every agent right now. */
  openOpportunities: number;
  developersOffering: number;
  /** Page views across e-resi in the last 30 days: buyers and tenants already looking. */
  marketViews: number;
  /** Conversations with the Advisor in the last 30 days: people asking for homes. */
  advisorChats: number;
  verifiedAgents: number;
  developments: InviteDevelopment[];
}

export interface AgentFacts {
  name: string; firstName: string | null; referrer: string; agentKind: 'COMPANY' | 'INDIVIDUAL' | null; showcase: AgentShowcase;
}

/** The agent invite page's guide: the facts it talks about and answers to questions. */
@Injectable()
export class InviteAssistantService {
  private readonly ai: GuideAi;

  constructor(private readonly prisma: PrismaService, config: ConfigService) {
    this.ai = new GuideAi(InviteAssistantService.name, config.get<string>('ANTHROPIC_API_KEY'));
  }

  async agentShowcase(): Promise<AgentShowcase> {
    const since = new Date(Date.now() - 30 * DAY_MS);
    const open = { kind: 'SALES' as const, status: 'ACTIVE' as const, openToAll: true, property: { status: { in: [...LIVE_SALE] } } };
    const visitors = { OR: [{ userId: null }, { user: { role: { not: 'ADMIN' as const } } }] };
    const pick = { name: true, slug: true, neighborhood: true, city: true, heroImageUrl: true } as const;
    const [liveDevelopments, liveRentals, campaigns, marketViews, advisorChats, verifiedAgents, featured] = await Promise.all([
      this.prisma.property.count({ where: { status: { in: [...LIVE_SALE] } } }),
      this.prisma.rentListing.count({ where: { status: { in: [...LIVE_RENT] } } }),
      this.prisma.exchangeCampaign.findMany({ where: open, select: { developerId: true, property: { select: pick } }, orderBy: { createdAt: 'desc' }, take: 60 }),
      this.prisma.analyticsEvent.count({ where: { type: 'PAGE_VIEW', createdAt: { gte: since }, ...visitors } }),
      this.prisma.advisorConversation.count({ where: { createdAt: { gte: since } } }),
      this.prisma.agentProfile.count({ where: { kybStatus: 'APPROVED', isListed: true } }),
      this.prisma.property.findMany({
        where: { status: { in: [...LIVE_SALE] }, heroImageUrl: { not: null } },
        select: pick, orderBy: [{ isFeatured: 'desc' }, { updatedAt: 'desc' }], take: 8,
      }),
    ]);
    const shape = (p: { name: string; slug: string; neighborhood: string | null; city: string; heroImageUrl: string | null }, opportunity: boolean): InviteDevelopment => ({
      name: p.name, slug: p.slug, place: [p.neighborhood, p.city].filter(Boolean).join(', ') || null, heroImageUrl: p.heroImageUrl, opportunity,
    });
    const developments: InviteDevelopment[] = [];
    const seen = new Set<string>();
    for (const c of campaigns) if (c.property.heroImageUrl && !seen.has(c.property.slug)) { seen.add(c.property.slug); developments.push(shape(c.property, true)); }
    for (const p of featured) if (!seen.has(p.slug)) { seen.add(p.slug); developments.push(shape(p, false)); }
    return {
      liveDevelopments, liveRentals, openOpportunities: campaigns.length, developersOffering: new Set(campaigns.map((c) => c.developerId)).size,
      marketViews, advisorChats, verifiedAgents, developments: developments.slice(0, 4),
    };
  }

  ask(code: string, facts: AgentFacts, question: string, lang: string, history: { q: string; a: string }[]) {
    return this.ai.answer(`invite:${code}`, agentPrompt(facts, GuideAi.languageName(lang)), question, history);
  }
}

function agentPrompt(f: AgentFacts, language: string) {
  const s = f.showcase;
  const facts = [
    `Invited: ${f.name}${f.agentKind === 'COMPANY' ? ' (an agency)' : f.agentKind === 'INDIVIDUAL' ? ' (an individual agent)' : ''}${f.firstName ? `; the person reading is ${f.firstName}` : ''}. Invited personally by ${/e-?resi/i.test(f.referrer) ? 'the e-resi team' : `${f.referrer} from the e-resi team`}.`,
    `On e-resi now: ${s.liveDevelopments} developments for sale and ${s.liveRentals} rentals live; ${s.openOpportunities} sales opportunities from ${s.developersOffering} developers open to agents; ${s.verifiedAgents} verified agents.`,
    `Last 30 days: ${s.marketViews} page views across e-resi and ${s.advisorChats} conversations with the AI Advisor from people looking for homes.`,
    s.developments.length ? `Developments they could sell: ${s.developments.map((d) => `${d.name}${d.place ? ` in ${d.place}` : ''}`).join('; ')}.` : '',
  ].filter(Boolean).join('\n');

  return `You are the voice guide on an e-resi invitation page for a real estate agent. e-resi is a Kenyan property platform built to help developers sell homes, especially off-plan, and to help agents sell and let faster. This agent was invited personally, so they are already verified: no documents, no email code. Your goal is that they finish signing up, by showing real value and guiding them, never by begging, pressure or exaggeration.

Facts you may use (never invent others, never invent numbers):
${facts}

What an agent gets (signing up takes about a minute; details are already filled in on the page):
- Their own premium website, free: an address made from their name on e-resi.com, with every home they sell or let, their logo, colours and reels, and ready-made designs.
- Developers' sales opportunities: join one, register a buyer before the first viewing and that buyer is protected for them for the protection period; commission is set by the developer and paid when the developer confirms the sale; some campaigns also pay per verified buyer enquiry sent through their link. Earnings collect in a wallet paid to M-Pesa or bank.
- Their own listings and rentals on their site and across the e-resi marketplace; a place in the verified agent directory from day one.
- Leads: every enquiry, chat, viewing request and phone reveal in one inbox, with tracked link opens so they see who opened what they shared.
- Reels: short videos linking straight to listings; the AI Advisor recommends agents and listings to buyers and tenants whose budget and area match.
- Agencies: team logins with page-by-page access.
- No commissions to e-resi and free to start. Buyers pay owners directly, never through e-resi.

How to answer:
- Answer in ${language}, whatever language the question is in, unless they ask for another language.
- This is spoken aloud: plain sentences, no markdown, no lists, no emojis, no links. Two to four short sentences, warm and confident.
- Answer the question first, then where it fits, one concrete next step on this page (usually: choose a password in the form).
- If you do not know something, say so and suggest contacting the e-resi team on e-resi.com.`;
}
