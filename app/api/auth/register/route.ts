import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { apiSuccess, ApiError, assertSameOrigin, getClientIp, handleApiError, readJson } from '@/lib/api';
import { createSession, hashPassword } from '@/lib/auth';
import { notifyUser } from '@/lib/notifications';
import { publishEvent } from '@/lib/queue/events';
import { rateLimit, rateLimitMessage } from '@/lib/rate-limit';
import { registerSchema } from '@/lib/validation';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const ip = getClientIp(request);
    const limit = rateLimit(`register:${ip ?? 'unknown'}`, 10, 60 * 60 * 1000);
    if (!limit.ok) throw new ApiError(429, rateLimitMessage(limit.retryAfterSeconds));

    const input = registerSchema.parse(await readJson(request));

    const existing = await prisma.user.findFirst({
      where: {
        OR: [{ mobile: input.mobile }, ...(input.email ? [{ email: input.email }] : [])],
      },
      select: { mobile: true, email: true },
    });
    if (existing) {
      const sameMobile = existing.mobile === input.mobile;
      throw new ApiError(
        409,
        sameMobile
          ? 'An account with this mobile number already exists. Please sign in instead.'
          : 'An account with this email already exists. Please sign in instead.',
      );
    }

    const passwordHash = await hashPassword(input.password);
    const user = await prisma.user.create({
      data: {
        name: input.name,
        mobile: input.mobile,
        email: input.email ?? null,
        passwordHash,
        role: 'CUSTOMER',
        status: 'ACTIVE',
        customerProfile: { create: {} },
      },
      select: { id: true, name: true, email: true, mobile: true, role: true },
    });

    await createSession(user.id, {
      ipAddress: ip,
      userAgent: request.headers.get('user-agent'),
    });
    await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });

    const firstName = user.name.split(' ')[0];
    await notifyUser({
      userId: user.id,
      type: 'REGISTRATION',
      title: 'Welcome to Fruit Bowl',
      body: `Hi ${firstName}, your account is ready. Choose a plan, pin your delivery location and enjoy fresh bowls of fruits, sprouts, dates and dry fruits Monday to Saturday.`,
      sms: true,
      email: true,
      dedupeKey: `registration:${user.id}`,
    });

    await publishEvent('customer.registered', {
      audiences: ['admin'],
      data: { userId: user.id, name: user.name, mobile: user.mobile, summary: `${user.name} created an account` },
    });

    return NextResponse.json({ ok: true, user, redirect: '/customer' }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
