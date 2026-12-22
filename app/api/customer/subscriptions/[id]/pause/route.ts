import { prisma } from '@/lib/db';
import { ApiError, apiSuccess, assertSameOrigin, getClientIp, handleApiError } from '@/lib/api';
import { requireApiUser } from '@/lib/auth';
import { pauseSubscription } from '@/lib/subscriptions';

export const runtime = 'nodejs';

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(request);
    const user = await requireApiUser(['CUSTOMER']);
    const { id } = await params;
    const subscription = await prisma.subscription.findFirst({ where: { id, userId: user.id }, select: { id: true } });
    if (!subscription) throw new ApiError(404, 'Subscription not found.');

    const result = await pauseSubscription(id, {
      actorId: user.id,
      ipAddress: getClientIp(request),
    });
    return apiSuccess({
      message: `Subscription paused. ${result.pausedDeliveries} upcoming bowl${result.pausedDeliveries === 1 ? '' : 's'} will move to the end of your plan when you resume.`,
      pausedDeliveries: result.pausedDeliveries,
      pausedFrom: result.pausedFrom,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
