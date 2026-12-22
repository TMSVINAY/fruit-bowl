import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { Role, UserStatus, type User } from '@prisma/client';
import { prisma } from '@/lib/db';
import { ApiError } from '@/lib/api';

export const SESSION_COOKIE = 'fb_session';
const SESSION_TTL_DAYS = 7;
const BCRYPT_ROUNDS = 12;

export type SessionUser = Pick<User, 'id' | 'name' | 'email' | 'mobile' | 'role' | 'status'>;

export function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

export function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function generateOpaqueToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('hex');
}

export async function createSession(userId: string, meta?: { ipAddress?: string | null; userAgent?: string | null }) {
  const token = generateOpaqueToken(32);
  const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);
  await prisma.session.create({
    data: {
      tokenHash: hashToken(token),
      userId,
      expiresAt,
      ipAddress: meta?.ipAddress ?? null,
      userAgent: meta?.userAgent?.slice(0, 300) ?? null,
    },
  });

  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    expires: expiresAt,
  });
  return { token, expiresAt };
}

export async function destroyCurrentSession() {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) {
    await prisma.session.deleteMany({ where: { tokenHash: hashToken(token) } });
  }
  store.delete(SESSION_COOKIE);
}

export async function revokeUserSessions(userId: string) {
  await prisma.session.deleteMany({ where: { userId } });
}

/** Resolves the signed-in user from the HttpOnly session cookie. Cached per request. */
export const getSession = cache(async (): Promise<SessionUser | null> => {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;

  const session = await prisma.session.findUnique({
    where: { tokenHash: hashToken(token) },
    include: {
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          mobile: true,
          role: true,
          status: true,
          deliveryProfile: { select: { isActive: true } },
        },
      },
    },
  });

  if (!session) return null;
  if (session.expiresAt.getTime() <= Date.now()) {
    await prisma.session.delete({ where: { id: session.id } }).catch(() => undefined);
    return null;
  }
  if (session.user.status !== UserStatus.ACTIVE) return null;
  if (session.user.role === Role.DELIVERY_BOY && session.user.deliveryProfile && !session.user.deliveryProfile.isActive) {
    return null;
  }

  const { deliveryProfile: _profile, ...user } = session.user;
  return user;
});

export function dashboardForRole(role: Role): string {
  if (role === Role.ADMIN) return '/admin';
  if (role === Role.DELIVERY_BOY) return '/delivery';
  return '/customer';
}

export function loginPathForRole(role: Role): string {
  if (role === Role.ADMIN) return '/admin/login';
  if (role === Role.DELIVERY_BOY) return '/delivery/login';
  return '/login';
}

/** Server-component guard. Always sends users to a dashboard they are allowed to access. */
export async function requireRole(role: Role): Promise<SessionUser> {
  const user = await getSession();
  if (!user) redirect(loginPathForRole(role));
  if (user.role !== role) redirect(dashboardForRole(user.role));
  return user;
}

/** API guard. Throws 401/403 instead of redirecting. */
export async function requireApiUser(roles: Role[]): Promise<SessionUser> {
  const user = await getSession();
  if (!user) throw new ApiError(401, 'Please sign in to continue.');
  if (!roles.includes(user.role)) throw new ApiError(403, 'You do not have access to this resource.');
  return user;
}
