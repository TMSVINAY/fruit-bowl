import crypto from 'node:crypto';

/** Keyed hash for 6-digit login OTPs. The raw code is never stored. */
export function hashOtp(userId: string, code: string): string {
  const secret = process.env.SESSION_SECRET || 'fruit-bowl-development-otp-secret';
  return crypto.createHmac('sha256', secret).update(`${userId}:${code}`).digest('hex');
}
