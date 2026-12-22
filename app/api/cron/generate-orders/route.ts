import { apiError, apiSuccess, handleApiError } from '@/lib/api';
import { runDailyJobs } from '@/lib/jobs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function run(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret) {
    const header = request.headers.get('authorization');
    if (header !== `Bearer ${secret}`) return apiError('Unauthorized cron request.', 401);
  } else if (process.env.NODE_ENV === 'production') {
    return apiError('CRON_SECRET is not configured.', 503);
  }

  try {
    const result = await runDailyJobs(new Date());
    return apiSuccess({ result });
  } catch (error) {
    return handleApiError(error);
  }
}

/** Vercel Cron calls GET with Authorization: Bearer CRON_SECRET. */
export async function GET(request: Request) {
  return run(request);
}

export async function POST(request: Request) {
  return run(request);
}
