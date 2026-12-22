import { NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { Prisma } from '@prisma/client';

export class ApiError extends Error {
  status: number;
  details?: unknown;

  constructor(status: number, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

export function apiSuccess<T extends Record<string, unknown>>(data: T, status = 200) {
  return NextResponse.json({ ok: true, ...data }, { status });
}

export function apiError(message: string, status = 400, details?: unknown) {
  return NextResponse.json({ ok: false, error: message, details }, { status });
}

export function handleApiError(error: unknown) {
  if (error instanceof ApiError) return apiError(error.message, error.status, error.details);
  if (error instanceof ZodError) {
    const first = error.issues[0];
    return apiError(first ? first.message : 'Invalid input', 422, error.flatten());
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002') return apiError('A record with these details already exists.', 409);
    if (error.code === 'P2025') return apiError('Record not found.', 404);
    if (error.code === 'P2003') return apiError('This record is still in use and cannot be changed.', 409);
  }
  console.error('[api] Unhandled error:', error);
  return apiError('Something went wrong. Please try again.', 500);
}

export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new ApiError(400, 'Request body must be valid JSON.');
  }
}

/**
 * CSRF protection for cookie-authenticated mutation endpoints.
 * Browsers send Origin on cross-site and same-site POST/PATCH/DELETE requests.
 * Requests without an Origin header (curl, server-to-server, webhooks) skip this
 * check and rely on their own authentication (session, signature or secret).
 */
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

/** Treats localhost, 127.0.0.1 and ::1 as the same host on the same port. */
function originKey(origin: string): string | null {
  try {
    const url = new URL(origin);
    const host = LOOPBACK_HOSTS.has(url.hostname) ? 'loopback' : url.hostname;
    return `${url.protocol}//${host}:${url.port || (url.protocol === 'https:' ? '443' : '80')}`;
  } catch {
    return null;
  }
}

export function assertSameOrigin(request: Request): void {
  const origin = request.headers.get('origin');
  if (!origin) return;

  const allowed = new Set<string>();
  const add = (value: string | null | undefined) => {
    if (!value) return;
    const key = originKey(value);
    if (key) allowed.add(key);
  };
  try {
    add(request.url);
    add(request.headers.get('host') ? `${new URL(request.url).protocol}//${request.headers.get('host')}` : null);
    add(process.env.APP_URL);
    const forwardedHost = request.headers.get('x-forwarded-host');
    const forwardedProto = request.headers.get('x-forwarded-proto') ?? 'https';
    if (forwardedHost) add(`${forwardedProto}://${forwardedHost.split(',')[0].trim()}`);
  } catch {
    // ignore malformed configuration
  }

  const originAsKey = originKey(origin);
  if (!originAsKey || !allowed.has(originAsKey)) {
    throw new ApiError(403, 'This request came from an untrusted origin.');
  }
}

export function getClientIp(request: Request): string | null {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0].trim();
  return request.headers.get('x-real-ip');
}
