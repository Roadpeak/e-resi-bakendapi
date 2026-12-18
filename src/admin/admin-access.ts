/**
 * Which admin pages a team member may open, and which API routes each page
 * needs. Admins with no AdminMember row, and members with role OWNER, have
 * every page. Everyone else is limited to the pages on their row.
 */

export const ADMIN_PAGES = [
  'users', 'developers', 'agents', 'invites',
  'properties', 'listings', 'rentals', 'reels', 'neighbourhoods',
  'billing', 'invoices', 'listing-fees', 'agent-fees', 'listing-plans', 'pricing',
  'production', 'services', 'homepage', 'agent-templates',
  'analytics', 'traffic', 'audit', 'support', 'notifications', 'comms', 'advisor', 'system', 'team', 'exchange', 'audio-guides',
] as const;
export type AdminPage = (typeof ADMIN_PAGES)[number];

/** Ready-made roles: a name and the pages it starts with. */
export const ADMIN_ROLES: Record<string, { label: string; pages: AdminPage[] | 'ALL' }> = {
  OWNER: { label: 'Owner', pages: 'ALL' },
  OPERATIONS: { label: 'Operations', pages: ['users', 'developers', 'agents', 'invites', 'properties', 'listings', 'rentals', 'reels', 'neighbourhoods', 'production', 'services', 'support', 'notifications'] },
  SUPPORT: { label: 'Support', pages: ['users', 'developers', 'agents', 'rentals', 'support', 'notifications'] },
  FINANCE: { label: 'Finance', pages: ['billing', 'invoices', 'listing-fees', 'agent-fees', 'listing-plans', 'pricing', 'services', 'analytics', 'exchange', 'audio-guides'] },
  CONTENT: { label: 'Content', pages: ['properties', 'listings', 'reels', 'neighbourhoods', 'homepage', 'agent-templates', 'audio-guides'] },
  GROWTH: { label: 'Growth', pages: ['invites', 'developers', 'agents', 'analytics', 'traffic', 'comms', 'advisor'] },
  CUSTOM: { label: 'Custom', pages: [] },
};

/**
 * Admin routes by path prefix (after /api/), most specific first. A route
 * opens for anyone holding one of its pages. '*' opens for every team member.
 */
const ROUTES: [string, (AdminPage | '*')[]][] = [
  ['admin/overview', ['*']], ['admin/trends', ['*']], ['admin/attention', ['*']],
  ['admin/team', ['team']],
  ['admin/company-teams', ['developers', 'agents']],
  ['admin/comms', ['comms']],
  ['admin/advisor', ['advisor']],
  ['admin/exchange', ['exchange']],
  ['admin/audio-guides', ['audio-guides']],
  ['admin/landlord', ['listing-plans', 'pricing']],
  ['admin/app-releases', ['system']],
  ['admin/support/unread', ['*']], ['admin/support', ['support']],
  ['admin/traffic', ['traffic', 'analytics', 'users']],
  ['admin/audit', ['audit']],
  ['admin/funnel', ['analytics']],
  ['admin/users', ['users', 'developers', 'agents', 'support']],
  ['admin/developers', ['developers', 'users']],
  ['admin/properties', ['properties', 'listings']],
  ['admin/rentals', ['rentals']], ['admin/inquiries', ['rentals', 'properties']], ['admin/bookings', ['rentals', 'properties']],
  ['admin/conversations', ['rentals', 'support']],
  ['admin/billing/listing-plans', ['listing-plans', 'properties']],
  ['admin/billing/production-orders', ['production']],
  ['admin/billing/invoices', ['invoices', 'billing', 'listing-fees']],
  ['admin/billing', ['billing', 'invoices']],
  ['admin/system/notifications', ['notifications', 'system']], ['admin/system/broadcast', ['notifications', 'system']],
  ['admin/system', ['system']],
  ['admin/pricing/settings', ['pricing', 'reels', 'listing-plans', 'system', 'agent-templates', 'audio-guides']],
  ['admin/pricing', ['pricing', 'listing-plans']],
  ['admin/listings', ['listings']],
  ['admin/reels', ['reels']],
  ['admin/service-requests', ['services', 'production']],
  ['admin/invites', ['invites']],
  ['admin/agent-templates', ['agent-templates']],
  ['traffic', ['traffic', 'analytics', 'properties', 'users']],
  ['billing/listing-fees', ['listing-fees']], ['billing/agent-fees', ['agent-fees']],
  ['billing/invoices', ['invoices', 'billing', 'listing-fees', 'agent-fees']],
  ['billing/listing-plans', ['listing-plans']],
  ['billing', ['billing', 'invoices']],
  ['agents', ['agents']],
  ['users', ['users', 'developers']],
  ['neighborhoods', ['neighbourhoods']],
  ['support', ['support']],
  ['reels', ['reels']],
  ['audio-guides', ['audio-guides', 'properties', 'listings']],
  ['production-tiers', ['pricing', 'production']],
  ['site', ['homepage']],
  ['properties', ['properties', 'listings', 'homepage']],
  ['rent-listings', ['listings', 'rentals', 'properties']],
  ['media', ['properties', 'listings', 'homepage', 'reels', 'neighbourhoods', 'invites', 'agent-templates']],
  ['documents', ['properties', 'listings']],
  ['analytics', ['analytics', 'properties']],
  ['inquiries', ['rentals', 'properties']], ['bookings', ['rentals', 'properties']], ['reservations', ['rentals', 'properties']], ['leads', ['rentals', 'properties']],
];

/** The pages that can open a route, or null when no page covers it. */
export function pagesForRoute(path: string): (AdminPage | '*')[] | null {
  const p = path.replace(/^\/+/, '').replace(/^api\//, '');
  const hit = ROUTES.find(([prefix]) => p === prefix || p.startsWith(`${prefix}/`));
  return hit ? hit[1] : null;
}

/** Keep only real page names, without repeats. */
export function cleanPages(pages: string[]): AdminPage[] {
  const ok = new Set<string>(ADMIN_PAGES);
  return [...new Set(pages.filter((p) => ok.has(p)))] as AdminPage[];
}

/** What a request's user may do in admin: everything, or a list of pages. */
export type AdminAccess = { full: true } | { full: false; role: string; pages: string[] };
