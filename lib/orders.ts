import crypto from 'node:crypto';
import { NotificationType, Prisma } from '@prisma/client';
import { prisma } from '@/lib/db';
import { ApiError } from '@/lib/api';
import { formatAddress } from '@/lib/address';
import { writeAudit } from '@/lib/audit';
import { notifyUser } from '@/lib/notifications';
import { publishEvent } from '@/lib/queue/events';
import {
  formatDateOnly,
  formatDisplayDate,
  isSunday,
  toDateOnly,
  todayInIST,
  weekdayName,
} from '@/lib/scheduling';

export type OrderGenerationResult = {
  date: string;
  weekday: string;
  isSunday: boolean;
  generated: number;
  alreadyExisting: number;
  missingMenu: boolean;
  waitingForMenu: number;
  message: string;
  orderIds: string[];
};

function makeOrderNumber(date: Date): string {
  const day = formatDateOnly(date).replace(/-/g, '');
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `FB-${day}-${suffix}`;
}

/**
 * Generates today's orders from active subscriptions (Monday–Saturday only).
 *
 * - Sundays are rejected before any database write.
 * - Uses the currently PUBLISHED weekly menu valid for the date.
 * - Copies menu items into order_items as an immutable snapshot.
 * - Unique(subscriptionDeliveryId) plus an atomic status claim prevent
 *   duplicate orders even if the job runs concurrently.
 * - If no published menu covers today, schedules stay PLANNED and the result
 *   reports waitingForMenu so the admin can publish a menu and retry.
 */
export async function generateOrdersForDate(
  inputDate: Date,
  options: { allowAnyDate?: boolean; actorId?: string | null; ipAddress?: string | null } = {},
): Promise<OrderGenerationResult> {
  const date = toDateOnly(inputDate);
  const today = todayInIST();
  const weekdayNumber = date.getUTCDay();
  const weekday = weekdayName(weekdayNumber);
  const base = {
    date: formatDateOnly(date),
    weekday,
    generated: 0,
    alreadyExisting: 0,
    missingMenu: false,
    waitingForMenu: 0,
    orderIds: [] as string[],
  };

  if (isSunday(date)) {
    return { ...base, isSunday: true, message: 'Sunday is a no-delivery day. No orders were generated.' };
  }

  if (!options.allowAnyDate) {
    if (date.getTime() > today.getTime()) {
      throw new ApiError(400, 'Daily orders can only be generated for today (India Standard Time).');
    }
    if (date.getTime() < today.getTime()) {
      throw new ApiError(400, 'Orders cannot be generated for a past date.');
    }
  }

  const menu = await prisma.weeklyMenu.findFirst({
    where: {
      status: 'PUBLISHED',
      validFrom: { lte: date },
      validTo: { gte: date },
    },
    orderBy: { publishedAt: 'desc' },
    include: {
      items: {
        where: { dayOfWeek: weekdayNumber },
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      },
    },
  });

  const dueSchedules = await prisma.subscriptionDelivery.findMany({
    where: {
      deliveryDate: date,
      status: 'PLANNED',
      subscription: { status: 'ACTIVE' },
    },
    include: {
      subscription: {
        include: {
          plan: { select: { name: true } },
          address: true,
          user: { select: { id: true, name: true, mobile: true } },
        },
      },
    },
    orderBy: { createdAt: 'asc' },
  });

  if (!menu || menu.items.length === 0) {
    return {
      ...base,
      isSunday: false,
      missingMenu: true,
      waitingForMenu: dueSchedules.length,
      message:
        dueSchedules.length > 0
          ? `No published menu with ${weekday} items covers this date. ${dueSchedules.length} scheduled bowl${dueSchedules.length === 1 ? '' : 's'} are waiting for a menu.`
          : `No published menu with ${weekday} items covers this date. No deliveries were due.`,
    };
  }

  let generated = 0;
  let alreadyExisting = 0;
  const orderIds: string[] = [];
  const generatedOrders: Array<{ orderId: string; orderNumber: string; userId: string; scheduleId: string; deliverySlot: 'MORNING' | 'EVENING'; addressLine: string }> = [];

  for (const schedule of dueSchedules) {
    const subscription = schedule.subscription;
    const address = subscription.address;

    try {
      const order = await prisma.$transaction(async (tx) => {
        // Atomic claim: two concurrent generators cannot both flip PLANNED -> ORDER_GENERATED.
        const claimed = await tx.subscriptionDelivery.updateMany({
          where: { id: schedule.id, status: 'PLANNED' },
          data: { status: 'ORDER_GENERATED' },
        });
        if (claimed.count === 0) return null;

        const existing = await tx.order.findUnique({
          where: { subscriptionDeliveryId: schedule.id },
          select: { id: true },
        });
        if (existing) return null;

        return tx.order.create({
          data: {
            orderNumber: makeOrderNumber(date),
            customerId: subscription.userId,
            subscriptionId: subscription.id,
            subscriptionDeliveryId: schedule.id,
            addressId: address.id,
            weeklyMenuId: menu.id,
            customerName: address.fullName || subscription.user.name,
            customerPhone: address.mobile || subscription.user.mobile,
            addressLine: formatAddress(address),
            houseFlat: address.houseFlat,
            building: address.building,
            street: address.street,
            area: address.area,
            city: address.city,
            pincode: address.pincode,
            landmark: address.landmark,
            latitude: address.latitude,
            longitude: address.longitude,
            deliverySlot: subscription.deliverySlot,
            deliveryDate: date,
            menuTitle: menu.title,
            status: 'PENDING',
            items: {
              create: menu.items.map((item, index) => ({
                fruitId: item.fruitId,
                fruitName: item.fruitName,
                quantity: item.quantity,
                unit: item.unit,
                description: item.description,
                imageUrl: item.imageUrl,
                sortOrder: item.sortOrder ?? index,
              })),
            },
          },
          include: { items: { select: { id: true } } },
        });
      });

      if (!order) {
        alreadyExisting++;
        continue;
      }

      generated++;
      orderIds.push(order.id);
      generatedOrders.push({
        orderId: order.id,
        orderNumber: order.orderNumber,
        userId: subscription.userId,
        scheduleId: schedule.id,
        deliverySlot: subscription.deliverySlot,
        addressLine: formatAddress(address),
      });
    } catch (error) {
      console.error(`[orders] Failed to generate order for schedule ${schedule.id}:`, error);
    }
  }

  await writeAudit({
    actorId: options.actorId ?? null,
    action: 'ORDERS_GENERATED',
    entityType: 'Order',
    metadata: {
      date: formatDateOnly(date),
      generated,
      alreadyExisting,
      menuId: menu.id,
      menuTitle: menu.title,
    },
    ipAddress: options.ipAddress,
  });

  await Promise.allSettled(
    generatedOrders.map((order) =>
      notifyUser({
        userId: order.userId,
        type: NotificationType.UPCOMING_DELIVERY,
        title: "Today's bowl is confirmed",
        body: `Order ${order.orderNumber} is being prepared for delivery today (${formatDisplayDate(date)}). Your delivery window is ${order.deliverySlot === 'MORNING' ? '7:00 – 9:00 AM' : '5:00 – 7:00 PM'}.`,
        dedupeKey: `order-day:${order.scheduleId}`,
      }),
    ),
  );

  const message =
    generated > 0
      ? `${generated} order${generated === 1 ? '' : 's'} generated for ${weekday}, ${formatDisplayDate(date)}.`
      : alreadyExisting > 0
        ? `All ${alreadyExisting} scheduled order${alreadyExisting === 1 ? '' : 's'} for ${formatDisplayDate(date)} already exist. No duplicates were created.`
        : `No active subscriptions are scheduled for delivery on ${formatDisplayDate(date)}.`;

  // Realtime: admin dispatch boards and each affected customer refresh immediately.
  await publishEvent('orders.generated', {
    audiences: ['admin', ...generatedOrders.map((order) => ({ userId: order.userId }))],
    data: {
      date: formatDateOnly(date),
      weekday,
      generated,
      alreadyExisting,
      summary: message,
      orderNumbers: generatedOrders.map((order) => order.orderNumber),
    },
  });

  return {
    ...base,
    isSunday: false,
    generated,
    alreadyExisting,
    message,
    orderIds,
  };
}

/** Marks today's paid-pending order as CANCELLED (used when an admin cancels a subscription). */
export async function cancelPendingOrdersForSubscription(
  tx: Prisma.TransactionClient,
  subscriptionId: string,
): Promise<number> {
  const result = await tx.order.updateMany({
    where: {
      subscriptionId,
      status: { in: ['PENDING', 'ASSIGNED', 'ACCEPTED', 'PICKED_UP', 'OUT_FOR_DELIVERY'] },
    },
    data: { status: 'CANCELLED' },
  });
  return result.count;
}
