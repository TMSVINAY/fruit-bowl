import { prisma } from '@/lib/db';
import { ApiError, apiSuccess, assertSameOrigin, getClientIp, handleApiError, readJson } from '@/lib/api';
import { createSession, dashboardForRole, verifyPassword } from '@/lib/auth';
import { rateLimit, rateLimitMessage, resetRateLimit } from '@/lib/rate-limit';
import { loginSchema, normalizeMobile } from '@/lib/validation';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const ip = getClientIp(request);
    const input = loginSchema.parse(await readJson(request));

    // Only failed passwords use up the allowance. Successful sign-ins are not counted.
    const limitKey = `login:v2:${ip ?? 'unknown'}:${input.identifier.toLowerCase()}`;

    const isEmail = input.identifier.includes('@');
    let mobileIdentifier = '';
    if (!isEmail) {
      try {
        mobileIdentifier = normalizeMobile(input.identifier);
      } catch {
        mobileIdentifier = input.identifier;
      }
    }

    const user = isEmail
      ? await prisma.user.findUnique({
          where: { email: input.identifier.toLowerCase() },
          include: { deliveryProfile: { select: { isActive: true } } },
        })
      : await prisma.user.findUnique({
          where: { mobile: mobileIdentifier },
          include: { deliveryProfile: { select: { isActive: true } } },
        });

    const validPassword = user ? await verifyPassword(input.password, user.passwordHash) : false;
    if (!user || !validPassword) {
      const limit = rateLimit(limitKey, 8, 15 * 60 * 1000);
      if (!limit.ok) throw new ApiError(429, rateLimitMessage(limit.retryAfterSeconds));
      throw new ApiError(401, 'Incorrect login details. Check your credentials and try again.');
    }

    if (user.role !== input.role) {
      throw new ApiError(403, 'This account belongs to a different panel. Please use the correct login panel.');
    }
    if (user.status !== 'ACTIVE' || (user.role === 'DELIVERY_BOY' && user.deliveryProfile && !user.deliveryProfile.isActive)) {
      throw new ApiError(403, 'This account is deactivated. Please contact the Fruit Bowl administrator.');
    }

    await createSession(user.id, {
      ipAddress: ip,
      userAgent: request.headers.get('user-agent'),
    });
    await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    // A successful sign-in must not use up the failed-attempt allowance.
    resetRateLimit(limitKey);

    return apiSuccess({
      user: { id: user.id, name: user.name, email: user.email, mobile: user.mobile, role: user.role },
      redirect: dashboardForRole(user.role),
    });
  } catch (error) {
    return handleApiError(error);
  }
}
