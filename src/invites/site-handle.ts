import type { PrismaService } from '../prisma/prisma.service.js';
import { subdomainProblem } from '../properties/custom-domain.js';

/** "Bora Property Agents" → "bora-property-agents", unique across agent sites and development subdomains. */
export async function freeSiteHandle(prisma: PrismaService, name: string): Promise<string | null> {
  const base = name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  if (base.length < 3) return null;
  for (let n = 0; n < 50; n++) {
    const candidate = n === 0 ? base : `${base}-${n + 1}`;
    if (subdomainProblem(candidate)) continue;
    const [agent, property] = await Promise.all([
      prisma.agentProfile.findFirst({ where: { siteHandle: candidate }, select: { id: true } }),
      prisma.property.findFirst({ where: { subdomain: candidate }, select: { id: true } }),
    ]);
    if (!agent && !property) return candidate;
  }
  return null;
}
