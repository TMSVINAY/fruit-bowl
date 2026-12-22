import { prisma } from '@/lib/db';
import { ApiError, apiSuccess, assertSameOrigin, getClientIp, handleApiError, readJson } from '@/lib/api';
import { writeAudit } from '@/lib/audit';
import { requireApiUser } from '@/lib/auth';
import { notifyUser } from '@/lib/notifications';
import { publishEvent } from '@/lib/queue/events';
import { formatDisplayDate } from '@/lib/scheduling';
import { assignOrderSchema } from '@/lib/validation';
import { DELIVERY_WINDOWS } from '@/lib/constants';

export const runtime = 'nodejs';

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(request);
    const admin = await requireApiUser(['ADMIN']);
    const { id } = await params;
    const input = assignOrderSchema.parse(await readJson(request));
    const ip = getClientIp(request);

    const result = await prisma.$transaction(async (tx) => {
      const order = await tx.order.findUnique({ where: { id }, include: { assignment: true } });
      if (!order) throw new ApiError(404, 'Order not found.');
      if (order.status === 'DELIVERED' || order.status === 'FAILED' || order.status === 'CANCELLED') {
        throw new ApiError(409, 'Completed, failed or cancelled orders cannot be reassigned.');
      }

      const boy = await tx.deliveryBoy.findUnique({
        where: { id: input.deliveryBoyId },
        include: { user: { select: { id: true, name: true, status: true } } },
      });
      if (!boy || !boy.isActive || boy.user.status !== 'ACTIVE') {
        throw new ApiError(422, 'Choose an active delivery partner.');
      }

      const previousDeliveryBoyId = order.assignment?.deliveryBoyId ?? null;
      const now = new Date();
      const assignment = await tx.deliveryAssignment.upsert({
        where: { orderId: order.id },
        create: { orderId: order.id, deliveryBoyId: boy.id, assignedById: admin.id, assignedAt: now },
        update: { deliveryBoyId: boy.id, assignedById: admin.id, assignedAt: now },
      });

      await tx.order.update({
        where: { id: order.id },
        data: {
          status: 'ASSIGNED',
          assignedAt: now,
          acceptedAt: null,
          pickedUpAt: null,
          outForDeliveryAt: null,
          failedAt: null,
          failureReason: null,
        },
      });

      await writeAudit(
        {
          actorId: admin.id,
          action: previousDeliveryBoyId ? 'ORDER_REASSIGNED' : 'ORDER_ASSIGNED',
          entityType: 'Order',
          entityId: order.id,
          metadata: {
            orderNumber: order.orderNumber,
            deliveryBoyId: boy.id,
            previousDeliveryBoyId,
            deliveryBoyName: boy.user.name,
          },
          ipAddress: ip,
        },
        tx,
      );

      return {
        orderId: order.id,
        orderNumber: order.orderNumber,
        customerId: order.customerId,
        customerName: order.customerName,
        area: order.area,
        deliveryDate: order.deliveryDate,
        deliverySlot: order.deliverySlot,
        deliveryBoyUserId: boy.userId,
        deliveryBoyName: boy.user.name,
        previousDeliveryBoyId,
      };
    });

    await notifyUser({
      userId: result.deliveryBoyUserId,
      type: 'ORDER_ASSIGNED',
      title: 'New delivery assigned',
      body: `Order ${result.orderNumber} for ${result.customerName} in ${result.area} is assigned to you. Deliver on ${formatDisplayDate(result.deliveryDate)} between ${DELIVERY_WINDOWS[result.deliverySlot]}. Open your delivery dashboard for the address, map pin and navigation.`,
      sms: true,
    });

    await publishEvent('order.assigned', {
      audiences: ['admin', { userId: result.deliveryBoyUserId }, { userId: result.customerId }],
      data: {
        orderId: result.orderId,
        orderNumber: result.orderNumber,
        customerId: result.customerId,
        customerName: result.customerName,
        area: result.area,
        deliveryBoyName: result.deliveryBoyName,
        reassigned: Boolean(result.previousDeliveryBoyId),
      },
    });

    return apiSuccess({
      message: `Order ${result.orderNumber} assigned to ${result.deliveryBoyName}. They have been notified.`,
      assignmentId: result.orderId,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
