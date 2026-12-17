import { Injectable, InternalServerErrorException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import { resolveAppUrl } from '../common/app-url.js';
import {
  renderDocument, renderDocumentText, renderListingUpdate, renderListingUpdateText, renderNotice,
  type DocumentParams, type ListingUpdateParams,
} from './templates/document.js';
import { renderEmail, type Icon } from './templates/layout.js';

export interface MailAttachment {
  filename: string;
  content: Buffer;
}

interface SendArgs {
  to: string;
  subject: string;
  html: string;
  text?: string;
  attachments?: MailAttachment[];
  headers?: Record<string, string>;
}

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly transporter: nodemailer.Transporter;
  private readonly from: string;
  private readonly frontendUrl: string;
  private readonly resendKey: string;

  constructor(private config: ConfigService) {
    this.resendKey = config.get<string>('RESEND_API_KEY', '');

    this.transporter = nodemailer.createTransport({
      host: config.get<string>('SMTP_HOST'),
      port: config.get<number>('SMTP_PORT', 587),
      secure: config.get<string>('SMTP_SECURE') === 'true',
      auth: {
        user: config.get<string>('SMTP_USER'),
        pass: config.get<string>('SMTP_PASS'),
      },
      // Without these, nodemailer waits roughly two minutes per stage. On a
      // host that blocks outbound SMTP the connection never completes, so any
      // request awaiting a send outlives the gateway timeout and the caller
      // sees a 504 for work that actually succeeded.
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
    });

    this.from = config.get<string>('SMTP_FROM', 'e-resi <noreply@e-resi.com>');
    this.frontendUrl = resolveAppUrl(config);

    if (this.resendKey) {
      this.logger.log('Mail transport: Resend HTTP API');
    } else {
      this.logger.warn('Mail transport: SMTP — blocked on hosts that filter outbound mail ports');
    }
  }

  /**
   * Send an email.
   *
   * Prefers Resend's HTTP API. DigitalOcean blocks outbound ports 25, 465 and
   * 587 and will not lift it, so SMTP cannot work in production at all —
   * HTTP sidesteps the restriction rather than working around it. SMTP is kept
   * as the fallback so local development and any non-blocked host still work
   * unchanged.
   */
  private async dispatch({ to, subject, html, text, attachments, headers }: SendArgs): Promise<void> {
    if (this.resendKey) {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: this.from,
          to: [to],
          subject,
          html,
          ...(text && { text }),
          ...(headers && { headers }),
          ...(attachments?.length && {
            attachments: attachments.map((a) => ({
              filename: a.filename,
              content: a.content.toString('base64'),
            })),
          }),
        }),
        // Bounded so a slow provider can never stall a request the way
        // blocked SMTP did.
        signal: AbortSignal.timeout(15_000),
      });

      if (!res.ok) {
        const body = await res.text().catch(() => '');
        throw new Error(`Resend rejected the message (${res.status}): ${body.slice(0, 200)}`);
      }
      return;
    }

    await this.transporter.sendMail({
      from: this.from, to, subject, html,
      ...(text && { text }),
      ...(headers && { headers }),
      ...(attachments?.length && { attachments }),
    });
  }

  /**
   * Probe the configured transport. Sending falls back to logging on failure,
   * so a broken config is otherwise invisible until someone reports a missing
   * email.
   */
  async verifyConnection(): Promise<boolean> {
    if (this.resendKey) {
      try {
        const res = await fetch('https://api.resend.com/domains', {
          headers: { Authorization: `Bearer ${this.resendKey}` },
          signal: AbortSignal.timeout(10_000),
        });
        if (!res.ok) throw new Error(`Resend returned ${res.status}`);
        return true;
      } catch (err) {
        this.logger.warn(`Resend verification failed: ${(err as Error).message}`);
        return false;
      }
    }
    try {
      await this.transporter.verify();
      return true;
    } catch (err) {
      this.logger.warn(`SMTP verification failed: ${(err as Error).message}`);
      return false;
    }
  }

  async sendVerificationEmail(to: string, token: string): Promise<void> {
    const link = `${this.frontendUrl}/verify-email?token=${token}`;
    try {
      await this.dispatch({
        to,
        subject: 'Verify your e-resi email address',
        html: renderEmail({
          title: 'Verify your e-resi email address', preheader: 'One tap and your account is ready.',
          heading: 'Confirm your email', sub: 'Welcome to e-resi. One tap and your account is ready.',
          badge: { icon: 'mail' }, blocks: [{ type: 'text', text: 'The link works for 24 hours.' }],
          cta: { label: 'Verify my email', url: link },
          secondary: { label: 'Or open this link', url: link },
          footer: { why: 'You’re getting this because this email was used to sign up on e-resi. If that wasn’t you, ignore it.' },
        }),
      });
    } catch (err) {
      this.logger.error(`Failed to send verification email to ${to}`, err);
      if (process.env.NODE_ENV !== 'production') {
        this.logger.warn(`[DEV] Verify token for ${to}: ${token}`);
        return;
      }
      throw new InternalServerErrorException('Failed to send verification email');
    }
  }

  async sendVerificationCode(to: string, code: string): Promise<void> {
    try {
      await this.dispatch({
        to,
        subject: `${code} is your e-resi verification code`,
        html: renderEmail({
          title: `${code} is your e-resi verification code`, preheader: 'Your code expires in 15 minutes.',
          heading: 'Your verification code', sub: 'Enter this code to verify your e-resi account.',
          badge: { icon: 'lock' }, blocks: [{ type: 'code', value: code, note: 'It expires in 15 minutes.' }],
          footer: { why: 'If you didn’t ask for this code, you can safely ignore this email.' },
        }),
      });
    } catch (err) {
      this.logger.error(`Failed to send verification code to ${to}`, err);
      if (process.env.NODE_ENV !== 'production') {
        this.logger.warn(`[DEV] Verification code for ${to}: ${code}`);
        return;
      }
      throw new InternalServerErrorException('Failed to send verification code');
    }
  }

  async sendPasswordResetEmail(to: string, token: string): Promise<void> {
    const link = `${this.frontendUrl}/reset-password?token=${token}`;
    try {
      await this.dispatch({
        to,
        subject: 'Reset your e-resi password',
        html: renderEmail({
          title: 'Reset your e-resi password', preheader: 'This link expires in 1 hour.',
          heading: 'Reset your password', sub: 'Tap the button to choose a new password. The link expires in 1 hour.',
          badge: { icon: 'key' }, cta: { label: 'Choose a new password', url: link },
          secondary: { label: 'Or open this link', url: link },
          blocks: [{ type: 'callout', tone: 'info', text: 'e-resi will never ask for your password by email, phone or WhatsApp.' }],
          footer: { why: 'If you didn’t ask to reset your password, you can ignore this email; your password won’t change.' },
        }),
      });
    } catch (err) {
      this.logger.error(`Failed to send password reset email to ${to}`, err);
      if (process.env.NODE_ENV !== 'production') {
        this.logger.warn(`[DEV] Reset token for ${to}: ${token}`);
        return;
      }
      throw new InternalServerErrorException('Failed to send password reset email');
    }
  }

  /**
   * Send a billing document (invoice, reminder or receipt).
   *
   * Never throws. A failed email must not roll back the invoice it describes —
   * the record is the source of truth and the customer can always see it in
   * the dashboard. Returns whether the send actually succeeded so callers can
   * record it.
   */
  async sendDocument(
    to: string,
    subject: string,
    doc: DocumentParams,
    attachments?: MailAttachment[],
  ): Promise<boolean> {
    try {
      await this.dispatch({
        to,
        subject,
        html: renderDocument(doc),
        text: renderDocumentText(doc),
        attachments,
      });
      return true;
    } catch (err) {
      this.logger.error(`Failed to send "${subject}" to ${to}: ${(err as Error).message}`);
      return false;
    }
  }

  /** Plain transactional note — card linked, charge reversed, and similar. */
  async sendNotice(
    to: string,
    subject: string,
    heading: string,
    body: string,
    cta?: { label: string; url: string },
    look?: { icon?: Icon; count?: number | null },
  ): Promise<boolean> {
    try {
      await this.dispatch({
        to,
        subject,
        html: renderNotice({ heading, body, cta, ...look }),
        text: `${heading}\n\n${body}${cta ? `\n\n${cta.label}: ${cta.url}` : ''}`,
      });
      return true;
    } catch (err) {
      this.logger.error(`Failed to send "${subject}" to ${to}: ${(err as Error).message}`);
      return false;
    }
  }

  /** A finished email from the admin email tool. Throws, so the caller can record why. */
  async sendPrepared(args: { to: string; subject: string; html: string; text: string; headers?: Record<string, string> }): Promise<void> {
    await this.dispatch(args);
  }

  /** Update to the owner of a listing the team runs for them. Never throws. */
  async sendListingUpdate(to: string, subject: string, p: ListingUpdateParams): Promise<boolean> {
    try {
      await this.dispatch({
        to,
        subject,
        html: renderListingUpdate(p),
        text: renderListingUpdateText(p),
        headers: { 'List-Unsubscribe': `<${p.unsubscribeUrl}>` },
      });
      return true;
    } catch (err) {
      this.logger.error(`Failed to send "${subject}" to ${to}: ${(err as Error).message}`);
      return false;
    }
  }
}
