import crypto from 'node:crypto';
import { prisma } from '@/lib/db';
import { ApiError, apiSuccess, assertSameOrigin, getClientIp, handleApiError, readJson } from '@/lib/api';
import { createSession } from '@/lib/auth';
import { rateLimit, rateLimitMessage } from '@/lib/rate-limit';
import { otpVerifySchema } from '@/lib/validation';
import { hashOtp } from '@/lib/otp';

export const runtime = 'nodejs';

const MAX_ATTEMPTS = 5;

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const ip = getClientIp(request);
    const input = otpVerifySchema.parse(await readJson(request));

    const limit = rateLimit(`otp-verify:${ip ?? 'unknown'}:${input.mobile}`, 12, 15 * 60 * 1000);
    if (!limit.ok) throw new ApiError(429, rateLimitMessage(limit.retryAfterSeconds));

    const user = await prisma.user.findUnique({ where: { mobile: input.mobile } });
    if (!user || user.role !== 'CUSTOMER' || user.status !== 'ACTIVE') {
      throw new ApiError(401, 'Invalid or expired code. Request a new code and try again.');
    }

    const record = await prisma.otpCode.findFirst({
      where: { userId: user.id, purpose: 'LOGIN', consumedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
    });
    if (!record) throw new ApiError(401, 'This code has expired. Request a new code and try again.');
    if (record.attempts >= MAX_ATTEMPTS) {
      await prisma.otpCode.update({ where: { id: record.id }, data: { consumedAt: new Date() } });
      throw new ApiError(429, 'Too many incorrect attempts for this code. Request a new code.');
    }

    const expected = Buffer.from(hashOtp(user.id, input.code), 'utf8');
    const actual = Buffer.from(record.codeHash, 'utf8');
    const matches = expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
    if (!matches) {
      await prisma.otpCode.update({ where: { id: record.id }, data: { attempts: { increment: 1 } } });
      throw new ApiError(401, 'Incorrect code. Check the 6-digit code and try again.');
    }

    await prisma.otpCode.update({ where: { id: record.id }, data: { consumedAt: new Date() } });
    await createSession(user.id, { ipAddress: ip, userAgent: request.headers.get('user-agent') });
    await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });

    return apiSuccess({
      user: { id: user.id, name: user.name, email: user.email, mobile: user.mobile, role: user.role },
      redirect: '/customer',
    });
  } catch (error) {
    return handleApiError(error);
  }
}
