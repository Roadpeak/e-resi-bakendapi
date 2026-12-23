import type { PartnerInviteKind, AgentKind } from '@prisma/client';

/**
 * The emails someone invited to e-resi gets until they join: the invitation
 * itself, then one feature per email (with a picture of it), a "nearly there"
 * if they opened the link but stopped, and now and then what they are missing,
 * with live numbers. The words are in comms/automation-rules.ts (INVITE_RULES),
 * editable in Admin → Emails → Automatic.
 */
export type InviteAudience = 'AGENCY' | 'AGENT' | 'DEVELOPER';

export const INVITE_TOUR = [
  { kind: 'TOUR_AGENT_SITE', for: ['AGENCY', 'AGENT'], demo: 'agent-site' },
  { kind: 'TOUR_WEBSITE', for: ['DEVELOPER'], demo: 'website' },
  { kind: 'TOUR_EARN', for: ['AGENCY', 'AGENT'], demo: 'earn' },
  { kind: 'TOUR_AGENTS', for: ['DEVELOPER'], demo: 'agents' },
  { kind: 'TOUR_LEADS', for: ['AGENCY', 'AGENT', 'DEVELOPER'], demo: 'leads' },
  { kind: 'TOUR_PARTNERS', for: ['DEVELOPER'], demo: 'partners' },
  { kind: 'TOUR_RESULTS', for: ['DEVELOPER'], demo: 'results' },
  { kind: 'TOUR_TEAM', for: ['AGENCY', 'DEVELOPER'], demo: 'team' },
  { kind: 'TOUR_REELS', for: ['AGENCY', 'AGENT', 'DEVELOPER'], demo: 'reels' },
] as const satisfies readonly { kind: string; for: readonly InviteAudience[]; demo: string }[];

export type InviteTourKind = (typeof INVITE_TOUR)[number]['kind'];
export type InviteMailKind = 'INTRO' | 'UNFINISHED' | 'REMINDER' | InviteTourKind;

export const audienceOf = (inv: { kind: PartnerInviteKind; agentKind: AgentKind | null }): InviteAudience =>
  inv.kind === 'DEVELOPER' ? 'DEVELOPER' : inv.agentKind === 'COMPANY' ? 'AGENCY' : 'AGENT';

/** Days after the invitation before the feature emails start. */
export const INVITE_TOUR_START_DAYS = 3;
/** Days after the invitation before the first "what you're missing". */
export const INVITE_REMINDER_START_DAYS = 7;
