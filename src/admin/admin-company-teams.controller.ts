import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Roles } from '../common/decorators/roles.decorator.js';
import { PrismaService } from '../prisma/prisma.service.js';

/**
 * Admin → Teams: which developers and agencies have added people to their
 * team on e-resi, how many, and how active those people are.
 */
@ApiTags('Admin')
@ApiBearerAuth()
@Roles(UserRole.ADMIN)
@Controller('admin/company-teams')
export class AdminCompanyTeamsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @ApiOperation({ summary: 'Admin: developers and agencies with their team members' })
  async list() {
    const live = { status: { in: ['ACTIVE' as const, 'OFF_PLAN' as const] } };
    const [developers, agencies, staff] = await Promise.all([
      this.prisma.developerProfile.findMany({
        select: { id: true, companyName: true, logoUrl: true, kybStatus: true, userId: true, user: { select: { lastSeenAt: true, isActive: true } }, _count: { select: { properties: { where: live } } } },
        take: 2000,
      }),
      this.prisma.agentProfile.findMany({
        where: { kind: 'COMPANY' },
        select: { id: true, displayName: true, logoUrl: true, kybStatus: true, userId: true, user: { select: { lastSeenAt: true, isActive: true } }, _count: { select: { ownedListings: { where: live }, listedRentListings: true } } },
        take: 2000,
      }),
      this.prisma.developerStaff.findMany({
        where: { status: { not: 'REVOKED' } },
        select: { id: true, developerId: true, agentId: true, email: true, name: true, status: true, pages: true, createdAt: true, user: { select: { firstName: true, lastName: true, lastSeenAt: true } } },
      }),
    ]);
    const lastActs = await this.prisma.staffActivity.groupBy({ by: ['staffId'], where: { staffId: { in: staff.map((s) => s.id) } }, _max: { createdAt: true } });
    const lastOf = new Map(lastActs.map((a) => [a.staffId, a._max.createdAt]));
    const membersOf = (key: 'developerId' | 'agentId', id: string) => staff.filter((s) => s[key] === id).map((s) => ({
      id: s.id, name: s.user ? `${s.user.firstName} ${s.user.lastName}`.trim() : s.name ?? null, email: s.email, status: s.status,
      pages: s.pages.length, invitedAt: s.createdAt,
      lastActiveAt: [lastOf.get(s.id), s.user?.lastSeenAt].filter(Boolean).sort((a, b) => b!.getTime() - a!.getTime())[0] ?? null,
    }));
    const row = (kind: 'DEVELOPER' | 'AGENCY', p: { id: string; name: string; logoUrl: string | null; kybStatus: string; userId: string; lastSeenAt: Date | null; listings: number }, members: ReturnType<typeof membersOf>) => ({
      kind, ...p, verified: p.kybStatus === 'APPROVED',
      members, active: members.filter((m) => m.status === 'ACTIVE').length, invited: members.filter((m) => m.status === 'INVITED').length,
      lastTeamActivity: members.map((m) => m.lastActiveAt).filter(Boolean).sort((a, b) => b!.getTime() - a!.getTime())[0] ?? null,
    });
    const rows = [
      ...developers.map((d) => row('DEVELOPER', { id: d.id, name: d.companyName, logoUrl: d.logoUrl, kybStatus: d.kybStatus, userId: d.userId, lastSeenAt: d.user.lastSeenAt, listings: d._count.properties }, membersOf('developerId', d.id))),
      ...agencies.map((a) => row('AGENCY', { id: a.id, name: a.displayName, logoUrl: a.logoUrl, kybStatus: a.kybStatus, userId: a.userId, lastSeenAt: a.user.lastSeenAt, listings: a._count.ownedListings + a._count.listedRentListings }, membersOf('agentId', a.id))),
    ].sort((x, y) => y.members.length - x.members.length || (y.lastSeenAt?.getTime() ?? 0) - (x.lastSeenAt?.getTime() ?? 0));
    const sum = (kind: string) => {
      const r = rows.filter((x) => x.kind === kind);
      return { total: r.length, withTeam: r.filter((x) => x.members.length).length, members: r.reduce((n, x) => n + x.members.length, 0), active: r.reduce((n, x) => n + x.active, 0) };
    };
    return { summary: { developers: sum('DEVELOPER'), agencies: sum('AGENCY') }, rows };
  }
}
