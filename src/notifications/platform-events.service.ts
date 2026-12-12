import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NotificationType } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { MailService } from '../mail/mail.service.js';
import { NotificationsService } from './notifications.service.js';
import { resolveAppUrl } from '../common/app-url.js';

/**
 * One place where "something happened" becomes a notification.
 *
 * Every method delivers both an in-app notification and an email, and none of
 * them throw: a failed notification must never roll back the action that
 * caused it. Callers therefore do not need to wrap these in try/catch.
 *
 * Admin-facing events fan out to every active admin, so adding an
 * administrator is enough to put them on the distribution list.
 */
@Injectable()
export class PlatformEventsService {
  private readonly logger = new Logger(PlatformEventsService.name);
  private readonly appUrl: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly mail: MailService,
    config: ConfigService,
  ) {
    this.appUrl = resolveAppUrl(config);
  }

  // ─── Delivery primitives ─────────────────────────────────────────────────

  /** Notify one user in-app and by email. Swallows failures by design. */
  private async toUser(
    userId: string,
    type: NotificationType,
    title: string,
    body: string,
    opts: {
      email?: boolean;
      cta?: { label: string; path: string };
      resourceId?: string;
      resourceType?: string;
    } = {},
  ): Promise<void> {
    // Agents' billing lives under /agent: a developer billing link would
    // bounce them to their dashboard.
    if (opts.cta?.path === '/dashboard/billing') {
      const who = await this.prisma.user.findUnique({ where: { id: userId }, select: { role: true } }).catch(() => null);
      if (who?.role === 'AGENT') opts = { ...opts, cta: { ...opts.cta, path: '/agent/billing' } };
    }
    try {
      await this.notifications.createNotification(
        userId, type, title, body, opts.resourceId, opts.resourceType, opts.cta?.path,
      );
    } catch (err) {
      this.logger.error(`In-app notify failed for ${userId}: ${(err as Error).message}`);
    }

    if (opts.email === false) return;
    try {
      const user = await this.prisma.user.findUnique({
        where: { id: userId },
        select: { email: true },
      });
      if (!user) return;
      await this.mail.sendNotice(
        user.email,
        title,
        title,
        body,
        opts.cta ? { label: opts.cta.label, url: `${this.appUrl}${opts.cta.path}` } : undefined,
      );
    } catch (err) {
      this.logger.error(`Email notify failed for ${userId}: ${(err as Error).message}`);
    }
  }

  /**
   * Notify every active admin. Suspended admins are excluded — they have lost
   * access, so mailing them about work they cannot action is noise.
   */
  private async toAdmins(
    title: string,
    body: string,
    cta?: { label: string; path: string },
    resource?: { id: string; type: string },
    /**
     * Public traffic — inquiries, viewings, reservations — arrives far too
     * often to email every admin each time. Those land in-app only, where the
     * queue is the right surface. Reserve email for things that stall without
     * a person: a submission to review, a payment that failed.
     */
    email = true,
  ): Promise<void> {
    let admins: { id: string }[] = [];
    try {
      admins = await this.prisma.user.findMany({
        where: { role: 'ADMIN', isActive: true },
        select: { id: true },
      });
    } catch (err) {
      this.logger.error(`Could not load admins: ${(err as Error).message}`);
      return;
    }

    await Promise.all(admins.map((a) => this.toUser(
      a.id,
      'SYSTEM_ANNOUNCEMENT',
      title,
      body,
      { cta, email, resourceId: resource?.id, resourceType: resource?.type },
    )));
  }

  // ─── Developer-facing ────────────────────────────────────────────────────

  /** A listing went live. */
  async propertyApproved(userId: string, property: { id: string; name: string; slug: string }) {
    await this.toUser(
      userId,
      'PROPERTY_PUBLISHED',
      `${property.name} is live`,
      `${property.name} has been approved and is now visible to buyers on e-resi. `
      + 'Listing fees apply from the next billing period while it stays live.',
      {
        cta: { label: 'View listing', path: `/${property.slug}` },
        resourceId: property.id,
        resourceType: 'Property',
      },
    );
  }

  /**
   * Receipt for the developer who just submitted a development. It is not
   * public until an admin approves it, and without this the developer had no
   * signal that it was saved and waiting — some assumed it had failed.
   */
  async propertyInReview(userId: string, property: { id: string; name: string; slug: string }) {
    await this.toUser(
      userId,
      'GENERAL',
      `${property.name} is pending review`,
      `Thanks for submitting ${property.name}. It's saved to your account and our team is reviewing it now. `
      + "We'll let you know as soon as it's approved and live on e-resi, or if anything needs changing. "
      + 'You can keep adding units, media and details in the meantime.',
      {
        cta: { label: 'View development', path: `/dashboard/properties/${property.slug}` },
        resourceId: property.id,
        resourceType: 'Property',
      },
    );
  }

  /** A listing was sent back. The reason is the whole point of the message. */
  async propertyRejected(
    userId: string,
    property: { id: string; name: string; slug?: string },
    reason?: string | null,
  ) {
    await this.toUser(
      userId,
      'GENERAL',
      `${property.name} needs changes`,
      reason
        ? `${property.name} was not approved: ${reason}`
        : `${property.name} was not approved. Please review the listing and resubmit.`,
      {
        cta: {
          label: 'Edit listing',
          path: property.slug ? `/dashboard/properties/${property.slug}` : '/dashboard/properties',
        },
        resourceId: property.id,
        resourceType: 'Property',
      },
    );
  }

  async kybApproved(userId: string, companyName: string) {
    await this.toUser(
      userId,
      'KYB_APPROVED',
      'Your account is verified',
      `${companyName} has been verified. You can now publish developments on e-resi.`,
      { cta: { label: 'Add a development', path: '/dashboard/developments' } },
    );
  }

  async kybRejected(userId: string, companyName: string, reason?: string | null) {
    await this.toUser(
      userId,
      'KYB_REJECTED',
      'Verification needs attention',
      reason
        ? `${companyName} could not be verified: ${reason}`
        : `${companyName} could not be verified. Please review your submitted documents.`,
      { cta: { label: 'Update details', path: '/dashboard/settings' } },
    );
  }

  /** Ops booked a crew for an ordered service. */
  async productionScheduled(
    userId: string,
    order: { id: string; label: string; scheduledAt: Date },
    propertyName: string,
  ) {
    const when = order.scheduledAt.toLocaleDateString('en-GB', {
      weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
    });
    await this.toUser(
      userId,
      'GENERAL',
      `${order.label} booked for ${when}`,
      `Our crew is scheduled to carry out ${order.label.toLowerCase()} at ${propertyName} on ${when}. `
      + 'Please make sure site access is arranged.',
      { cta: { label: 'View production', path: '/dashboard/billing' }, resourceId: order.id, resourceType: 'ProductionOrder' },
    );
  }

  /**
   * A booked date moved. Distinct from productionScheduled so the developer
   * sees what changed rather than a second "booked" notice — they may already
   * have arranged site access around the original date.
   */
  async productionRescheduled(
    userId: string,
    order: { id: string; label: string; scheduledAt: Date; previousDate: Date | null },
    propertyName: string,
  ) {
    const fmt = (d: Date) => d.toLocaleDateString('en-GB', {
      weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
    });
    const when = fmt(order.scheduledAt);
    await this.toUser(
      userId,
      'GENERAL',
      `${order.label} moved to ${when}`,
      (order.previousDate
        ? `${order.label} at ${propertyName} has moved from ${fmt(order.previousDate)} to ${when}. `
        : `${order.label} at ${propertyName} is now booked for ${when}. `)
      + 'Please make sure site access is arranged for the new date.',
      { cta: { label: 'View production', path: '/dashboard/billing' }, resourceId: order.id, resourceType: 'ProductionOrder' },
    );
  }

  async productionDelivered(userId: string, order: { id: string; label: string }, propertyName: string) {
    await this.toUser(
      userId,
      'GENERAL',
      `${order.label} delivered`,
      `${order.label} for ${propertyName} is complete and the media is now on your listing.`,
      { cta: { label: 'View listing', path: '/dashboard/developments' }, resourceId: order.id, resourceType: 'ProductionOrder' },
    );
  }

  // ─── Admin-facing ────────────────────────────────────────────────────────

  async developerSubmittedKyb(companyName: string, profileId: string) {
    await this.toAdmins(
      'New verification to review',
      `${companyName} has submitted their onboarding and documents for verification.`,
      { label: 'Review submission', path: `/admin/developers/${profileId}` },
      { id: profileId, type: 'DeveloperProfile' },
    );
  }

  /** An agent is waiting on document review — the queue is otherwise poll-only. */
  async agentKycSubmitted(displayName: string, agentId: string) {
    await this.toAdmins(
      'Agent awaiting verification',
      `${displayName} submitted verification documents for review.`,
      { label: 'Review agent', path: '/admin/agents?status=PENDING' },
      { id: agentId, type: 'AgentProfile' },
    );
  }

  /**
   * Outcome of that review. A rejection carries the reason, since the agent
   * cannot fix anything without knowing what failed.
   */
  async agentKycReviewed(
    userId: string,
    displayName: string,
    status: 'APPROVED' | 'REJECTED' | string,
    rejectionReason?: string,
  ) {
    const approved = status === 'APPROVED';
    await this.toUser(
      userId,
      'GENERAL',
      approved ? 'Your agent account is verified' : 'Verification needs attention',
      approved
        ? `${displayName} is verified and now listed in the e-resi agent directory.`
        : `We could not verify ${displayName}. ${rejectionReason ?? ''} `
          + 'Update your documents and submit again.',
      {
        cta: { label: approved ? 'View my profile' : 'Update documents', path: '/agent/profile' },
      },
    );
  }

  /**
   * The verified badge was taken away. Says what is needed in plain words and
   * that the profile stays listed, so the agent fixes it rather than panics.
   */
  async agentBadgeRemoved(userId: string, displayName: string, reason: string, needs: string[]) {
    const words: Record<string, string> = { LICENCE: 'your practising licence', LINK: 'a working link (website or social page)', DOCUMENT: 'a supporting document', OTHER: 'the details below' };
    const list = needs.map((n) => words[n] ?? n.toLowerCase());
    await this.toUser(
      userId,
      'GENERAL',
      'Your verified badge is paused',
      `We have paused the blue verified badge on ${displayName}. You are still listed and can keep working. `
        + (list.length ? `To get it back, please send ${list.join(', ')}. ` : '')
        + `Reason: ${reason}`,
      { cta: { label: 'Send what is needed', path: '/agent/profile#badge' } },
    );
  }

  /** A developer's verified badge was paused. */
  async developerBadgeRemoved(userId: string, companyName: string, reason: string, needs: string[]) {
    const words: Record<string, string> = { LICENCE: 'your licence or registration certificate', LINK: 'a working link (website or social page)', DOCUMENT: 'a supporting document', OTHER: 'the details below' };
    const list = needs.map((n) => words[n] ?? n.toLowerCase());
    await this.toUser(
      userId,
      'GENERAL',
      'Your verified badge is paused',
      `We have paused the blue verified badge on ${companyName}. Your developments stay live. `
        + (list.length ? `To get it back, please send ${list.join(', ')}. ` : '')
        + `Reason: ${reason}`,
      { cta: { label: 'Send what is needed', path: '/dashboard/profile#badge' } },
    );
  }

  async developerBadgeRestored(userId: string, companyName: string) {
    await this.toUser(userId, 'GENERAL', 'Your verified badge is back',
      `Thanks for the details. ${companyName} shows the blue verified badge again across e-resi.`,
      { cta: { label: 'View my profile', path: '/dashboard/profile' } });
  }

  async developerBadgeEvidence(profileId: string, companyName: string) {
    await this.toAdmins('Badge evidence to review', `${companyName} sent the details requested to restore their verified badge.`,
      { label: 'Review', path: `/admin/developers/${profileId}` }, { id: profileId, type: 'DEVELOPER' });
  }

  /** The badge is back. */
  async agentBadgeRestored(userId: string, displayName: string) {
    await this.toUser(
      userId,
      'GENERAL',
      'Your verified badge is back',
      `Thanks for the details. ${displayName} shows the blue verified badge again across e-resi.`,
      { cta: { label: 'View my profile', path: '/agent/profile' } },
    );
  }

  /** An agent answered a badge request: someone needs to look. */
  async agentBadgeEvidence(agentId: string, displayName: string) {
    await this.toAdmins(
      'Badge evidence to review',
      `${displayName} sent the details requested to restore their verified badge.`,
      { label: 'Review', path: `/admin/agents/${agentId}` },
      { id: agentId, type: 'AGENT' },
    );
  }

  /**
   * A listing fee could not be collected. Names the deadline, because the
   * consequence is losing directory visibility and the agent can still avoid
   * it.
   */
  async agentFeeFailed(
    userId: string,
    displayName: string,
    reason: string,
    graceEndsAt: Date | null,
    amount: number,
    currency: string,
  ) {
    const deadline = graceEndsAt
      ? graceEndsAt.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
      : null;
    await this.toUser(
      userId,
      'GENERAL',
      'Your listing fee could not be collected',
      `We could not charge ${currency} ${amount.toLocaleString()} for ${displayName}: ${reason}. `
      + (deadline
        ? `Update your payment method before ${deadline} to stay listed in the agent directory.`
        : 'Update your payment method to stay listed in the agent directory.'),
      { cta: { label: 'Fix payment', path: '/agent/billing' } },
    );
  }

  /** The grace period expired — says plainly that this is reversible. */
  async agentDelisted(userId: string, displayName: string) {
    await this.toUser(
      userId,
      'GENERAL',
      `${displayName} is no longer listed`,
      'Your listing fee is still unpaid, so your profile has been hidden from the '
      + 'agent directory. Your account and data are intact — settle the fee and you '
      + 'will be listed again straight away.',
      { cta: { label: 'Settle now', path: '/agent/billing' } },
    );
  }

  /** Someone wants to work with you — needs an answer, so it is addressed. */
  /**
   * Something moved on a deal — a stage, a commission state, a new note.
   * One event type for all of it: the deal page is the source of truth and
   * every one of these is an invitation to open it.
   */
  async dealUpdated(userId: string, propertyName: string, summary: string, dealId: string) {
    await this.toUser(
      userId,
      'DEAL_UPDATED',
      `Deal update — ${propertyName}`,
      summary,
      {
        cta: { label: 'Open deal', path: `/dashboard/deals/${dealId}` },
        resourceId: dealId,
        resourceType: 'Deal',
      },
    );
  }

  /**
   * A mandate was published, answered, or requested. Published ones fan out
   * to every listed agent (email off — a launch alert is glanceable, not
   * urgent); answers go to one person and do email.
   */
  async mandateUpdated(
    userId: string,
    title: string,
    body: string,
    mandateId: string,
    opts: { email?: boolean } = {},
  ) {
    await this.toUser(userId, 'MANDATE_UPDATED', title, body, {
      email: opts.email ?? false,
      cta: { label: 'View mandates', path: '/dashboard/mandates' },
      resourceId: mandateId,
      resourceType: 'Mandate',
    });
  }

  /**
   * A lead that arrived through an agent's link, handed to that agent.
   *
   * This notification IS the routing promise: the platform told the visitor
   * "this is your agent", so the agent has to hear about the booking or
   * inquiry immediately — a routed lead nobody answers is worse than one
   * that went to the developer.
   */
  async leadRoutedToAgent(
    userId: string,
    kind: 'booking' | 'inquiry',
    propertyName: string,
    fromName: string,
    path: string,
  ) {
    await this.toUser(
      userId,
      'GENERAL',
      kind === 'booking'
        ? `Viewing request — ${propertyName}`
        : `New inquiry — ${propertyName}`,
      `${fromName} came through your link. This one is yours to handle.`,
      { cta: { label: kind === 'booking' ? 'Open bookings' : 'Open inquiries', path } },
    );
  }

  /**
   * Something arrived from an agent's own website. Bookings and messages are
   * emailed as well, since a website lead goes cold within hours; newsletter
   * sign-ups only land in-app.
   */
  async agentSiteLead(userId: string, title: string, body: string, leadId: string, email = true) {
    await this.toUser(userId, 'GENERAL', title, body, {
      email,
      cta: { label: 'Open leads', path: '/agent/leads' },
      resourceId: leadId,
      resourceType: 'AgentSiteLead',
    });
  }

  /** A note to a website visitor (no account), e.g. "your viewing is requested". */
  async siteVisitorNotice(to: string, subject: string, body: string) {
    try {
      await this.mail.sendNotice(to, subject, subject, body);
    } catch (err) {
      this.logger.error(`Visitor notice failed: ${(err as Error).message}`);
    }
  }

  /** A unit is now formally yours on the platform. */
  async ownershipRecorded(userId: string, unitName: string, propertyName: string) {
    await this.toUser(
      userId,
      'GENERAL',
      `${unitName} at ${propertyName} is now yours`,
      'Your ownership has been recorded. You can list the unit for rent — manage it yourself, '
      + 'leave it with the developer, or engage an agent to find your tenant.',
      { cta: { label: 'My units', path: '/account/units' } },
    );
  }

  /** An owner delegated their unit's rental to the developer. */
  async ownerListingDelegated(userId: string, listingName: string) {
    await this.toUser(
      userId,
      'GENERAL',
      `A unit owner left ${listingName} with you to manage`,
      'An investor in your development listed their unit for rent and chose you as the manager. '
      + 'It appears under your rentals.',
      { cta: { label: 'Open rentals', path: '/dashboard/rentals' } },
    );
  }

  /** An owner invited an agent to let their unit. */
  async lettingInvited(userId: string, listingName: string, engagementId: string) {
    await this.toUser(
      userId,
      'GENERAL',
      `Letting invitation — ${listingName}`,
      'A unit owner wants you to find them a tenant. Accept and the listing is yours to manage.',
      {
        cta: { label: 'View invitations', path: '/agent/lettings' },
        resourceId: engagementId,
        resourceType: 'LettingEngagement',
      },
    );
  }

  async lettingAnswered(userId: string, agentName: string, listingName: string, accepted: boolean) {
    await this.toUser(
      userId,
      'GENERAL',
      accepted ? `${agentName} is letting ${listingName}` : `${agentName} declined ${listingName}`,
      accepted
        ? `${agentName} accepted your invitation and now manages the listing — inquiries route to them.`
        : `${agentName} declined the invitation. You can invite another agent from the directory.`,
      { cta: { label: 'My units', path: '/account/units' } },
    );
  }

  async partnershipRequested(userId: string, fromName: string, partnershipId: string) {
    await this.toUser(
      userId,
      'GENERAL',
      `${fromName} wants to partner with you`,
      `${fromName} has sent you a partnership request on e-resi. Review the terms and accept or decline.`,
      {
        cta: { label: 'View request', path: '/dashboard/partners' },
        resourceId: partnershipId,
        resourceType: 'AgentPartnership',
      },
    );
  }

  async partnershipAnswered(
    userId: string,
    responderName: string,
    accepted: boolean,
    partnershipId: string,
  ) {
    await this.toUser(
      userId,
      'GENERAL',
      accepted
        ? `${responderName} accepted your partnership request`
        : `${responderName} declined your partnership request`,
      accepted
        ? `You can now assign properties and work together on e-resi.`
        : `${responderName} is not taking on this partnership at the moment.`,
      {
        cta: { label: 'View partners', path: '/dashboard/partners' },
        resourceId: partnershipId,
        resourceType: 'AgentPartnership',
      },
    );
  }

  /** A developer handed a property over — the agent needs to know the terms. */
  async propertyAssigned(
    userId: string,
    propertyName: string,
    developerName: string,
    commissionPercent: number | null,
  ) {
    await this.toUser(
      userId,
      'GENERAL',
      `${propertyName} assigned to you`,
      `${developerName} has assigned ${propertyName} to you`
      + (commissionPercent !== null ? ` at ${commissionPercent}% commission.` : '.'),
      { cta: { label: 'View assignments', path: '/agent/properties' } },
    );
  }

  /** A listing the e-resi team ran is now in this developer's account. */
  async listingHandedOver(userId: string, name: string, path: string, billingNote: string) {
    await this.toUser(
      userId, 'GENERAL', `${name} is now yours to manage`,
      `${name} has been moved into your e-resi account with its enquiries, viewing requests and visitor numbers. `
      + `You can edit it, reply to people and follow its performance from your dashboard.${billingNote}`,
      { cta: { label: 'Open the listing', path } },
    );
  }

  /** An owner used their claim link. */
  async managedListingClaimed(name: string, companyName: string, id: string) {
    await this.toAdmins(
      `${name} was claimed`,
      `${companyName} took over ${name} from their link. It is now in their account, with its fees.`,
      { label: 'Open the listing', path: `/admin/listings/${id}` },
      { id, type: 'ManagedListing' },
    );
  }

  async propertySubmitted(propertyName: string, companyName: string, propertyId: string) {
    await this.toAdmins(
      'New listing awaiting review',
      `${companyName} submitted ${propertyName} for review.`,
      { label: 'Review listing', path: '/admin/properties?status=DRAFT' },
      { id: propertyId, type: 'Property' },
    );
  }

  /** A developer attached their own domain; it needs adding in Cloudflare before it resolves. */
  async customDomainRequested(propertyName: string, companyName: string, domain: string, propertyId: string) {
    await this.toAdmins(
      'Custom domain to connect',
      `${companyName} wants ${propertyName} on ${domain}. Add it in Cloudflare and send them the nameservers.`,
      { label: 'Open properties', path: '/admin/properties' },
      { id: propertyId, type: 'Property' },
    );
  }

  /** Cloudflare refused a developer's domain; it needs a person to look. */
  async customDomainFailed(propertyName: string, companyName: string, domain: string, propertyId: string, reason: string) {
    await this.toAdmins(
      'Custom domain could not connect',
      `${companyName}'s ${domain} for ${propertyName} failed to connect automatically: ${reason}`,
      { label: 'Open properties', path: '/admin/properties' },
      { id: propertyId, type: 'Property' },
    );
  }

  /** The developer's own domain now reaches their development. */
  async customDomainLive(userId: string, propertyName: string, domain: string, propertyId: string, slug: string) {
    await this.toUser(
      userId,
      'SYSTEM_ANNOUNCEMENT',
      `${domain} is live`,
      `${propertyName} now opens at https://${domain}. Share it with buyers and agents.`,
      { cta: { label: 'Open domain settings', path: `/dashboard/properties/${slug}/domain` }, resourceId: propertyId, resourceType: 'Property' },
    );
  }

  /** A monthly custom domain went unpaid past its grace period. */
  async customDomainSuspended(userId: string, propertyName: string, domain: string, propertyId: string) {
    await this.toUser(
      userId,
      'SYSTEM_ANNOUNCEMENT',
      `${domain} is paused`,
      `${domain} stopped opening ${propertyName} because its monthly fee is unpaid. Pay the open invoice and it comes back straight away.`,
      { cta: { label: 'Pay invoice', path: '/dashboard/billing' }, resourceId: propertyId, resourceType: 'Property' },
    );
  }

  async productionOrdered(
    propertyName: string,
    companyName: string,
    services: { label: string; amount: number; currency: string }[],
  ) {
    if (!services.length) return;
    const total = services.reduce((n, s) => n + s.amount, 0);
    const currency = services[0].currency;
    await this.toAdmins(
      `Production ordered — ${propertyName}`,
      `${companyName} ordered ${services.map((s) => s.label).join(', ')} `
      + `for ${propertyName} (${currency} ${total.toLocaleString()}). Needs scheduling.`,
      { label: 'Open production queue', path: '/admin/production' },
    );
  }

  async paymentFailed(companyName: string, amount: number, currency: string, reason: string) {
    await this.toAdmins(
      'A payment failed',
      `${companyName}: ${currency} ${amount.toLocaleString()} could not be collected — ${reason}.`,
      { label: 'Open billing', path: '/admin/billing' },
    );
  }

  // ─── Support ─────────────────────────────────────────────────────────────

  /** Someone opened a support conversation. Emailed: it waits on a person. */
  async supportThreadOpened(fromName: string, subject: string, threadId: string) {
    await this.toAdmins(
      `New support message from ${fromName}`,
      `"${subject}" — open the support inbox to reply.`,
      { label: 'Open support inbox', path: `/admin/support?thread=${threadId}` },
      { id: threadId, type: 'SupportThread' },
    );
  }

  /** A follow-up on an existing support conversation. In-app only. */
  async supportUserReplied(fromName: string, subject: string, threadId: string) {
    await this.toAdmins(
      `${fromName} replied in support`,
      `New message on "${subject}".`,
      { label: 'Open conversation', path: `/admin/support?thread=${threadId}` },
      { id: threadId, type: 'SupportThread' },
      false,
    );
  }

  /** The e-resi team answered a signed-in user's support conversation. */
  async supportAdminReplied(userId: string, role: string | null, subject: string, excerpt: string, threadId: string) {
    const portal = role === 'DEVELOPER' ? '/dashboard' : role === 'AGENT' ? '/agent' : role === 'ADMIN' ? '/admin' : '/account';
    await this.toUser(
      userId,
      'GENERAL',
      `e-resi support replied: ${subject}`,
      excerpt,
      {
        cta: { label: 'View conversation', path: `${portal}/support?thread=${threadId}` },
        resourceId: threadId,
        resourceType: 'SupportThread',
      },
    );
  }

  async newInquiry(propertyName: string, fromName: string, inquiryId: string) {
    await this.toAdmins(
      `New inquiry on ${propertyName}`,
      `${fromName} sent an inquiry about ${propertyName}.`,
      { label: 'Open inquiries', path: '/admin/rentals' },
      { id: inquiryId, type: 'Inquiry' },
      false,
    );
  }

  async newReservation(propertyName: string, unitLabel: string, byName: string, reservationId: string) {
    await this.toAdmins(
      `Unit reserved — ${propertyName}`,
      `${byName} reserved ${unitLabel} at ${propertyName}.`,
      { label: 'Open reservations', path: '/admin/rentals' },
      { id: reservationId, type: 'Reservation' },
      false,
    );
  }

  /**
   * A viewing has been confirmed. Carries the meeting link for a virtual
   * tour, which is the only way the investor learns where to join.
   */
  async bookingConfirmed(
    userId: string,
    propertyName: string,
    when: string,
    meetingUrl: string | null,
    bookingId: string,
  ) {
    const body = meetingUrl
      ? `Your virtual viewing of ${propertyName} is confirmed for ${when}. Join here: ${meetingUrl}`
      : `Your viewing of ${propertyName} is confirmed for ${when}.`;
    // Emailed as well as in-app: a confirmed viewing is a commitment with a
    // time attached, and the meeting link is useless if it is only ever
    // visible inside an app the investor may not open again before it.
    await this.toUser(
      userId,
      'BOOKING_CONFIRMED',
      'Viewing confirmed',
      body,
      {
        email: true,
        cta: { label: 'View booking', path: '/account/viewings' },
        resourceId: bookingId,
        resourceType: 'Booking',
      },
    );
  }

  /**
   * A new automatic lead for a developer: an inquiry, a viewing request, or a
   * signed-in buyer opening one of their developments. Opens the Leads page.
   * Never throws — a lead is saved whether or not the notification lands.
   */
  async newLeadForDeveloper(
    developerUserId: string,
    lead: {
      type: 'INQUIRY_RECEIVED' | 'GENERAL';
      title: string;
      body: string;
      resourceId: string;
      resourceType: 'Inquiry' | 'Booking' | 'Lead';
    },
    /** Agents who own the listing read their leads in the agent portal. */
    link = '/dashboard/leads',
  ) {
    try {
      await this.notifications.createNotification(
        developerUserId, lead.type, lead.title, lead.body, lead.resourceId, lead.resourceType, link,
      );
    } catch {
      // Ignored — see above.
    }
  }

  async newBooking(propertyName: string, byName: string, bookingId: string) {
    await this.toAdmins(
      `Viewing booked — ${propertyName}`,
      `${byName} booked a viewing at ${propertyName}.`,
      { label: 'Open bookings', path: '/admin/rentals' },
      { id: bookingId, type: 'Booking' },
      false,
    );
  }

  async newDeveloperSignup(companyName: string, email: string) {
    await this.toAdmins(
      'New developer account',
      `${companyName} (${email}) created a developer account.`,
      { label: 'Open developers', path: '/admin/developers' },
    );
  }

  /**
   * The purchase pipeline moved. The reservation is the single source of
   * truth for a sale, so every advance the developer records is worth the
   * buyer knowing about the moment it happens.
   */
  async reservationAdvanced(
    userId: string,
    unitName: string,
    propertyName: string,
    stageLabel: string,
    reservationId: string,
  ) {
    await this.toUser(
      userId,
      'RESERVATION_UPDATED',
      `Purchase update — ${unitName}, ${propertyName}`,
      `Your purchase moved forward: ${stageLabel}.`,
      {
        cta: { label: 'Track your purchase', path: '/account/reservations' },
        resourceId: reservationId,
        resourceType: 'Reservation',
      },
    );
  }

  /** Keys handed over — the buyer formally owns the unit. */
  async ownershipGranted(userId: string, unitName: string, propertyName: string, unitId: string) {
    await this.toUser(
      userId,
      'UNIT_OWNERSHIP_GRANTED',
      `You now own ${unitName}`,
      `Title transfer for ${unitName} at ${propertyName} is complete — the unit is yours. You can list it for rent or hand it to an agent from My Units.`,
      {
        cta: { label: 'Open My Units', path: '/account/units' },
        resourceId: unitId,
        resourceType: 'Unit',
      },
    );
  }

  /** The developer shared a purchase document with the buyer. */
  async documentShared(
    userId: string,
    docName: string,
    unitName: string,
    requiresSignature: boolean,
    documentId: string,
  ) {
    await this.toUser(
      userId,
      'DOCUMENT_SHARED',
      requiresSignature ? `Signature needed — ${docName}` : `New document — ${docName}`,
      requiresSignature
        ? `${docName} for your purchase of ${unitName} is ready. Download it, sign it, and upload the signed copy.`
        : `${docName} for your purchase of ${unitName} is available to download.`,
      {
        cta: { label: 'Open documents', path: '/account/reservations' },
        resourceId: documentId,
        resourceType: 'Document',
      },
    );
  }

  /** The buyer returned a signed copy — the developer's turn again. */
  async documentSigned(userId: string, docName: string, unitName: string, documentId: string) {
    await this.toUser(
      userId,
      'DOCUMENT_SHARED',
      `Signed copy received — ${docName}`,
      `The buyer of ${unitName} uploaded a signed copy of ${docName}.`,
      {
        cta: { label: 'Open reservations', path: '/dashboard/reservations' },
        resourceId: documentId,
        resourceType: 'Document',
      },
    );
  }
}
