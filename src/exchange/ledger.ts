/**
 * The Exchange's money, as an append-only double-entry ledger. Every movement
 * is one transaction whose entries add up to zero; balances are always sums of
 * entries, never stored numbers. Corrections are new reversing transactions,
 * never edits.
 *
 * Accounts (credit-normal, so a balance is the negated sum):
 *   campaign:<id>:budget        a lead campaign's paid budget, held for it
 *   partner:<id>:pending        earned, inside its review window or unpaid by the developer
 *   partner:<id>:available      approved and ready to withdraw
 *   partner:<id>:hold           asked for in a payout not yet sent
 *   platform:fees               e-resi's share
 * Debit-normal:
 *   cash                        money in the provider account
 *   developer:<id>:receivable   commission a developer owes
 */
import type { PrismaService } from '../prisma/prisma.service.js';

export interface Entry { account: string; amount: number; campaignId?: string | null; partnerId?: string | null }
type Tx = Pick<PrismaService, 'ledgerTxn' | 'ledgerEntry'>;

const round = (n: number) => Math.round(n * 100) / 100;

/**
 * Records one movement. With an idempotency key, the same event never posts
 * twice: a repeat returns the first transaction.
 */
export async function post(tx: Tx, t: { kind: string; ref?: string; key?: string; memo?: string; currency?: string; entries: Entry[] }) {
  const entries = t.entries.filter((e) => round(e.amount) !== 0).map((e) => ({ ...e, amount: round(e.amount) }));
  const sum = round(entries.reduce((n, e) => n + e.amount, 0));
  if (sum !== 0) throw new Error(`Ledger ${t.kind} does not balance (${sum})`);
  if (t.key) {
    const seen = await tx.ledgerTxn.findUnique({ where: { idempotencyKey: t.key } });
    if (seen) return seen;
  }
  return tx.ledgerTxn.create({
    data: {
      kind: t.kind, ref: t.ref ?? null, idempotencyKey: t.key ?? null, memo: t.memo ?? null,
      entries: { create: entries.map((e) => ({ account: e.account, amount: e.amount, currency: t.currency ?? 'KES', campaignId: e.campaignId ?? null, partnerId: e.partnerId ?? null })) },
    },
  });
}

/** A credit-normal account's balance (what is held or owed to someone). */
export async function balance(tx: Tx, account: string) {
  const r = await tx.ledgerEntry.aggregate({ where: { account }, _sum: { amount: true } });
  return round(-(r._sum.amount ?? 0));
}

/** Balances of many accounts at once. */
export async function balances(tx: Tx, accounts: string[]) {
  const rows = await tx.ledgerEntry.groupBy({ by: ['account'], where: { account: { in: accounts } }, _sum: { amount: true } });
  const out: Record<string, number> = Object.fromEntries(accounts.map((a) => [a, 0]));
  for (const r of rows) out[r.account] = round(-(r._sum.amount ?? 0));
  return out;
}

export const acct = {
  budget: (campaignId: string) => `campaign:${campaignId}:budget`,
  pending: (partnerId: string) => `partner:${partnerId}:pending`,
  available: (partnerId: string) => `partner:${partnerId}:available`,
  hold: (partnerId: string) => `partner:${partnerId}:hold`,
  receivable: (developerId: string) => `developer:${developerId}:receivable`,
  fees: 'platform:fees',
  cash: 'cash',
};
