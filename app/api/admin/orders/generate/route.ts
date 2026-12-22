import { apiSuccess, assertSameOrigin, getClientIp, handleApiError, readJson } from '@/lib/api';
import { requireApiUser } from '@/lib/auth';
import { generateOrdersForDate } from '@/lib/orders';
import { parseDateOnly, todayInIST } from '@/lib/scheduling';
import { generateOrdersSchema } from '@/lib/validation';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const admin = await requireApiUser(['ADMIN']);
    const input = generateOrdersSchema.parse(await readJson(request));
    const date = input.date ? parseDateOnly(input.date) : todayInIST();
    const result = await generateOrdersForDate(date, {
      actorId: admin.id,
      ipAddress: getClientIp(request),
    });
    return apiSuccess({ result });
  } catch (error) {
    return handleApiError(error);
  }
}
