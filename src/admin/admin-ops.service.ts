import { Injectable, NotFoundException } from '@nestjs/common';
import { RentListingStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { PaginationDto } from '../common/dto/pagination.dto.js';

/** Cross-developer oversight: rentals, leads, bookings and conversations. */
@Injectable()
export class AdminOpsService {
  constructor(private readonly prisma: PrismaService) {}

  // ─── Rentals ──────────────────────────────────────────────────────────────

  async rentListings(pagination: PaginationDto, status?: RentListingStatus) {
    const where = status ? { status } : {};
    const [data, total] = await Promise.all([
      this.prisma.rentListing.findMany({
        where,
        skip: pagination.skip,
        take: pagination.limit ?? 20,
        orderBy: { createdAt: 'desc' },
        include: {
          developer: { select: { companyName: true } },
          property: { select: { slug: true, name: true } },
          rentUnits: {
            select: { id: true, label: true, floor: true, available: true, total: true, pricePerMonth: true },
          },
        },
      }),
      this.prisma.rentListing.count({ where }),
    ]);

    return { data, meta: this.meta(total, pagination) };
  }

  async setRentListingStatus(id: string, status: RentListingStatus) {
    const before = await this.prisma.rentListing.findUnique({ where: { id } });
    if (!before) throw new NotFoundException('Rent listing not found');
    const after = await this.prisma.rentListing.update({ where: { id }, data: { status } });
    return { before, after };
  }

  // ─── Inquiries ────────────────────────────────────────────────────────────

  async inquiries(pagination: PaginationDto, status?: string) {
    const where = status ? { status: status as never } : {};
    const [data, total] = await Promise.all([
      this.prisma.inquiry.findMany({
        where,
        skip: pagination.skip,
        take: pagination.limit ?? 20,
        orderBy: { createdAt: 'desc' },
        include: {
          property: {
            select: { slug: true, name: true, developer: { select: { companyName: true } } },
          },
        },
      }),
      this.prisma.inquiry.count({ where }),
    ]);

    return { data, meta: this.meta(total, pagination) };
  }

  // ─── Bookings ─────────────────────────────────────────────────────────────

  async bookings(pagination: PaginationDto, status?: string) {
    const where = status ? { status: status as never } : {};
    const [data, total] = await Promise.all([
      this.prisma.booking.findMany({
        where,
        skip: pagination.skip,
        take: pagination.limit ?? 20,
        orderBy: { createdAt: 'desc' },
        include: {
          property: {
            select: { slug: true, name: true, developer: { select: { companyName: true } } },
          },
          user: { select: { email: true, firstName: true, lastName: true } },
        },
      }),
      this.prisma.booking.count({ where }),
    ]);

    return { data, meta: this.meta(total, pagination) };
  }

  // ─── Chat moderation ──────────────────────────────────────────────────────

  async conversations(pagination: PaginationDto) {
    const [data, total] = await Promise.all([
      this.prisma.conversation.findMany({
        skip: pagination.skip,
        take: pagination.limit ?? 20,
        orderBy: { lastMessageAt: 'desc' },
        include: {
          // Either side can now be a customer, developer or agent, so both
          // parties are selected the same way.
          initiator: { select: { id: true, email: true, firstName: true, lastName: true, role: true } },
          counterparty: { select: { id: true, email: true, firstName: true, lastName: true, role: true } },
          property: { select: { slug: true, name: true } },
          rentListing: { select: { slug: true, name: true } },
          agent: { select: { id: true, displayName: true } },
          _count: { select: { messages: true } },
        },
      }),
      this.prisma.conversation.count(),
    ]);

    return { data, meta: this.meta(total, pagination) };
  }

  /** Full transcript — read-only, for investigating a complaint. */
  async messages(conversationId: string) {
    const conversation = await this.prisma.conversation.findUnique({
      where: { id: conversationId },
      include: {
        initiator: { select: { email: true, firstName: true, lastName: true, role: true } },
        counterparty: { select: { email: true, firstName: true, lastName: true, role: true } },
        property: { select: { slug: true, name: true } },
        rentListing: { select: { slug: true, name: true } },
        agent: { select: { id: true, displayName: true } },
      },
    });
    if (!conversation) throw new NotFoundException('Conversation not found');

    const messages = await this.prisma.chatMessage.findMany({
      where: { conversationId },
      orderBy: { createdAt: 'asc' },
      include: { sender: { select: { id: true, firstName: true, lastName: true, email: true } } },
    });

    return { conversation, messages };
  }

  // ─── Analytics ────────────────────────────────────────────────────────────

  /** Conversion funnel plus the properties drawing the most interest. */
  /**
   * The analytics page: the funnel for this period and the one before it,
   * each step by day, and where the interest went.
   */
  async funnel(days = 30) {
    const n = Math.max(1, Math.min(days, 365));
    const since = new Date();
    since.setHours(0, 0, 0, 0);
    since.setDate(since.getDate() - (n - 1));
    const before = new Date(since);
    before.setDate(before.getDate() - n);
    const range = { gte: since };
    const prev = { gte: before, lt: since };

    const count = (r: { gte: Date; lt?: Date }) => Promise.all([
      this.prisma.analyticsEvent.count({ where: { type: 'PAGE_VIEW', createdAt: r } }),
      this.prisma.inquiry.count({ where: { createdAt: r } }),
      this.prisma.booking.count({ where: { createdAt: r } }),
      this.prisma.reservation.count({ where: { createdAt: r } }),
      this.prisma.user.count({ where: { createdAt: r } }),
      this.prisma.payment.aggregate({ where: { status: 'COMPLETED', createdAt: r }, _sum: { amount: true } }).then((x) => x._sum.amount ?? 0),
    ]);
    const stamp = { select: { createdAt: true }, where: { createdAt: range } } as const;
    const [[views, inquiries, bookings, reservations, signups, revenue], [pv, pi, pb, pr, ps, prev$], topProperties,
      viewDays, inqDays, bookDays, resDays, users, pays, inqPlaces, listings] = await Promise.all([
      count(range), count(prev),
      this.prisma.analyticsEvent.groupBy({
        by: ['propertyId'],
        where: { type: 'PAGE_VIEW', createdAt: range, propertyId: { not: null } },
        _count: { _all: true },
        orderBy: { _count: { propertyId: 'desc' } },
        take: 8,
      }),
      // Page views can run to millions: counted by day in the database.
      this.prisma.$queryRaw<{ d: string; n: bigint }[]>`SELECT to_char("createdAt", 'YYYY-MM-DD') AS d, count(*) AS n FROM "AnalyticsEvent" WHERE "type" = 'PAGE_VIEW' AND "createdAt" >= ${since} GROUP BY 1`,
      this.prisma.inquiry.findMany(stamp),
      this.prisma.booking.findMany(stamp),
      this.prisma.reservation.findMany(stamp),
      this.prisma.user.findMany({ where: { createdAt: range }, select: { createdAt: true, role: true } }),
      this.prisma.payment.findMany({ where: { status: 'COMPLETED', createdAt: range }, select: { createdAt: true, amount: true } }),
      this.prisma.inquiry.findMany({ where: { createdAt: range }, select: { property: { select: { neighborhood: true, city: true } }, rentListing: { select: { neighborhood: true, city: true } } } }),
      this.prisma.property.groupBy({ by: ['status'], _count: { _all: true } }),
    ]);

    const ids = topProperties.map((p) => p.propertyId).filter((id): id is string => !!id);
    const [named, leads] = ids.length ? await Promise.all([
      this.prisma.property.findMany({ where: { id: { in: ids } }, select: { id: true, slug: true, name: true, heroImageUrl: true, developer: { select: { companyName: true } } } }),
      this.prisma.inquiry.groupBy({ by: ['propertyId'], where: { propertyId: { in: ids }, createdAt: range }, _count: { _all: true } }),
    ]) : [[], []];
    const byId = new Map(named.map((p) => [p.id, p]));
    const leadsBy = new Map(leads.map((l) => [l.propertyId, l._count._all]));

    // One row per day, in the server's calendar.
    const key = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const daily = Array.from({ length: n }, (_, i) => {
      const d = new Date(since);
      d.setDate(since.getDate() + i);
      return { date: key(d), views: 0, inquiries: 0, bookings: 0, reservations: 0, signups: 0, revenue: 0 };
    });
    const at = new Map(daily.map((r) => [r.date, r]));
    const tally = (rows: { createdAt: Date }[], k: 'views' | 'inquiries' | 'bookings' | 'reservations' | 'signups') => {
      for (const r of rows) { const row = at.get(key(r.createdAt)); if (row) row[k] += 1; }
    };
    for (const r of viewDays) { const row = at.get(r.d); if (row) row.views += Number(r.n); }
    tally(inqDays, 'inquiries'); tally(bookDays, 'bookings'); tally(resDays, 'reservations'); tally(users, 'signups');
    for (const p of pays) { const row = at.get(key(p.createdAt)); if (row) row.revenue += p.amount; }

    const tallyBy = <T,>(rows: T[], f: (r: T) => string | null | undefined) => {
      const m = new Map<string, number>();
      for (const r of rows) { const k = f(r); if (k) m.set(k, (m.get(k) ?? 0) + 1); }
      return [...m].sort((a, b) => b[1] - a[1]).map(([label, value]) => ({ label, value }));
    };

    return {
      funnel: { views, inquiries, bookings, reservations },
      totals: { views, inquiries, bookings, reservations, signups, revenue },
      previous: { views: pv, inquiries: pi, bookings: pb, reservations: pr, signups: ps, revenue: prev$ },
      daily,
      signupsByRole: tallyBy(users, (u) => u.role),
      inquiriesByArea: tallyBy(inqPlaces, (q) => (q.property?.neighborhood ?? q.rentListing?.neighborhood ?? q.property?.city ?? q.rentListing?.city ?? '')?.replace(/ ward$/i, '')).slice(0, 8),
      listingsByStatus: listings.map((l) => ({ label: l.status, value: l._count._all })).sort((a, b) => b.value - a.value),
      topProperties: topProperties.map((p) => ({
        views: p._count._all,
        inquiries: leadsBy.get(p.propertyId) ?? 0,
        property: byId.get(p.propertyId as string) ?? null,
      })),
    };
  }

  private meta(total: number, pagination: PaginationDto) {
    return {
      total,
      page: pagination.page ?? 1,
      limit: pagination.limit ?? 20,
      totalPages: Math.ceil(total / (pagination.limit ?? 20)),
    };
  }
}
