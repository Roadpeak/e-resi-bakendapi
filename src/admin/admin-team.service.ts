import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomBytes } from 'crypto';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service.js';
import { MailService } from '../mail/mail.service.js';
import { resolveAppUrl } from '../common/app-url.js';
import { AuditService } from './audit.service.js';
import { ADMIN_ROLES, cleanPages } from './admin-access.js';

const INVITE_DAYS = 7;
import type { AdminAccess } from './admin-access.js';

type Actor = { id: string; firstName?: string; lastName?: string; adminAccess?: AdminAccess };

/**
 * The e-resi admin team. Founders (admins without a membership row) and
 * members with role OWNER see every page; everyone else sees only theirs.
 */
@Injectable()
export class AdminTeamService {
  private readonly appUrl: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    private readonly audit: AuditService,
    config: ConfigService,
  ) {
    this.appUrl = resolveAppUrl(config);
  }

  /** Everyone with admin access: founders first, then invited members. */
  async list() {
    const [admins, members] = await Promise.all([
      this.prisma.user.findMany({
        where: { role: 'ADMIN' },
        select: { id: true, email: true, firstName: true, lastName: true, avatarUrl: true, lastLoginAt: true, isActive: true, createdAt: true, adminMembership: { select: { id: true } } },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.adminMember.findMany({
        orderBy: { createdAt: 'desc' },
        include: { user: { select: { id: true, firstName: true, lastName: true, avatarUrl: true, lastLoginAt: true, isActive: true } } },
      }),
    ]);
    return {
      founders: admins.filter((a) => !a.adminMembership).map(({ adminMembership: _, ...a }) => a),
      members: members.map(({ inviteToken: _, ...m }) => ({ ...m, inviteExpired: m.status === 'INVITED' && !!m.inviteExpiresAt && m.inviteExpiresAt < new Date() })),
      roles: ADMIN_ROLES,
    };
  }

  /**
   * Someone without full access can share only what they have themselves,
   * and can never hand out (or change) the Owner role.
   */
  private check(actor: Actor, role: string, pages: string[], target?: { role: string }) {
    const a = actor.adminAccess;
    if (!a || a.full) return;
    if (role === 'OWNER' || target?.role === 'OWNER') throw new ForbiddenException('Only an owner can do that');
    const extra = pages.filter((p) => !a.pages.includes(p));
    if (extra.length) throw new ForbiddenException(`You can only give pages you have yourself (not ${extra.join(', ')})`);
  }

  private pagesFor(role: string, pages?: string[]) {
    const preset = ADMIN_ROLES[role];
    if (!preset) throw new BadRequestException('Unknown role');
    if (preset.pages === 'ALL') return [];
    const list = cleanPages(pages?.length ? pages : preset.pages);
    if (!list.length) throw new BadRequestException('Give them at least one page');
    return list;
  }

  async invite(actor: Actor, dto: { email: string; name?: string; role: string; pages?: string[] }) {
    const email = dto.email.trim().toLowerCase();
    const pages = this.pagesFor(dto.role, dto.pages);
    this.check(actor, dto.role, pages);
    const user = await this.prisma.user.findUnique({ where: { email }, select: { id: true, role: true, adminMembership: { select: { id: true } } } });
    if (user && user.role === 'ADMIN' && !user.adminMembership) throw new BadRequestException('This person already has full admin access');
    if (user && user.role !== 'ADMIN') throw new BadRequestException('This email already has an e-resi account for something else. Use their work email instead.');

    const existing = await this.prisma.adminMember.findUnique({ where: { email } });
    if (existing?.status === 'ACTIVE') throw new BadRequestException('This person is already on the team');
    const token = randomBytes(32).toString('hex');
    const data = {
      name: dto.name?.trim() || null, role: dto.role, pages, status: 'INVITED' as const,
      inviteToken: token, inviteExpiresAt: new Date(Date.now() + INVITE_DAYS * 86_400_000),
      invitedById: actor.id, invitedByName: `${actor.firstName ?? ''} ${actor.lastName ?? ''}`.trim() || null,
    };
    const member = existing
      ? await this.prisma.adminMember.update({ where: { id: existing.id }, data })
      : await this.prisma.adminMember.create({ data: { email, ...data } });
    await this.send(member.email, member.name, dto.role, token, data.invitedByName);
    await this.audit.record({ actorId: actor.id, action: 'team.invite', targetType: 'AdminMember', targetId: member.id, summary: `Invited ${email} to the admin team as ${ADMIN_ROLES[dto.role].label}` });
    const { inviteToken: _, ...safe } = member;
    return safe;
  }

  private async send(email: string, name: string | null, role: string, token: string, from: string | null) {
    await this.mail.sendNotice(
      email,
      'You’ve been invited to the e-resi admin team',
      name ? `Welcome, ${name.split(' ')[0]}` : 'Welcome to the team',
      `${from ?? 'The e-resi team'} invited you to help run e-resi as ${ADMIN_ROLES[role]?.label ?? role}. Set your password to get started. The link works for ${INVITE_DAYS} days.`,
      { label: 'Join the team', url: `${this.appUrl}/admin-invite?token=${token}` },
    );
  }

  async resend(actor: Actor, id: string) {
    const m = await this.prisma.adminMember.findUnique({ where: { id } });
    if (!m) throw new NotFoundException('Team member not found');
    if (m.status !== 'INVITED') throw new BadRequestException('They have already joined');
    const token = randomBytes(32).toString('hex');
    await this.prisma.adminMember.update({ where: { id }, data: { inviteToken: token, inviteExpiresAt: new Date(Date.now() + INVITE_DAYS * 86_400_000) } });
    await this.send(m.email, m.name, m.role, token, `${actor.firstName ?? ''} ${actor.lastName ?? ''}`.trim() || null);
    return { ok: true };
  }

  async update(actor: Actor, id: string, dto: { role?: string; pages?: string[]; name?: string }) {
    const m = await this.prisma.adminMember.findUnique({ where: { id } });
    if (!m) throw new NotFoundException('Team member not found');
    if (m.userId === actor.id) throw new ForbiddenException('You can’t change your own access');
    const role = dto.role ?? m.role;
    const pages = dto.role !== undefined || dto.pages !== undefined ? this.pagesFor(role, dto.pages ?? (dto.role ? undefined : m.pages)) : m.pages;
    this.check(actor, role, pages, m);
    const updated = await this.prisma.adminMember.update({ where: { id }, data: { role, pages, ...(dto.name !== undefined && { name: dto.name.trim() || null }) } });
    await this.audit.record({ actorId: actor.id, action: 'team.update', targetType: 'AdminMember', targetId: id, summary: `${m.email}: ${ADMIN_ROLES[role]?.label ?? role}, ${role === 'OWNER' ? 'every page' : `${pages.length} pages`}`, changes: { before: { role: m.role, pages: m.pages }, after: { role, pages } } });
    const { inviteToken: _, ...safe } = updated;
    return safe;
  }

  /** Stops their access. The row stays, so the history still says who they were. */
  async revoke(actor: Actor, id: string) {
    const m = await this.prisma.adminMember.findUnique({ where: { id } });
    if (!m) throw new NotFoundException('Team member not found');
    if (m.userId === actor.id) throw new ForbiddenException('You can’t remove yourself');
    this.check(actor, m.role, [], m);
    await this.prisma.adminMember.update({ where: { id }, data: { status: 'REVOKED', inviteToken: null, inviteExpiresAt: null } });
    await this.audit.record({ actorId: actor.id, action: 'team.revoke', targetType: 'AdminMember', targetId: id, summary: `Removed ${m.email} from the admin team` });
    return { ok: true };
  }

  async restore(actor: Actor, id: string) {
    const m = await this.prisma.adminMember.findUnique({ where: { id } });
    if (!m || m.status !== 'REVOKED') throw new NotFoundException('Nothing to restore');
    if (!m.userId) return this.invite(actor, { email: m.email, name: m.name ?? undefined, role: m.role, pages: m.pages });
    await this.prisma.adminMember.update({ where: { id }, data: { status: 'ACTIVE' } });
    await this.audit.record({ actorId: actor.id, action: 'team.restore', targetType: 'AdminMember', targetId: id, summary: `Gave ${m.email} their admin access back` });
    return { ok: true };
  }

  // ─── Accepting (no account yet) ────────────────────────────────────────────

  private async open(token: string) {
    const m = await this.prisma.adminMember.findUnique({ where: { inviteToken: token } });
    if (!m || m.status !== 'INVITED') throw new NotFoundException('This invitation is no longer valid');
    if (m.inviteExpiresAt && m.inviteExpiresAt < new Date()) throw new BadRequestException('This invitation has expired. Ask for a new one.');
    return m;
  }

  async details(token: string) {
    const m = await this.open(token);
    const preset = ADMIN_ROLES[m.role];
    return { email: m.email, name: m.name, role: m.role, roleLabel: preset?.label ?? m.role, pages: preset?.pages === 'ALL' ? 'ALL' : m.pages, invitedBy: m.invitedByName };
  }

  async accept(token: string, dto: { firstName: string; lastName: string; password: string }) {
    const m = await this.open(token);
    if (!dto.password || dto.password.length < 8) throw new BadRequestException('Password must be at least 8 characters');
    if (!dto.firstName?.trim() || !dto.lastName?.trim()) throw new BadRequestException('Add your first and last name');
    const hashed = await bcrypt.hash(dto.password, 10);
    let user = await this.prisma.user.findUnique({ where: { email: m.email } });
    if (user && user.role !== 'ADMIN') throw new BadRequestException('This email already has an e-resi account for something else. Ask for an invite to a different email.');
    user = user
      ? await this.prisma.user.update({ where: { id: user.id }, data: { password: hashed, emailVerified: true, firstName: dto.firstName.trim(), lastName: dto.lastName.trim() } })
      : await this.prisma.user.create({ data: { email: m.email, password: hashed, firstName: dto.firstName.trim(), lastName: dto.lastName.trim(), role: 'ADMIN', emailVerified: true } });
    await this.prisma.adminMember.update({ where: { id: m.id }, data: { userId: user.id, status: 'ACTIVE', inviteToken: null, inviteExpiresAt: null } });
    return { email: m.email };
  }
}
