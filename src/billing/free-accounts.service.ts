import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { resolveAppUrl } from '../common/app-url.js';
import { MailService } from '../mail/mail.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { InvoicesService } from './invoices.service.js';
import { ListingPlanService } from './listing-plan.service.js';

const SELECT = {
  id: true, firstName: true, lastName: true, email: true, role: true,
  chargesWaivedAt: true, chargesWaivedUntil: true, chargesWaivedNote: true,
  agentProfile: { select: { displayName: true } }, developerProfile: { select: { companyName: true } },
} as const;

/**
 * Free accounts: an admin switches charges off for one agency, agent or
 * developer while everyone else keeps paying. Listing fees, website
 * templates, reels, websites and domains cost them nothing; production work
 * (photos, video, 3D and custom service requests) is still charged.
 * Each charge checks PricingService.chargesWaived.
 */
@Injectable()
export class FreeAccountsService {
  private readonly appUrl: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly invoices: InvoicesService,
    private readonly listings: ListingPlanService,
    private readonly notifications: NotificationsService,
    private readonly mail: MailService,
    config: ConfigService,
  ) {
    this.appUrl = resolveAppUrl(config);
  }

  private shape(u: { id: string; firstName: string; lastName: string; email: string; role: string; chargesWaivedAt: Date | null; chargesWaivedUntil: Date | null; chargesWaivedNote: string | null; agentProfile: { displayName: string } | null; developerProfile: { companyName: string } | null }) {
    const active = !!u.chargesWaivedAt && (!u.chargesWaivedUntil || u.chargesWaivedUntil > new Date());
    return {
      userId: u.id, role: u.role, email: u.email,
      name: u.developerProfile?.companyName ?? u.agentProfile?.displayName ?? `${u.firstName} ${u.lastName}`.trim(),
      free: active, since: u.chargesWaivedAt, until: u.chargesWaivedUntil, note: u.chargesWaivedNote,
      ended: !!u.chargesWaivedAt && !active,
    };
  }

  async state(userId: string) {
    const u = await this.prisma.user.findUnique({ where: { id: userId }, select: SELECT });
    if (!u) throw new NotFoundException('User not found');
    return this.shape(u);
  }

  /** Every account that is free now, or was until recently. */
  async list() {
    const rows = await this.prisma.user.findMany({ where: { chargesWaivedAt: { not: null } }, select: SELECT, orderBy: { chargesWaivedAt: 'desc' }, take: 500 });
    return rows.map((u) => this.shape(u));
  }

  async set(userId: string, actorId: string, dto: { free: boolean; until?: string | null; note?: string | null; announce?: boolean }) {
    const u = await this.prisma.user.findUnique({ where: { id: userId }, select: SELECT });
    if (!u) throw new NotFoundException('User not found');
    if (u.role !== 'AGENT' && u.role !== 'DEVELOPER') throw new BadRequestException('Only agents, agencies and developers pay for listings');

    if (!dto.free) {
      await this.prisma.user.update({ where: { id: userId }, data: { chargesWaivedAt: null, chargesWaivedUntil: null, chargesWaivedNote: null } });
      return { ...(await this.state(userId)), waived: 0, freed: 0 };
    }

    const until = dto.until ? new Date(dto.until) : null;
    if (until && (Number.isNaN(until.getTime()) || until <= new Date())) throw new BadRequestException('Pick an end date in the future');
    const wasFree = this.shape(u).free;
    await this.prisma.user.update({
      where: { id: userId },
      data: { chargesWaivedAt: wasFree ? u.chargesWaivedAt : new Date(), chargesWaivedUntil: until, chargesWaivedNote: dto.note?.trim().slice(0, 300) || null },
    });

    // What they owe right now goes too, and anything waiting on it unlocks.
    const reason = dto.note?.trim() || 'free account';
    const waived = await this.invoices.waiveOpenForFreeAccount(userId, actorId, reason);
    const freed = await this.listings.freeWaiting(userId);

    if (dto.announce !== false && !wasFree) await this.announce(u, until);
    return { ...(await this.state(userId)), waived, freed };
  }

  /** The promo: in the app and by email. */
  private async announce(u: { id: string; firstName: string; email: string; role: string }, until: Date | null) {
    const when = until ? ` until ${until.toLocaleDateString('en-KE', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Nairobi' })}` : '';
    const portal = u.role === 'AGENT' ? '/agent' : '/dashboard';
    const what = u.role === 'AGENT'
      ? 'Listing fees, your website and its address or domain, premium website templates and reels'
      : 'Listing fees, your development addresses and domains, and reels';
    const title = `Good news: e-resi is free for you${when}`;
    const body = `We’ve switched off charges on your account${when}. ${what} cost you nothing. Only production work, like photos, video and 3D tours, is still paid.`;
    await this.notifications.createNotification(u.id, 'GENERAL', title, body, undefined, undefined, portal).catch(() => undefined);
    await this.mail.sendNotice(u.email, title, `Hi ${u.firstName}, e-resi is on us`, `${body}\n\nList everything you have, add reels and make your pages your own. We can’t wait to see it.`,
      { label: 'Go to your dashboard', url: `${this.appUrl}${portal}` });
  }
}
