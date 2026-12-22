import { prisma } from '@/lib/db';
import { ApiError, apiSuccess, assertSameOrigin, getClientIp, handleApiError, readJson } from '@/lib/api';
import { writeAudit } from '@/lib/audit';
import { requireApiUser } from '@/lib/auth';
import { notifyUser } from '@/lib/notifications';
import { publishEvent } from '@/lib/queue/events';
import { applyOrderStockUsage } from '@/lib/inventory';
import { formatTimeIST } from '@/lib/scheduling';
import { deliveryStatusSchema } from '@/lib/validation';
import type { OrderStatus } from '@prisma/client';

export const runtime = 'nodejs';

const ALLOWED_TRANSITIONS: Partial<Record<OrderStatus, OrderStatus[]>> = {
  ASSIGNED: ['ACCEPTED'],
  ACCEPTED: ['PICKED_UP'],
  PICKED_UP: ['OUT_FOR_DELIVERY'],
  OUT_FOR_DELIVERY: ['DELIVERED', 'FAILED'],
};

const STATUS_LABEL: Record<string, string> = {
  ASSIGNED: 'Assigned',
  ACCEPTED: 'Accepted',
  PICKED_UP: 'Picked up',
  OUT_FOR_DELIVERY: 'Out for delivery',
  DELIVERED: 'Delivered',
  FAILED: 'Failed delivery',
};

/**
 * Delivery partner status update. Only the assigned partner can update an
 * order, and only the next valid status in the workflow is accepted.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(request);
    const user = await requireApiUser(['DELIVERY_BOY']);
    const { id } = await params;
    const input = deliveryStatusSchema.parse(await readJson(request));
    const ip = getClientIp(request);

    const boy = await prisma.deliveryBoy.findUnique({ where: { userId: user.id } });
    if (!boy || !boy.isActive) throw new ApiError(403, 'Your delivery partner account is inactive.');
    if (input.status === 'FAILED' && (!input.failureReason || input.failureReason.trim().length < 3)) {
      throw new ApiError(422, 'Add a short reason for the failed delivery.');
    }

    const result = await prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM "Order" WHERE id = ${id} FOR UPDATE`;
      if (locked.length === 0) throw new ApiError(404, 'Delivery not found.');

      const order = await tx.order.findUnique({
        where: { id },
        include: { assignment: true },
      });
      if (!order) throw new ApiError(404, 'Delivery not found.');
      if (!order.assignment) throw new ApiError(403, 'This delivery has not been assigned to you.');
      if (order.assignment.deliveryBoyId !== boy.id) throw new ApiError(403, 'This delivery is not assigned to you.');

      const target = input.status;
      const from = order.status;

      if (from === target) {
        return {
          alreadyUpdated: true,
          orderId: order.id,
          orderNumber: order.orderNumber,
          customerId: order.customerId,
          customerName: order.customerName,
          status: target,
          from,
          deliveredAt: order.deliveredAt,
          expired: false,
          stockItemsDeducted: 0,
        };
      }

      const allowed = ALLOWED_TRANSITIONS[from] ?? [];
      if (!allowed.includes(target)) {
        throw new ApiError(409, `Delivery cannot move from "${STATUS_LABEL[from] ?? from}" to "${STATUS_LABEL[target] ?? target}".`);
      }

      const now = new Date();
      const timestampData =
        target === 'ACCEPTED'
          ? { acceptedAt: now }
          : target === 'PICKED_UP'
            ? { pickedUpAt: now }
            : target === 'OUT_FOR_DELIVERY'
              ? { outForDeliveryAt: now }
              : target === 'DELIVERED'
                ? { deliveredAt: now }
                : { failedAt: now, failureReason: input.failureReason?.trim() || 'Delivery failed' };

      await tx.order.update({
        where: { id: order.id },
        data: { status: target, ...timestampData },
      });
      await tx.subscriptionDelivery.update({
        where: { id: order.subscriptionDeliveryId },
        data: { status: target === 'DELIVERED' ? 'DELIVERED' : 'FAILED' },
      });

      let stockItemsDeducted = 0;
      let expired = false;

      if (target === 'DELIVERED') {
        await tx.subscription.update({
          where: { id: order.subscriptionId },
          data: { deliveriesCompleted: { increment: 1 } },
        });
        // Stock usage is recorded automatically for the delivered bowl.
        stockItemsDeducted = await applyOrderStockUsage(tx, order.id, user.id);
      }

      if (target === 'DELIVERED' || target === 'FAILED') {
        const remaining = await tx.subscriptionDelivery.count({
          where: { subscriptionId: order.subscriptionId, status: { in: ['PLANNED', 'ORDER_GENERATED'] } },
        });
        if (remaining === 0) {
          const updated = await tx.subscription.updateMany({
            where: { id: order.subscriptionId, status: 'ACTIVE' },
            data: { status: 'EXPIRED' },
          });
          expired = updated.count > 0;
        }
      }

      await writeAudit(
        {
          actorId: user.id,
          action: 'DELIVERY_STATUS_UPDATED',
          entityType: 'Order',
          entityId: order.id,
          metadata: {
            orderNumber: order.orderNumber,
            from,
            to: target,
            failureReason: target === 'FAILED' ? input.failureReason?.trim() : undefined,
            stockItemsDeducted,
            subscriptionCompleted: expired,
          },
          ipAddress: ip,
        },
        tx,
      );

      return {
        alreadyUpdated: false,
        orderId: order.id,
        orderNumber: order.orderNumber,
        customerId: order.customerId,
        customerName: order.customerName,
        status: target,
        from,
        deliveredAt: now,
        expired,
        stockItemsDeducted,
      };
    });

    if (!result.alreadyUpdated) {
      const label = STATUS_LABEL[result.status] ?? result.status;
      let title = `Delivery update: ${label}`;
      let body = `Order ${result.orderNumber} is now "${label}".`;
      let sms = false;

      if (result.status === 'ACCEPTED') {
        title = 'Delivery partner accepted your order';
        body = `Your delivery partner has accepted order ${result.orderNumber} and will pick it up shortly.`;
      } else if (result.status === 'PICKED_UP') {
        title = 'Your bowl is packed';
        body = `Order ${result.orderNumber} has been picked up by your delivery partner.`;
      } else if (result.status === 'OUT_FOR_DELIVERY') {
        title = 'Out for delivery';
        body = `Your Fruit Bowl order ${result.orderNumber} is on its way. Please keep your phone nearby.`;
        sms = true;
      } else if (result.status === 'DELIVERED') {
        title = 'Delivered — enjoy your bowl!';
        body = `Order ${result.orderNumber} was delivered at ${formatTimeIST(result.deliveredAt ?? new Date())}.${result.expired ? ' This was the last bowl of your plan — renew anytime to keep the freshness coming.' : ''}`;
        sms = true;
      } else if (result.status === 'FAILED') {
        title = 'Delivery could not be completed';
        body = `We could not complete order ${result.orderNumber}. Reason: ${input.failureReason?.trim()}. Please contact support so we can help.`;
        sms = true;
      }

      await notifyUser({
        userId: result.customerId,
        type: 'DELIVERY_STATUS',
        title,
        body,
        sms,
        dedupeKey: `delivery:${result.orderId}:${result.status}`,
      });

      // Realtime fan-out through RabbitMQ: admin boards, the customer and the delivery partner
      // all refresh at once (for example the moment a bowl is marked delivered).
      await publishEvent('order.status_changed', {
        audiences: ['admin', { userId: result.customerId }, { userId: user.id }],
        data: {
          orderId: result.orderId,
          orderNumber: result.orderNumber,
          status: result.status,
          from: result.from,
          statusLabel: label,
          customerId: result.customerId,
          customerName: result.customerName,
          deliveredAt: result.deliveredAt ? result.deliveredAt.toISOString() : null,
          failureReason: result.status === 'FAILED' ? input.failureReason?.trim() ?? null : null,
          expired: result.expired,
        },
      });
    }

    return apiSuccess({
      message: result.alreadyUpdated
        ? `Order is already marked "${STATUS_LABEL[result.status] ?? result.status}".`
        : result.status === 'DELIVERED'
          ? 'Delivery completed. Timestamp saved and the customer has been notified.'
          : `Status updated to "${STATUS_LABEL[result.status] ?? result.status}". The customer has been notified.`,
      result,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
