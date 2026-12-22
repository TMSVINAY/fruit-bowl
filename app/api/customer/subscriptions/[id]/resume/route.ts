import { prisma } from '@/lib/db';
import { ApiError, apiSuccess, assertSameOrigin, getClientIp, handleApiError } from '@/lib/api';
import { requireApiUser } from '@/lib/auth';
import { resumeSubscription } from '@/lib/subscriptions';

export const runtime = 'nodejs';

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(request);
    const user = await requireApiUser(['CUSTOMER']);
    const { id } = await params;
    const subscription = await prisma.subscription.findFirst({ where: { id, userId: user.id }, select: { id: true } });
    if (!subscription) throw new ApiError(404, 'Subscription not found.');

    const result = await resumeSubscription(id, {
      actorId: user.id,
      ipAddress: getClientIp(request),
    });
    return apiSuccess({
      message: `Subscription resumed. ${result.resumedDeliveries} paused bowl${result.resumedDeliveries === 1 ? '' : 's'} added to the end of your plan.`,
      resumedDeliveries: result.resumedDeliveries,
      endDate: result.newEndDate,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
