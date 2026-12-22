type Bucket = { count: number; resetAt: number };

const globalStore = globalThis as unknown as { __fruitBowlRateLimit?: Map<string, Bucket> };
const buckets: Map<string, Bucket> = globalStore.__fruitBowlRateLimit ?? new Map();
globalStore.__fruitBowlRateLimit = buckets;

export function rateLimit(key: string, limit: number, windowMs: number): { ok: boolean; retryAfterSeconds: number; remaining: number } {
  const now = Date.now();
  if (buckets.size > 5000) {
    for (const [bucketKey, bucket] of buckets) {
      if (bucket.resetAt <= now) buckets.delete(bucketKey);
    }
  }

  const existing = buckets.get(key);
  if (!existing || existing.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { ok: true, retryAfterSeconds: 0, remaining: limit - 1 };
  }
  if (existing.count >= limit) {
    return { ok: false, retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)), remaining: 0 };
  }
  existing.count += 1;
  return { ok: true, retryAfterSeconds: 0, remaining: limit - existing.count };
}

/** Clears the counter for one key (for example after a successful login). */
export function resetRateLimit(key: string): void {
  buckets.delete(key);
}

export function rateLimitMessage(retryAfterSeconds: number): string {
  const minutes = Math.ceil(retryAfterSeconds / 60);
  return `Too many attempts. Please try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`;
}
