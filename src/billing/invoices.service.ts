import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import type { Invoice, InvoiceKind } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { MailService } from '../mail/mail.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PricingService } from '../admin/pricing.service.js';
import { PaystackService } from './paystack.service.js';
import { PaymentProvidersService } from './payment-providers.service.js';
import { resolveAppUrl } from '../common/app-url.js';
import { ConfigService } from '@nestjs/config';
import type { DocumentLine, DocumentParams } from '../mail/templates/document.js';
import { DocumentPdfService } from './document-pdf.service.js';

/** Subscription invoices go out this many days before the due date. */
const SUBSCRIPTION_LEAD_DAYS = 3;
/** Grace period granted by a reminder before the account is suspended. */
const TERMINATION_NOTICE_DAYS = 5;
/** Production work is due this long after it is ordered. */
const PRODUCTION_TERMS_DAYS = 7;

const day = (n: number) => n * 24 * 60 * 60 * 1000;

const fmtDate = (d: Date) =>
  d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

/** Runs after an invoice of a given kind is paid, e.g. to unlock what it bought. */
export type InvoicePaidHook = (invoice: Invoice) => Promise<void>;

@Injectable()
export class InvoicesService {
  private readonly logger = new Logger(InvoicesService.name);
  private readonly paidHooks = new Map<InvoiceKind, InvoicePaidHook>();

  /**
   * Lets the service that sold something react to its payment without this
   * service depending on it (which would be circular: it creates invoices
   * here).
   */
  onPaid(kind: InvoiceKind, hook: InvoicePaidHook) {
    this.paidHooks.set(kind, hook);
  }

  /**
   * Where an invoice of this kind is viewed and paid, as an app path. Kinds
   * sold outside the developer and agent portals (custom service requests,
   * which anyone can place) register one so the email button, the in-app
   * notification and the card-payment return all land on the right page.
   */
  private readonly pathResolvers = new Map<InvoiceKind, (invoice: Invoice) => Promise<string | null>>();
  onPath(kind: InvoiceKind, resolve: (invoice: Invoice) => Promise<string | null>) {
    this.pathResolvers.set(kind, resolve);
  }
  private async customPath(invoice: Invoice): Promise<string | null> {
    const resolve = this.pathResolvers.get(invoice.kind);
    return resolve ? resolve(invoice).catch(() => null) : null;
  }

  /** Withdraw an unpaid invoice, e.g. for a domain the developer removed. */
  async cancel(invoiceId: string) {
    await this.prisma.invoice.updateMany({
      where: { id: invoiceId, status: { notIn: ['PAID', 'CANCELLED', 'WAIVED'] } },
      data: { status: 'CANCELLED' },
    });
  }
  private readonly appUrl: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    private readonly notifications: NotificationsService,
    private readonly pricing: PricingService,
    private readonly paystack: PaystackService,
    private readonly providers: PaymentProvidersService,
    config: ConfigService,
    private readonly pdf: DocumentPdfService,
  ) {
    this.appUrl = resolveAppUrl(config);
  }

  // ─── Numbering ───────────────────────────────────────────────────────────

  /**
   * Sequential per-year reference. Counting existing rows would reuse a number
   * after a deletion, so this reads the highest issued number instead.
   */
  private async nextNumber(prefix: 'INV' | 'RCT'): Promise<string> {
    const year = new Date().getFullYear();
    const table = prefix === 'INV' ? this.prisma.invoice : this.prisma.receipt;
    const last = await (table as { findFirst: Function }).findFirst({
      where: { number: { startsWith: `${prefix}-${year}-` } },
      orderBy: { number: 'desc' },
      select: { number: true },
    });
    const seq = last ? Number.parseInt(String(last.number).split('-')[2], 10) + 1 : 1;
    return `${prefix}-${year}-${String(seq).padStart(6, '0')}`;
  }

  private async taxPercent(): Promise<number> {
    return Number(await this.pricing.getSetting('tax_rate_percent', '0'));
  }

  // ─── Creating invoices ───────────────────────────────────────────────────

  /**
   * Create and send an invoice. `issueAt` controls whether it goes out now or
   * is held as a draft until the scheduler releases it.
   */
  async create(params: {
    userId: string;
    kind: InvoiceKind;
    lines: DocumentLine[];
    dueAt: Date;
    listingFeeRunId?: string;
    agentFeeRunId?: string;
    propertyId?: string;
    /** DOMAIN invoices: what paying unlocks. */
    domainItem?: 'CUSTOM_DOMAIN' | 'SUBDOMAIN';
    notes?: string;
    currency?: string;
    /** Send immediately. Subscriptions pass false and are released by the cron. */
    sendNow?: boolean;
    /**
     * Line amounts already include tax, so back it out instead of adding it.
     * Listing-fee runs store the gross figure they charge, and taxing that
     * again would bill the customer twice for the same VAT.
     */
    linesIncludeTax?: boolean;
  }): Promise<Invoice> {
    const user = await this.prisma.user.findUnique({
      where: { id: params.userId },
      include: {
        developerProfile: { select: { companyName: true } },
        agentProfile: { select: { displayName: true } },
      },
    });
    if (!user) throw new NotFoundException('User not found');

    const taxPercent = await this.taxPercent();
    const lineTotal = params.lines.reduce((n, l) => n + l.amount, 0);

    const subtotal = params.linesIncludeTax
      ? Math.round((lineTotal / (1 + taxPercent / 100)) * 100) / 100
      : lineTotal;
    const taxAmount = Math.round((params.linesIncludeTax ? lineTotal - subtotal : subtotal * (taxPercent / 100)) * 100) / 100;

    const invoice = await this.prisma.invoice.create({
      data: {
        number: await this.nextNumber('INV'),
        kind: params.kind,
        status: params.sendNow ? 'ISSUED' : 'DRAFT',
        userId: user.id,
        listingFeeRunId: params.listingFeeRunId,
        agentFeeRunId: params.agentFeeRunId,
        propertyId: params.propertyId,
        domainItem: params.domainItem,
        billedToName: user.developerProfile?.companyName
          ?? user.agentProfile?.displayName
          ?? `${user.firstName} ${user.lastName}`.trim(),
        billedToEmail: user.email,
        lineItems: params.lines as unknown as object,
        subtotal,
        taxPercent,
        taxAmount,
        total: Math.round((subtotal + taxAmount) * 100) / 100,
        currency: params.currency ?? await this.pricing.platformCurrency(),
        dueAt: params.dueAt,
        issuedAt: params.sendNow ? new Date() : null,
        notes: params.notes,
      },
    });

    if (params.sendNow) await this.deliver(invoice.id);
    return invoice;
  }

  /**
   * Invoice a production order as soon as it is placed — the work is scheduled
   * against it, so the developer needs the bill immediately rather than at
   * month end.
   */
  async invoiceProduction(params: {
    userId: string;
    propertyId: string;
    propertyName: string;
    lines: DocumentLine[];
    currency?: string;
  }): Promise<Invoice> {
    return this.create({
      userId: params.userId,
      kind: 'PRODUCTION',
      propertyId: params.propertyId,
      lines: params.lines,
      currency: params.currency,
      dueAt: new Date(Date.now() + day(PRODUCTION_TERMS_DAYS)),
      notes: `Production for ${params.propertyName}`,
      sendNow: true,
    });
  }

  /**
   * Raise the invoice for a monthly listing-fee run, dated so it lands
   * SUBSCRIPTION_LEAD_DAYS before the charge. Returns null if one already
   * exists — the billing run can be re-run safely.
   */
  async invoiceListingFeeRun(runId: string): Promise<Invoice | null> {
    const run = await this.prisma.listingFeeRun.findUnique({
      where: { id: runId },
      include: {
        invoice: true,
        developer: { include: { user: { select: { id: true } } } },
      },
    });
    if (!run || run.invoice) return null;

    const [y, m] = run.period.split('-').map(Number);
    const periodLabel = new Date(y, m - 1, 1)
      .toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });

    // Charged on the 1st of the following month; the invoice precedes it.
    const chargeDate = new Date(y, m, 1);

    return this.create({
      userId: run.developer.user.id,
      kind: 'SUBSCRIPTION',
      listingFeeRunId: run.id,
      lines: [{
        description: `Listing fee — ${periodLabel}`,
        quantity: run.listingCount,
        unitAmount: run.listingCount > 0
          ? Math.round((run.amount / run.listingCount) * 100) / 100
          : 0,
        amount: run.amount,
      }],
      currency: run.currency,
      dueAt: chargeDate,
      sendNow: false,
      linesIncludeTax: true,
    });
  }

  /**
   * Raise and send the invoice for an agent's listing-fee run. Delivered
   * immediately — agent fees are charged the same day, so there is no cron
   * window to wait for. Idempotent per run.
   */
  async invoiceAgentFeeRun(runId: string): Promise<Invoice | null> {
    const run = await this.prisma.agentFeeRun.findUnique({
      where: { id: runId },
      include: {
        invoice: true,
        agent: { select: { userId: true } },
      },
    });
    if (!run || run.invoice || run.amount <= 0) return run?.invoice ?? null;

    const [y, m] = run.period.split('-').map(Number);
    const periodLabel = new Date(y, m - 1, 1)
      .toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });

    return this.create({
      userId: run.agent.userId,
      kind: 'SUBSCRIPTION',
      agentFeeRunId: run.id,
      lines: [{
        description: `Agent listing fee — ${periodLabel}`,
        quantity: 1,
        unitAmount: run.amount,
        amount: run.amount,
      }],
      currency: run.currency,
      dueAt: new Date(),
      sendNow: true,
      linesIncludeTax: true,
    });
  }

  // ─── Sending ─────────────────────────────────────────────────────────────

  /** Email the invoice and raise the in-app notification. */
  async deliver(invoiceId: string): Promise<void> {
    const invoice = await this.prisma.invoice.findUnique({ where: { id: invoiceId } });
    if (!invoice) throw new NotFoundException('Invoice not found');

    const isSubscription = invoice.kind === 'SUBSCRIPTION';
    const intro = isSubscription
      ? `Your listing fee for the coming period is due on ${fmtDate(invoice.dueAt)}. `
        + 'It will be charged automatically to your default payment method.'
      : invoice.kind === 'PRODUCTION' || invoice.kind === 'SERVICE_REQUEST'
        ? `Payment for your production order is due by ${fmtDate(invoice.dueAt)}.`
        : `Payment is due by ${fmtDate(invoice.dueAt)}.`;
    const customPath = await this.customPath(invoice);
    const billingUrl = customPath ? `${this.appUrl}${customPath}` : await this.billingUrl(invoice.userId);

    const invoiceDoc: DocumentParams = {
      heading: 'Invoice',
      number: invoice.number,
      billedToName: invoice.billedToName,
      billedToEmail: invoice.billedToEmail,
      lines: invoice.lineItems as unknown as DocumentLine[],
      subtotal: invoice.subtotal,
      taxPercent: invoice.taxPercent,
      taxAmount: invoice.taxAmount,
      total: invoice.total,
      currency: invoice.currency,
      meta: [
        { label: 'Issued', value: fmtDate(invoice.issuedAt ?? new Date()) },
        { label: 'Due', value: fmtDate(invoice.dueAt) },
      ],
      intro,
      cta: { label: 'View invoice', url: billingUrl },
      footnote: isSubscription
        ? 'No action is needed if your card is up to date. Listing fees stop as soon as a development is taken down.'
        : invoice.kind === 'PRODUCTION' || invoice.kind === 'SERVICE_REQUEST' ? 'Production is scheduled once payment is received. Pay by card or M-Pesa.'
          : 'What you are paying for is switched on as soon as payment is received.',
    };
    const invoicePdf = await this.pdf.render(invoiceDoc).catch(() => null);
    await this.mail.sendDocument(
      invoice.billedToEmail,
      `Invoice ${invoice.number} from e-resi`,
      invoiceDoc,
      invoicePdf ? [{ filename: `${invoice.number}.pdf`, content: invoicePdf }] : undefined,
    );

    await this.notifications.createNotification(
      invoice.userId,
      'INVOICE_ISSUED',
      `Invoice ${invoice.number}`,
      `${invoice.currency} ${invoice.total.toLocaleString()} is due on ${fmtDate(invoice.dueAt)}.`,
      invoice.id,
      'Invoice',
      customPath ?? undefined,
    );

    if (invoice.status === 'DRAFT') {
      await this.prisma.invoice.update({
        where: { id: invoice.id },
        data: { status: 'ISSUED', issuedAt: new Date() },
      });
    }
  }

  /**
   * Chase an unpaid invoice, warning that access ends in
   * TERMINATION_NOTICE_DAYS. Admin-triggered — the decision to threaten
   * suspension belongs to a person, not a schedule.
   */
  async sendReminder(invoiceId: string): Promise<Invoice> {
    const invoice = await this.prisma.invoice.findUnique({ where: { id: invoiceId } });
    if (!invoice) throw new NotFoundException('Invoice not found');
    if (invoice.status === 'PAID' || invoice.status === 'WAIVED') {
      throw new BadRequestException(`${invoice.number} is already ${invoice.status === 'WAIVED' ? 'waived' : 'paid'}`);
    }
    if (invoice.status === 'CANCELLED') {
      throw new BadRequestException(`${invoice.number} was cancelled`);
    }
    // Chasing a bill the customer was never sent — and threatening to suspend
    // them over it — is worse than not chasing at all.
    if (invoice.status === 'DRAFT') {
      throw new BadRequestException(
        `${invoice.number} has not been issued yet, so there is nothing to chase.`,
      );
    }

    const terminatesAt = new Date(Date.now() + day(TERMINATION_NOTICE_DAYS));
    const overdue = invoice.dueAt < new Date();
    const isSubscription = invoice.kind === 'SUBSCRIPTION';

    const warning = isSubscription
      ? `If payment is not received by ${fmtDate(terminatesAt)}, your developments will be `
        + 'taken offline and your account suspended.'
      : `If payment is not received by ${fmtDate(terminatesAt)}, this production order will be `
        + 'cancelled and any scheduled shoot released.';

    await this.mail.sendDocument(
      invoice.billedToEmail,
      `Reminder: invoice ${invoice.number} is ${overdue ? 'overdue' : 'due'}`,
      {
        heading: 'Payment reminder',
        number: invoice.number,
        numberLabel: 'Invoice',
        billedToName: invoice.billedToName,
        billedToEmail: invoice.billedToEmail,
        lines: invoice.lineItems as unknown as DocumentLine[],
        subtotal: invoice.subtotal,
        taxPercent: invoice.taxPercent,
        taxAmount: invoice.taxAmount,
        total: invoice.total,
        currency: invoice.currency,
        meta: [
          { label: 'Due', value: fmtDate(invoice.dueAt) },
          { label: 'Status', value: overdue ? 'Overdue' : 'Due' },
        ],
        callout: { tone: 'danger', text: warning },
        intro: overdue
          ? `This invoice was due on ${fmtDate(invoice.dueAt)} and remains unpaid.`
          : `This invoice falls due on ${fmtDate(invoice.dueAt)}.`,
        cta: { label: 'Pay now', url: await this.billingUrl(invoice.userId) },
        footnote: 'If you have already paid, please ignore this message.',
      },
    );

    await this.notifications.createNotification(
      invoice.userId,
      'INVOICE_REMINDER',
      `Invoice ${invoice.number} is ${overdue ? 'overdue' : 'due soon'}`,
      `${invoice.currency} ${invoice.total.toLocaleString()} — ${warning}`,
      invoice.id,
      'Invoice',
    );

    return this.prisma.invoice.update({
      where: { id: invoice.id },
      data: {
        terminatesAt,
        remindersSent: { increment: 1 },
        lastReminderAt: new Date(),
        ...(overdue && invoice.status === 'ISSUED' && { status: 'OVERDUE' as const }),
      },
    });
  }

  // ─── Settlement ──────────────────────────────────────────────────────────

  /**
   * Mark an invoice paid and issue its receipt. Idempotent: a second call
   * returns the existing receipt rather than allocating another number.
   */
  async markPaid(params: {
    invoiceId: string;
    method: string;
    reference?: string;
    paymentId?: string;
    paidAt?: Date;
  }) {
    const invoice = await this.prisma.invoice.findUnique({
      where: { id: params.invoiceId },
      include: { receipt: true },
    });
    if (!invoice) throw new NotFoundException('Invoice not found');
    if (invoice.receipt) return invoice.receipt;

    const paidAt = params.paidAt ?? new Date();

    const [, receipt] = await this.prisma.$transaction([
      this.prisma.invoice.update({
        where: { id: invoice.id },
        data: { status: 'PAID', paidAt, paymentId: params.paymentId, terminatesAt: null },
      }),
      this.prisma.receipt.create({
        data: {
          number: await this.nextNumber('RCT'),
          invoiceId: invoice.id,
          userId: invoice.userId,
          amount: invoice.total,
          currency: invoice.currency,
          method: params.method,
          reference: params.reference,
          paidAt,
        },
      }),
    ]);

    const receiptDoc: DocumentParams = {
      heading: 'Receipt',
      number: receipt.number,
      billedToName: invoice.billedToName,
      billedToEmail: invoice.billedToEmail,
      lines: invoice.lineItems as unknown as DocumentLine[],
      subtotal: invoice.subtotal,
      taxPercent: invoice.taxPercent,
      taxAmount: invoice.taxAmount,
      total: invoice.total,
      currency: invoice.currency,
      meta: [
        { label: 'Paid', value: fmtDate(paidAt) },
        { label: 'Method', value: params.method },
        { label: 'Invoice', value: invoice.number },
      ],
      callout: { tone: 'info', text: 'Paid in full — thank you.' },
      intro: 'This is your receipt. No further action is needed.',
      footnote: 'Keep this for your records.',
    };
    // The attachment is the document; the HTML body is just the preview.
    const receiptPdf = await this.pdf.render(receiptDoc).catch(() => null);
    await this.mail.sendDocument(
      invoice.billedToEmail,
      `Receipt ${receipt.number} from e-resi`,
      receiptDoc,
      receiptPdf ? [{ filename: `${receipt.number}.pdf`, content: receiptPdf }] : undefined,
    );

    await this.notifications.createNotification(
      invoice.userId,
      'RECEIPT_ISSUED',
      `Receipt ${receipt.number}`,
      `Payment of ${invoice.currency} ${invoice.total.toLocaleString()} received. Thank you.`,
      receipt.id,
      'Receipt',
    );

    const hook = this.paidHooks.get(invoice.kind);
    if (hook) {
      // Never let fulfilment failing undo a payment that has been recorded.
      await hook({ ...invoice, status: 'PAID', paidAt }).catch((e) =>
        this.logger.error(`Paid hook for ${invoice.number} failed: ${(e as Error).message}`));
    }

    return receipt;
  }

  // ─── Waiver ──────────────────────────────────────────────────────────────

  /**
   * Waive an unpaid monthly listing-fee invoice (developer or agent) — an
   * administrator's decision. Other invoice kinds are refused. The invoice becomes
   * WAIVED (settled, but not paid: no receipt, no payment, revenue reports
   * don't count it). Whatever paying would have unlocked is unlocked: the
   * suspension countdown stops, the billing run is closed as skipped, an
   * agent hidden for non-payment is listed again.
   * The caller records the audit entry.
   */
  async waive(params: { invoiceId: string; actorId: string; reason: string }) {
    const invoice = await this.prisma.invoice.findUnique({ where: { id: params.invoiceId } });
    if (!invoice) throw new NotFoundException('Invoice not found');
    if (invoice.status === 'PAID') throw new BadRequestException(`${invoice.number} is already paid`);
    if (invoice.status === 'WAIVED') throw new BadRequestException(`${invoice.number} is already waived`);
    if (invoice.status === 'CANCELLED') throw new BadRequestException(`${invoice.number} was cancelled`);
    // Only the monthly listing fee (developer or agent) can be waived —
    // production, domains and other charges are paid for real work.
    const isListingFee = invoice.kind === 'LISTING'
      || (invoice.kind === 'SUBSCRIPTION' && (!!invoice.listingFeeRunId || !!invoice.agentFeeRunId));
    if (!isListingFee) {
      throw new BadRequestException('Only monthly listing-fee invoices can be waived');
    }

    const waivedAt = new Date();
    const updated = await this.prisma.invoice.update({
      where: { id: invoice.id },
      data: {
        status: 'WAIVED',
        waivedAt,
        waivedById: params.actorId,
        waiverReason: params.reason,
        terminatesAt: null,
      },
    });

    // Close the billing run this invoice belongs to, so the next sweep does
    // not try to charge it again.
    if (invoice.listingFeeRunId) {
      await this.prisma.listingFeeRun.update({
        where: { id: invoice.listingFeeRunId },
        data: { status: 'SKIPPED', failureText: `Waived by admin: ${params.reason}`.slice(0, 500) },
      }).catch((e) => this.logger.error(`Waive: listing run ${invoice.listingFeeRunId}: ${(e as Error).message}`));
    }
    if (invoice.agentFeeRunId) {
      const run = await this.prisma.agentFeeRun.update({
        where: { id: invoice.agentFeeRunId },
        data: { status: 'SKIPPED', failureText: `Waived by admin: ${params.reason}`.slice(0, 500), graceEndsAt: null },
        select: { agentId: true },
      }).catch((e) => { this.logger.error(`Waive: agent run ${invoice.agentFeeRunId}: ${(e as Error).message}`); return null; });
      // A waived fee lifts a non-payment suspension, as paying would.
      if (run) {
        await this.prisma.agentProfile.update({
          where: { id: run.agentId },
          data: { isListed: true, suspendedAt: null },
        }).catch(() => undefined);
      }
    }

    // A waived per-listing fee puts the listing live, exactly as paying would.
    if (invoice.kind === 'LISTING') {
      const hook = this.paidHooks.get('LISTING');
      if (hook) await hook(updated).catch((e) => this.logger.error(`Waive hook ${invoice.number}: ${(e as Error).message}`));
    }

    await this.notifications.createNotification(
      invoice.userId,
      'GENERAL',
      `Listing fee waived (${invoice.number})`,
      `Your listing fee of ${invoice.currency} ${invoice.total.toLocaleString()} has been waived. Nothing is owed on it.`,
      invoice.id,
      'Invoice',
    ).catch(() => undefined);

    return updated;
  }

  /**
   * An account an admin just made free: every open bill that isn't for
   * production work is waived (not paid: no receipt, revenue ignores it) and
   * whatever paying would have unlocked is unlocked. No notice per invoice;
   * the caller tells the person once.
   */
  async waiveOpenForFreeAccount(userId: string, actorId: string, reason: string) {
    const open = await this.prisma.invoice.findMany({
      where: { userId, status: { in: ['DRAFT', 'ISSUED', 'OVERDUE'] }, kind: { notIn: ['PRODUCTION', 'SERVICE_REQUEST'] } },
    });
    for (const invoice of open) {
      const updated = await this.prisma.invoice.update({
        where: { id: invoice.id },
        data: { status: 'WAIVED', waivedAt: new Date(), waivedById: actorId, waiverReason: reason.slice(0, 500), terminatesAt: null },
      });
      const note = `Free account: ${reason}`.slice(0, 500);
      if (invoice.listingFeeRunId) {
        await this.prisma.listingFeeRun.update({ where: { id: invoice.listingFeeRunId }, data: { status: 'SKIPPED', failureText: note } }).catch(() => undefined);
      }
      if (invoice.agentFeeRunId) {
        const run = await this.prisma.agentFeeRun.update({ where: { id: invoice.agentFeeRunId }, data: { status: 'SKIPPED', failureText: note, graceEndsAt: null }, select: { agentId: true } }).catch(() => null);
        if (run) await this.prisma.agentProfile.update({ where: { id: run.agentId }, data: { isListed: true, suspendedAt: null } }).catch(() => undefined);
      }
      const hook = this.paidHooks.get(invoice.kind);
      if (hook) await hook(updated).catch((e) => this.logger.error(`Free-account hook ${invoice.number}: ${(e as Error).message}`));
    }
    return open.length;
  }

  // ─── Paying an invoice ───────────────────────────────────────────────────

  /**
   * Load an invoice and confirm it is actually payable: owned by this user (when
   * given), not already paid, not cancelled, and issued. Shared by every payment
   * channel so "already paid" reads the same whether it came from card or M-Pesa.
   */
  private async assertPayable(invoiceId: string, userId?: string) {
    const invoice = await this.prisma.invoice.findUnique({
      where: { id: invoiceId },
      include: { receipt: true },
    });
    if (!invoice) throw new NotFoundException('Invoice not found');
    if (userId && invoice.userId !== userId) throw new NotFoundException('Invoice not found');
    if (invoice.status === 'PAID' || invoice.receipt) {
      throw new BadRequestException(`${invoice.number} is already paid`);
    }
    if (invoice.status === 'WAIVED') {
      throw new BadRequestException(`${invoice.number} was waived — nothing to pay`);
    }
    if (invoice.status === 'CANCELLED') {
      throw new BadRequestException(`${invoice.number} was cancelled`);
    }
    if (invoice.status === 'DRAFT') {
      throw new BadRequestException(`${invoice.number} has not been issued yet`);
    }
    return invoice;
  }

  /**
   * Begin payment for an unpaid invoice.
   *
   * If the developer has a usable saved card, it is charged directly — no
   * redirect, nothing to re-enter. That is the same mechanism the monthly
   * listing-fee sweep already uses; the invoice button simply never used it,
   * which is why "Pay" asked for card details even with a card on file.
   *
   * Falls back to hosted checkout when there is no saved card, or when the
   * stored authorization is rejected. A card linked while the platform was on
   * Paystack test keys cannot be charged with live keys, so those rows are
   * marked for re-linking rather than left to fail on every attempt.
   *
   * Card details never reach this API. The reference embeds the invoice id so
   * the webhook can settle it without trusting anything the browser sends back.
   */
  async startPayment(invoiceId: string, userId: string) {
    const invoice = await this.assertPayable(invoiceId, userId);

    const user = await this.prisma.user.findUnique({
      where: { id: invoice.userId },
      select: { email: true, role: true },
    });
    if (!user) throw new NotFoundException('User not found');

    const amountMinor = Math.round(invoice.total * 100);
    const reference = `inv_${invoice.id}_${Date.now()}`;

    const savedCard = await this.prisma.linkedPaymentMethod.findFirst({
      where: {
        userId: invoice.userId,
        type: 'CARD',
        verification: 'VERIFIED',
        processorRef: { not: null },
      },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
    });

    if (savedCard?.processorRef) {
      try {
        const charge = await this.paystack.chargeAuthorization({
          email: user.email,
          authorizationCode: savedCard.processorRef,
          amountMinor,
          currency: invoice.currency,
          reference,
        });
        if (charge.successful) {
          const settled = await this.settleFromPaystack(invoice.id, charge.reference, invoice.userId);
          return {
            paid: true as const,
            chargedCard: { brand: savedCard.brand, last4: savedCard.last4 },
            invoice: settled,
          };
        }
        // Declined by the issuer rather than a bad authorization: let them try
        // another card on checkout instead of dead-ending here.
        this.logger.warn(`Saved-card charge declined for invoice ${invoice.number}`);
      } catch (err) {
        const message = (err as Error).message ?? '';
        this.logger.warn(
          `Saved card unusable for invoice ${invoice.number}: ${message}. Falling back to checkout.`,
        );
        // Paystack rejects an authorization from the other mode outright. Flag
        // it so the UI can ask for a re-link instead of silently retrying a
        // card that can never work again.
        if (/authorization|not found|invalid|test/i.test(message)) {
          await this.prisma.linkedPaymentMethod.update({
            where: { id: savedCard.id },
            data: { verification: 'FAILED' },
          }).catch(() => undefined);
        }
      }
    }

    const checkout = await this.paystack.startPayment({
      email: user.email,
      amountMinor,
      currency: invoice.currency,
      reference,
      // Agents pay from their own portal and must come back to it.
      // Service requests are paid from their own tracking page.
      callbackPath: (await this.customPath(invoice))
        ?? (user.role === 'AGENT' ? '/agent/billing' : '/dashboard/billing'),
      metadata: { userId, invoiceId: invoice.id, purpose: 'invoice_payment' },
    });
    return { paid: false as const, ...checkout };
  }

  /**
   * Safaricom's STK-push ceiling per transaction. Checked here rather than
   * left to Daraja so a developer gets an answer that names the invoice and
   * the alternative, not a raw gateway rejection.
   */
  private static readonly MPESA_MAX_KES = 250_000;

  /**
   * Send an M-Pesa STK push for exactly this invoice's total.
   *
   * The invoice is already in KES (the platform's billing currency), so unlike
   * the old flow this needs no USD→KES conversion or exchange rate at all — the
   * number on the STK prompt is the number on the invoice.
   */
  async startMpesaPayment(invoiceId: string, userId: string, phone: string) {
    const invoice = await this.assertPayable(invoiceId, userId);

    if (invoice.currency !== 'KES') {
      throw new BadRequestException(
        `${invoice.number} is billed in ${invoice.currency} — M-Pesa can only pay KES invoices. Pay by card instead.`,
      );
    }
    if (invoice.total > InvoicesService.MPESA_MAX_KES) {
      throw new BadRequestException(
        `M-Pesa can't process amounts over KES ${InvoicesService.MPESA_MAX_KES.toLocaleString()} `
        + `— ${invoice.number} is KES ${invoice.total.toLocaleString()}. Pay by card instead.`,
      );
    }

    const { checkoutRequestId, completed, sandbox } = await this.providers.mpesaStkPush(
      phone,
      invoice.total,
      `Invoice ${invoice.number}`,
      invoice.number,
    );

    // Recorded immediately so the callback — which only carries the
    // checkoutRequestId — has something to find and settle. Mirrors how the
    // pre-invoice M-Pesa flow correlated its callback.
    const payment = await this.prisma.payment.create({
      data: {
        userId: invoice.userId,
        amount: invoice.total,
        currency: invoice.currency,
        method: 'MPESA',
        status: completed ? 'COMPLETED' : 'PENDING',
        reference: `MPESA-${invoice.number}-${Date.now()}`,
        metadata: { checkoutRequestId, invoiceId: invoice.id, purpose: 'invoice_payment' },
      },
    });

    // Sandbox mode resolves instantly — there is no callback to wait for.
    if (completed) {
      await this.markPaid({
        invoiceId: invoice.id,
        method: 'M-Pesa',
        reference: payment.reference ?? undefined,
        paymentId: payment.id,
      });
    }

    return { checkoutRequestId, sandbox, invoiceNumber: invoice.number, amount: invoice.total };
  }

  /**
   * Settle an invoice from a confirmed Paystack transaction. Called by the
   * webhook, and by the browser return leg — both are idempotent because
   * markPaid returns the existing receipt rather than issuing a second one.
   */
  async settleFromPaystack(invoiceId: string, reference: string, userId?: string) {
    const result = await this.paystack.verifyTransaction(reference);
    if (!result.successful) {
      throw new BadRequestException('That payment has not completed');
    }

    const invoice = await this.prisma.invoice.findUnique({ where: { id: invoiceId } });
    if (!invoice) throw new NotFoundException('Invoice not found');
    // The webhook passes no userId; the browser leg does, and must not be able
    // to settle somebody else's invoice.
    if (userId && invoice.userId !== userId) throw new NotFoundException('Invoice not found');

    // Record the money before the receipt, so a payment is never invisible.
    const existing = await this.prisma.payment.findFirst({ where: { reference } });
    const payment = existing ?? await this.prisma.payment.create({
      data: {
        userId: invoice.userId,
        amount: result.amount / 100,
        currency: result.currency,
        method: 'PAYSTACK_CARD',
        status: 'COMPLETED',
        reference,
        metadata: { purpose: 'invoice_payment', invoiceId },
      },
    });

    return this.markPaid({
      invoiceId,
      method: 'Card',
      reference,
      paymentId: payment.id,
    });
  }

  /**
   * Settle an invoice from a Daraja STK callback. There is no browser return
   * leg for M-Pesa — Safaricom pushes this server-to-server once the customer
   * enters their PIN — so this is the only settlement path for this channel.
   *
   * Looked up by checkoutRequestId, which startMpesaPayment stored on the
   * Payment row it created before the push was even sent.
   */
  async settleFromMpesa(checkoutRequestId: string, succeeded: boolean, mpesaCode?: string) {
    const payment = await this.prisma.payment.findFirst({
      where: { metadata: { path: ['checkoutRequestId'], equals: checkoutRequestId } },
    });
    // An STK push Daraja knows about but this API does not raise silently —
    // Safaricom retries callbacks it cannot deliver, not ones we reject.
    if (!payment) return { settled: false };

    if (!succeeded) {
      await this.prisma.payment.update({ where: { id: payment.id }, data: { status: 'FAILED' } });
      return { settled: false };
    }

    const invoiceId = (payment.metadata as { invoiceId?: string } | null)?.invoiceId;
    if (!invoiceId) return { settled: false };

    await this.prisma.payment.update({
      where: { id: payment.id },
      data: { status: 'COMPLETED', ...(mpesaCode && { mpesaCode }) },
    });

    return {
      settled: true,
      receipt: await this.markPaid({
        invoiceId,
        method: 'M-Pesa',
        reference: mpesaCode ?? payment.reference ?? undefined,
        paymentId: payment.id,
      }),
    };
  }

  /**
   * A numbered receipt for a payment that answers no invoice — an M-Pesa
   * balance payment, an agent's listing fee. Same numbering sequence, same
   * email with the PDF attached, same in-app notification; just no invoice
   * behind it.
   */
  async issueStandaloneReceipt(params: {
    userId: string;
    amount: number;
    currency: string;
    method: string;
    reference?: string;
    description: string;
    paidAt?: Date;
  }) {
    const user = await this.prisma.user.findUnique({
      where: { id: params.userId },
      select: { email: true, firstName: true, lastName: true },
    });
    if (!user) throw new NotFoundException('User not found');

    const paidAt = params.paidAt ?? new Date();
    const receipt = await this.prisma.receipt.create({
      data: {
        number: await this.nextNumber('RCT'),
        userId: params.userId,
        amount: params.amount,
        currency: params.currency,
        method: params.method,
        reference: params.reference,
        description: params.description,
        paidAt,
      },
    });

    const name = `${user.firstName} ${user.lastName}`.trim() || user.email;
    const doc: DocumentParams = {
      heading: 'Receipt',
      number: receipt.number,
      billedToName: name,
      billedToEmail: user.email,
      lines: [{ description: params.description, quantity: 1, unitAmount: params.amount, amount: params.amount }],
      subtotal: params.amount,
      taxPercent: 0,
      taxAmount: 0,
      total: params.amount,
      currency: params.currency,
      meta: [
        { label: 'Paid', value: fmtDate(paidAt) },
        { label: 'Method', value: params.method },
        ...(params.reference ? [{ label: 'Reference', value: params.reference }] : []),
      ],
      callout: { tone: 'info' as const, text: 'Paid in full — thank you.' },
      intro: 'This is your receipt. No further action is needed.',
      footnote: 'Keep this for your records.',
    };
    const pdfBuf = await this.pdf.render(doc).catch(() => null);
    await this.mail.sendDocument(
      user.email,
      `Receipt ${receipt.number} from e-resi`,
      doc,
      pdfBuf ? [{ filename: `${receipt.number}.pdf`, content: pdfBuf }] : undefined,
    );

    await this.notifications.createNotification(
      params.userId,
      'RECEIPT_ISSUED',
      `Receipt ${receipt.number}`,
      `Payment of ${params.currency} ${params.amount.toLocaleString()} received. Thank you.`,
      receipt.id,
      'Receipt',
    );

    return receipt;
  }

  // ─── Scheduled work ──────────────────────────────────────────────────────

  /**
   * Release subscription invoices SUBSCRIPTION_LEAD_DAYS before they fall due,
   * and flag anything past its due date as overdue.
   */
  @Cron(CronExpression.EVERY_DAY_AT_7AM, { name: 'invoice-dispatch', timeZone: 'Africa/Nairobi' })
  async dispatchDue(): Promise<{ issued: number; markedOverdue: number }> {
    const horizon = new Date(Date.now() + day(SUBSCRIPTION_LEAD_DAYS));

    const pending = await this.prisma.invoice.findMany({
      where: { status: 'DRAFT', dueAt: { lte: horizon } },
      select: { id: true },
      take: 500,
    });
    for (const { id } of pending) {
      try {
        await this.deliver(id);
      } catch (err) {
        // One bad address must not stop the rest of the run.
        this.logger.error(`Could not deliver invoice ${id}: ${(err as Error).message}`);
      }
    }

    const { count } = await this.prisma.invoice.updateMany({
      where: { status: 'ISSUED', dueAt: { lt: new Date() } },
      data: { status: 'OVERDUE' },
    });

    if (pending.length || count) {
      this.logger.log(`Invoices: ${pending.length} issued, ${count} marked overdue`);
    }
    return { issued: pending.length, markedOverdue: count };
  }

  // ─── Queries ─────────────────────────────────────────────────────────────

  /** The payer's billing page: agents have their own under /agent. */
  private async billingUrl(userId: string) {
    const u = await this.prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
    return `${this.appUrl}${u?.role === 'AGENT' ? '/agent/billing' : '/dashboard/billing'}`;
  }

  async listMine(userId: string) {
    return this.prisma.invoice.findMany({
      where: { userId, status: { not: 'DRAFT' } },
      include: { receipt: true },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  async listAll(filters: { status?: string; kind?: string; q?: string } = {}) {
    return this.prisma.invoice.findMany({
      where: {
        ...(filters.status && { status: filters.status as never }),
        ...(filters.kind && { kind: filters.kind as never }),
        ...(filters.q && {
          OR: [
            { number: { contains: filters.q, mode: 'insensitive' as const } },
            { billedToName: { contains: filters.q, mode: 'insensitive' as const } },
            { billedToEmail: { contains: filters.q, mode: 'insensitive' as const } },
          ],
        }),
      },
      include: { receipt: true, user: { select: { id: true, email: true } } },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
  }

  async getOne(id: string, userId?: string) {
    const invoice = await this.prisma.invoice.findUnique({
      where: { id },
      include: { receipt: true, property: { select: { name: true, slug: true } } },
    });
    if (!invoice) throw new NotFoundException('Invoice not found');
    // A developer may only read their own; admins pass no userId.
    if (userId && invoice.userId !== userId) throw new NotFoundException('Invoice not found');
    return invoice;
  }
}
