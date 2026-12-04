export interface AgentSiteAddress {
  siteHandle: string | null;
  siteActivatedAt: Date | null;
  siteCustomDomain: string | null;
  siteDomainStatus: string | null;
}

/** Where an agent's own website is live: their domain once connected, else their e-resi address. */
export function agentSiteUrl(a: AgentSiteAddress): string | null {
  if (a.siteCustomDomain && a.siteDomainStatus === 'ACTIVE') return `https://${a.siteCustomDomain}`;
  if (a.siteHandle && a.siteActivatedAt) return `https://${a.siteHandle}.e-resi.com`;
  return null;
}
