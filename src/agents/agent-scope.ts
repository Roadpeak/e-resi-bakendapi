import type { Prisma } from '@prisma/client';
import type { PrismaService } from '../prisma/prisma.service.js';

/**
 * The agent to credit for a lead that came through `?ref=`, or null.
 *
 * The id comes from a link anyone can edit, and a visitor's browser remembers
 * it for a month while they look at everything else. So it only counts on a
 * property or rental the agent actually handles: one they listed or manage, or
 * one its developer has assigned to them. Anything else is ignored rather than
 * refused, and the lead goes where it would have gone without the link.
 *
 * Chats apply the same test, so "your agent" means one thing everywhere.
 */
export async function creditedAgent(
  prisma: PrismaService,
  agentId: string | undefined | null,
  on: { propertyId?: string | null; rentListingId?: string | null },
): Promise<string | null> {
  if (!agentId) return null;
  const agent = await prisma.agentProfile.findUnique({ where: { id: agentId }, select: { id: true, kybStatus: true } });
  if (!agent || agent.kybStatus !== 'APPROVED') return null;

  let propertyId = on.propertyId ?? null;
  if (on.rentListingId) {
    const rental = await prisma.rentListing.findUnique({
      where: { id: on.rentListingId }, select: { managerKind: true, managingAgentId: true, listedByAgentId: true, propertyId: true },
    });
    if (rental?.listedByAgentId === agent.id) return agent.id;
    if (rental?.managerKind === 'AGENT' && rental.managingAgentId === agent.id) return agent.id;
    propertyId ??= rental?.propertyId ?? null;
  }
  if (!propertyId) return null;

  const property = await prisma.property.findUnique({
    where: { id: propertyId }, select: { listedByAgentId: true, developerId: true },
  });
  if (!property) return null;
  if (property.listedByAgentId === agent.id) return agent.id;
  // A partnership alone is not enough: agents work the properties they were handed.
  const assigned = property.developerId && await prisma.propertyAssignment.findFirst({
    where: {
      propertyId, isActive: true,
      partnership: { agentId: agent.id, developerId: property.developerId, status: 'ACTIVE' },
    },
    select: { id: true },
  });
  return assigned ? agent.id : null;
}

/** The developments an agent works: their own, and those a developer has assigned to them. */
export function handledBy(agentId: string): Prisma.PropertyWhereInput {
  return {
    OR: [
      { listedByAgentId: agentId },
      { agentAssignments: { some: { isActive: true, partnership: { agentId, status: 'ACTIVE' } } } },
    ],
  };
}
