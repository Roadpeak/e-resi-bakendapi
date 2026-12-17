import type { ManagedOwnerKind } from '@prisma/client';

/**
 * The short tour of e-resi that owners we listed for get while they haven't
 * claimed: one feature per email, in this order, each with a picture showing
 * it and the claim button. Each owner gets only the ones that fit them (a
 * developer, an agency, an agent or a landlord; a development or a rental).
 * The words are in comms/automation-rules.ts (OWNER_RULES) and editable in
 * Admin → Emails → Automatic.
 */
export const TOUR = [
  { kind: 'TOUR_WEBSITE', owners: ['DEVELOPER'], sale: true, rent: false, demo: 'website' },
  { kind: 'TOUR_AGENT_SITE', owners: ['AGENCY', 'AGENT'], sale: true, rent: true, demo: 'agent-site' },
  { kind: 'TOUR_LEADS', owners: ['DEVELOPER', 'AGENCY', 'AGENT', 'LANDLORD'], sale: true, rent: true, demo: 'leads' },
  { kind: 'TOUR_AGENTS', owners: ['DEVELOPER'], sale: true, rent: false, demo: 'agents' },
  { kind: 'TOUR_EARN', owners: ['AGENCY', 'AGENT'], sale: true, rent: true, demo: 'earn' },
  { kind: 'TOUR_PARTNERS', owners: ['DEVELOPER'], sale: true, rent: false, demo: 'partners' },
  { kind: 'TOUR_RESULTS', owners: ['DEVELOPER'], sale: true, rent: false, demo: 'results' },
  { kind: 'TOUR_TEAM', owners: ['DEVELOPER', 'AGENCY'], sale: true, rent: true, demo: 'team' },
  { kind: 'TOUR_REELS', owners: ['DEVELOPER', 'AGENCY', 'AGENT', 'LANDLORD'], sale: true, rent: true, demo: 'reels' },
] as const satisfies readonly { kind: string; owners: readonly ManagedOwnerKind[]; sale: boolean; rent: boolean; demo: string }[];

export type TourKind = (typeof TOUR)[number]['kind'];
export const TOUR_KINDS: string[] = TOUR.map((t) => t.kind);
/** Every owner email the automatic sender sends (the rest go out on their own triggers). */
export const OWNER_AUTO_KINDS: string[] = ['REMINDER', 'UNFINISHED', ...TOUR_KINDS];
/** The picture for a tour email, served by the web app. */
export const demoUrl = (demo: string) => `https://e-resi.com/email/features/${demo}.jpg`;
/** Days after the "listed" email before the tour starts. */
export const TOUR_START_DAYS = 3;
