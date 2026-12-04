import { UserRole, type User } from '@prisma/client';
import type { PrismaService } from '../prisma/prisma.service.js';

const CUSTOMERS: UserRole[] = [UserRole.BUYER, UserRole.TENANT, UserRole.INVESTOR];

/**
 * The account a viewing or enquiry belongs to. Only customers have pages that
 * list them; a developer trying out their own form is treated as a visitor.
 */
export function customerId(user: Pick<User, 'id' | 'role'> | null | undefined): string | undefined {
  return user && CUSTOMERS.includes(user.role) ? user.id : undefined;
}

/**
 * Viewings and enquiries sent without signing in, under this person's email,
 * become theirs. Only for a confirmed email, or anyone could read a stranger's
 * by signing up with their address.
 */
export async function claimByEmail(prisma: PrismaService, user: Pick<User, 'id' | 'role' | 'email' | 'emailVerified'>, what: 'booking' | 'inquiry') {
  if (!user.emailVerified || !customerId(user)) return;
  const args = { where: { userId: null, email: { equals: user.email, mode: 'insensitive' as const } }, data: { userId: user.id } };
  await (what === 'booking' ? prisma.booking.updateMany(args) : prisma.inquiry.updateMany(args));
}
