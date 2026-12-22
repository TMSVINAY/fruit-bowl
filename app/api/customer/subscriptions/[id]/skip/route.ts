import { z } from 'zod';
import { apiSuccess, assertSameOrigin, getClientIp, handleApiError, readJson } from '@/lib/api';
import { requireApiUser } from '@/lib/auth';
import { skipDelivery } from '@/lib/subscriptions';

export const runtime = 'nodejs';

const skipSchema = z.object({ scheduleId: z.string().min(1, 'Choose a delivery to skip') });

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(request);
    const user = await requireApiUser(['CUSTOMER']);
    const { id } = await params;
    const { scheduleId } = skipSchema.parse(await readJson(request));

    const result = await skipDelivery(id, scheduleId, {
      actorId: user.id,
      userId: user.id,
      ipAddress: getClientIp(request),
    });
    return apiSuccess({
      message: 'Delivery skipped. A replacement delivery was added to the end of your plan.',
      replacementDate: result.replacementDate,
      newEndDate: result.newEndDate,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
