import crypto from 'node:crypto';
import { prisma } from '@/lib/db';
import { hashOtp } from '@/lib/otp';
import { ApiError, apiSuccess, assertSameOrigin, getClientIp, handleApiError, readJson } from '@/lib/api';
import { sendOtp } from '@/lib/notifications';
import { rateLimit, rateLimitMessage } from '@/lib/rate-limit';
import { otpRequestSchema } from '@/lib/validation';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const ip = getClientIp(request);
    const input = otpRequestSchema.parse(await readJson(request));

    const ipLimit = rateLimit(`otp-ip:${ip ?? 'unknown'}`, 10, 15 * 60 * 1000);
    if (!ipLimit.ok) throw new ApiError(429, rateLimitMessage(ipLimit.retryAfterSeconds));
    const mobileLimit = rateLimit(`otp-mobile:${input.mobile}`, 3, 10 * 60 * 1000);
    if (!mobileLimit.ok) throw new ApiError(429, rateLimitMessage(mobileLimit.retryAfterSeconds));

    const genericMessage = 'If this mobile number is registered as a customer, a 6-digit login code is on its way. It is valid for 10 minutes.';
    const user = await prisma.user.findUnique({ where: { mobile: input.mobile } });
    if (!user || user.role !== 'CUSTOMER' || user.status !== 'ACTIVE') {
      return apiSuccess({ message: genericMessage, delivered: false });
    }

    const code = String(crypto.randomInt(100000, 1000000));
    await prisma.otpCode.deleteMany({ where: { userId: user.id, purpose: 'LOGIN', consumedAt: null } });
    await prisma.otpCode.create({
      data: {
        userId: user.id,
        purpose: 'LOGIN',
        codeHash: hashOtp(user.id, code),
        expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      },
    });

    const result = await sendOtp(user.mobile, user.name.split(' ')[0], code);

    if (result.devCode) {
      // Non-production fallback only. sendOtp never returns devCode in production.
      return apiSuccess({
        message: result.message ?? genericMessage,
        delivered: false,
        devCode: result.devCode,
        devNotice: 'Development only: SMS provider is not configured, so the code is shown here.',
      });
    }
    if (!result.delivered) {
      throw new ApiError(502, result.message ?? 'Could not send the login code. Please try again or sign in with your password.');
    }
    return apiSuccess({ message: genericMessage, delivered: true });
  } catch (error) {
    return handleApiError(error);
  }
}

