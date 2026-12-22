import { prisma } from '@/lib/db';
import { ApiError, apiSuccess, assertSameOrigin, getClientIp, handleApiError, readJson } from '@/lib/api';
import { requireApiUser } from '@/lib/auth';
import { adminOfflineActivate, adminOfflineRenew } from '@/lib/payments';
import { cancelSubscription, pauseSubscription, resumeSubscription } from '@/lib/subscriptions';
import { subscriptionActionSchema } from '@/lib/validation';

export const runtime = 'nodejs';

/**
 * Admin subscription actions.
 * ACTIVATE and RENEW_OFFLINE explicitly record an offline (cash / bank transfer)
 * payment as SUCCESS before activating or extending the plan.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(request);
    const admin = await requireApiUser(['ADMIN']);
    const { id } = await params;
    const input = subscriptionActionSchema.parse(await readJson(request));
    const ip = getClientIp(request);

    const subscription = await prisma.subscription.findUnique({ where: { id }, select: { id: true } });
    if (!subscription) throw new ApiError(404, 'Subscription not found.');

    switch (input.action) {
      case 'PAUSE': {
        const result = await pauseSubscription(id, { actorId: admin.id, byAdmin: true, ipAddress: ip });
        return apiSuccess({
          message: `Paused. ${result.pausedDeliveries} upcoming deliveries will be added to the end when resumed.`,
          pausedDeliveries: result.pausedDeliveries,
        });
      }
      case 'RESUME': {
        const result = await resumeSubscription(id, { actorId: admin.id, byAdmin: true, ipAddress: ip });
        return apiSuccess({
          message: `Resumed. ${result.resumedDeliveries} paused deliveries moved to the end of the plan.`,
          resumedDeliveries: result.resumedDeliveries,
        });
      }
      case 'CANCEL': {
        const result = await cancelSubscription(id, { actorId: admin.id, reason: input.note, ipAddress: ip });
        return apiSuccess({ message: `Subscription ${result.subscriptionNumber} cancelled. Unfulfilled orders were cancelled.` });
      }
      case 'ACTIVATE': {
        const result = await adminOfflineActivate(id, admin.id, input.note, ip);
        return apiSuccess({
          message: 'Offline payment recorded and subscription activated. Deliveries start from the next eligible day in the schedule.',
          paymentId: result.paymentId,
        });
      }
      case 'RENEW_OFFLINE': {
        const result = await adminOfflineRenew(id, admin.id, input.note, ip);
        return apiSuccess({
          message: 'Offline renewal payment recorded. Delivery days were appended and the end date updated.',
          paymentId: result.paymentId,
        });
      }
    }
  } catch (error) {
    return handleApiError(error);
  }
}
