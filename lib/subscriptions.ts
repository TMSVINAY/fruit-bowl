import crypto from 'node:crypto';
import {
  DeliveryStatus,
  OrderStatus,
  Prisma,
  SubscriptionStatus,
  type Subscription,
} from '@prisma/client';
import { prisma } from '@/lib/db';
import { ApiError } from '@/lib/api';
import { writeAudit } from '@/lib/audit';
import { notifyUser } from '@/lib/notifications';
import { publishEvent } from '@/lib/queue/events';
import {
  appendDeliveryDates,
  canChangePlannedDelivery,
  formatDisplayDate,
  formatLongDate,
  generateDeliveryDates,
  nextDeliveryDate,
  toDateOnly,
  todayInIST,
} from '@/lib/scheduling';
import { DELIVERY_WINDOWS } from '@/lib/constants';

type Tx = Prisma.TransactionClient;

export const BLOCKING_SUBSCRIPTION_STATUSES: SubscriptionStatus[] = ['ACTIVE', 'PAUSED'];
const UNFULFILLED_ORDER_STATUSES: OrderStatus[] = [
  'PENDING',
  'ASSIGNED',
  'ACCEPTED',
  'PICKED_UP',
  'OUT_FOR_DELIVERY',
];

function randomSuffix(): string {
  return crypto.randomBytes(3).toString('hex').toUpperCase();
}

export function makeSubscriptionNumber(): string {
  return `FB-SUB-${Date.now().toString(36).toUpperCase()}-${randomSuffix()}`;
}

export async function lockUserRow(tx: Tx, userId: string): Promise<void> {
  const rows = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
  if (rows.length === 0) throw new ApiError(404, 'Customer account not found.');
}

export async function lockSubscriptionRow(tx: Tx, subscriptionId: string): Promise<void> {
  const rows = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM "Subscription" WHERE id = ${subscriptionId} FOR UPDATE`;
  if (rows.length === 0) throw new ApiError(404, 'Subscription not found.');
}

/**
 * Activates a PENDING subscription after server-side payment verification.
 * Generates the complete schedule from the first eligible delivery day.
 * Must run inside the same database transaction that records the payment.
 */
export async function activateSubscriptionInTx(
  tx: Tx,
  subscriptionId: string,
  options: { now?: Date } = {},
): Promise<Subscription> {
  await lockSubscriptionRow(tx, subscriptionId);
  const subscription = await tx.subscription.findUnique({
    where: { id: subscriptionId },
    include: { plan: true },
  });
  if (!subscription) throw new ApiError(404, 'Subscription not found.');

  // Idempotent: a verified payment may be delivered by both the checkout callback and webhook.
  if (subscription.status === 'ACTIVE' || subscription.status === 'PAUSED') return subscription;
  if (subscription.status !== 'PENDING') {
    throw new ApiError(409, 'This subscription can no longer be activated. Please start a new subscription.');
  }

  const otherActive = await tx.subscription.findFirst({
    where: {
      userId: subscription.userId,
      id: { not: subscription.id },
      status: { in: BLOCKING_SUBSCRIPTION_STATUSES },
    },
    select: { id: true, subscriptionNumber: true },
  });
  if (otherActive) {
    throw new ApiError(409, 'You already have an active subscription. Please renew that plan instead.');
  }

  const today = todayInIST(options.now);
  const requested = toDateOnly(subscription.startDate).getTime() > today.getTime() ? toDateOnly(subscription.startDate) : today;
  const start = nextDeliveryDate(requested, true);
  const dates = generateDeliveryDates(start, subscription.plan.deliveryDays);

  // A PENDING subscription has no schedule yet. Clear any partial rows defensively.
  await tx.subscriptionDelivery.deleteMany({ where: { subscriptionId: subscription.id } });
  await tx.subscriptionDelivery.createMany({
    data: dates.map((date, index) => ({
      subscriptionId: subscription.id,
      sequence: index + 1,
      deliveryDate: date,
      status: DeliveryStatus.PLANNED,
    })),
  });

  return tx.subscription.update({
    where: { id: subscription.id },
    data: {
      status: SubscriptionStatus.ACTIVE,
      startDate: dates[0],
      endDate: dates[dates.length - 1],
      deliveryDaysTotal: subscription.plan.deliveryDays,
      deliveriesCompleted: 0,
      deliveriesSkipped: 0,
      pausedAt: null,
      pausedFrom: null,
      cancelledAt: null,
      cancelReason: null,
    },
  });
}

/**
 * Renews an ACTIVE, PAUSED or EXPIRED subscription by appending the plan's
 * delivery days after the current tail (or starting today for an expired plan).
 * Must run inside the transaction that records the verified renewal payment.
 */
export async function renewSubscriptionInTx(
  tx: Tx,
  subscriptionId: string,
  options: { now?: Date; addressId?: string | null; deliverySlot?: 'MORNING' | 'EVENING' | null } = {},
): Promise<Subscription> {
  await lockSubscriptionRow(tx, subscriptionId);
  const subscription = await tx.subscription.findUnique({
    where: { id: subscriptionId },
    include: { plan: true },
  });
  if (!subscription) throw new ApiError(404, 'Subscription not found.');
  if (subscription.status === 'PENDING') throw new ApiError(409, 'Complete the first payment before renewing.');
  if (subscription.status === 'CANCELLED') throw new ApiError(409, 'Cancelled subscriptions cannot be renewed. Please start a new subscription.');

  const plan = subscription.plan;
  const today = todayInIST(options.now);
  const rows = await tx.subscriptionDelivery.findMany({
    where: { subscriptionId },
    orderBy: { deliveryDate: 'desc' },
  });
  const maxSequence = rows.reduce((max, row) => Math.max(max, row.sequence), 0);
  const commonData = {
    addressId: options.addressId ?? subscription.addressId,
    deliverySlot: options.deliverySlot ?? subscription.deliverySlot,
    cancelledAt: null,
    cancelReason: null,
  };

  if (subscription.status === 'EXPIRED' || rows.length === 0) {
    const start = nextDeliveryDate(today, true);
    const dates = generateDeliveryDates(start, plan.deliveryDays);
    await tx.subscriptionDelivery.createMany({
      data: dates.map((date, index) => ({
        subscriptionId,
        sequence: maxSequence + index + 1,
        deliveryDate: date,
        status: DeliveryStatus.PLANNED,
      })),
    });
    return tx.subscription.update({
      where: { id: subscriptionId },
      data: {
        ...commonData,
        status: SubscriptionStatus.ACTIVE,
        startDate: start,
        endDate: dates[dates.length - 1],
        deliveryDaysTotal: plan.deliveryDays,
        deliveriesCompleted: 0,
        deliveriesSkipped: 0,
        pausedAt: null,
        pausedFrom: null,
      },
    });
  }

  // ACTIVE or PAUSED: append after the latest scheduled date, including paused tail rows.
  const tailDate = rows[0].deliveryDate;
  const extraDates = appendDeliveryDates(tailDate, plan.deliveryDays);
  await tx.subscriptionDelivery.createMany({
    data: extraDates.map((date, index) => ({
      subscriptionId,
      sequence: maxSequence + index + 1,
      deliveryDate: date,
      status: DeliveryStatus.PLANNED,
    })),
  });
  return tx.subscription.update({
    where: { id: subscriptionId },
    data: {
      ...commonData,
      status: subscription.status === 'PAUSED' ? SubscriptionStatus.PAUSED : SubscriptionStatus.ACTIVE,
      endDate: extraDates[extraDates.length - 1],
      deliveryDaysTotal: subscription.deliveryDaysTotal + plan.deliveryDays,
    },
  });
}

/**
 * Pause rule: all PLANNED deliveries from the next eligible day after today are
 * suspended. Today's delivery is already in preparation and still arrives.
 */
export async function pauseSubscription(
  subscriptionId: string,
  options: { actorId: string; byAdmin?: boolean; ipAddress?: string | null },
): Promise<{ subscription: Subscription; pausedDeliveries: number; pausedFrom: Date }> {
  const today = todayInIST();
  const result = await prisma.$transaction(async (tx) => {
    await lockSubscriptionRow(tx, subscriptionId);
    const subscription = await tx.subscription.findUnique({ where: { id: subscriptionId } });
    if (!subscription) throw new ApiError(404, 'Subscription not found.');
    if (subscription.status !== 'ACTIVE') {
      throw new ApiError(409, 'Only an active subscription can be paused.');
    }

    const effectiveFrom = nextDeliveryDate(today, false);
    const futurePlanned = await tx.subscriptionDelivery.findMany({
      where: { subscriptionId, status: DeliveryStatus.PLANNED, deliveryDate: { gte: effectiveFrom } },
      orderBy: { deliveryDate: 'asc' },
    });
    if (futurePlanned.length === 0) {
      throw new ApiError(409, 'There are no upcoming deliveries left to pause. This plan has reached its last delivery.');
    }

    const paused = await tx.subscriptionDelivery.updateMany({
      where: { id: { in: futurePlanned.map((row) => row.id) }, status: DeliveryStatus.PLANNED },
      data: { status: DeliveryStatus.PAUSED },
    });
    if (paused.count === 0) throw new ApiError(409, 'No deliveries could be paused. Please refresh and try again.');

    const updated = await tx.subscription.update({
      where: { id: subscriptionId },
      data: { status: SubscriptionStatus.PAUSED, pausedAt: new Date(), pausedFrom: effectiveFrom },
    });
    return { subscription: updated, pausedDeliveries: paused.count, pausedFrom: effectiveFrom };
  });

  await writeAudit({
    actorId: options.actorId,
    action: options.byAdmin ? 'SUBSCRIPTION_PAUSED_BY_ADMIN' : 'SUBSCRIPTION_PAUSED',
    entityType: 'Subscription',
    entityId: subscriptionId,
    metadata: { pausedDeliveries: result.pausedDeliveries, pausedFrom: formatDisplayDate(result.pausedFrom) },
    ipAddress: options.ipAddress,
  });

  await notifyUser({
    userId: result.subscription.userId,
    type: 'SUBSCRIPTION_PAUSED',
    title: 'Subscription paused',
    body: `Your deliveries are paused from ${formatDisplayDate(result.pausedFrom)}. ${result.pausedDeliveries} bowl${result.pausedDeliveries === 1 ? '' : 's'} will be added to the end of your plan when you resume.`,
    email: true,
  });

  await publishEvent('subscription.updated', {
    audiences: ['admin', { userId: result.subscription.userId }],
    data: {
      subscriptionId,
      subscriptionNumber: result.subscription.subscriptionNumber,
      userId: result.subscription.userId,
      action: 'PAUSED',
      summary: `Subscription ${result.subscription.subscriptionNumber} paused`,
      message: 'Your subscription is paused.',
    },
  });

  return result;
}

/**
 * Resume rule: every paused delivery is re-scheduled after the current last
 * delivery date, so the customer still receives the full number of paid bowls.
 */
export async function resumeSubscription(
  subscriptionId: string,
  options: { actorId: string; byAdmin?: boolean; ipAddress?: string | null },
): Promise<{ subscription: Subscription; resumedDeliveries: number; newEndDate: Date }> {
  const result = await prisma.$transaction(async (tx) => {
    await lockSubscriptionRow(tx, subscriptionId);
    const subscription = await tx.subscription.findUnique({ where: { id: subscriptionId } });
    if (!subscription) throw new ApiError(404, 'Subscription not found.');
    if (subscription.status !== 'PAUSED') throw new ApiError(409, 'Only a paused subscription can be resumed.');

    const pausedRows = await tx.subscriptionDelivery.findMany({
      where: { subscriptionId, status: DeliveryStatus.PAUSED },
      orderBy: { deliveryDate: 'asc' },
    });
    if (pausedRows.length === 0) {
      const updated = await tx.subscription.update({
        where: { id: subscriptionId },
        data: { status: SubscriptionStatus.ACTIVE, pausedAt: null, pausedFrom: null },
      });
      return { subscription: updated, resumedDeliveries: 0, newEndDate: updated.endDate };
    }

    const tail = await tx.subscriptionDelivery.findFirst({
      where: { subscriptionId },
      orderBy: { deliveryDate: 'desc' },
      select: { deliveryDate: true },
    });
    if (!tail) throw new ApiError(409, 'No deliveries were found for this subscription.');

    const newDates = appendDeliveryDates(tail.deliveryDate, pausedRows.length);
    for (let i = 0; i < pausedRows.length; i++) {
      await tx.subscriptionDelivery.update({
        where: { id: pausedRows[i].id },
        data: { deliveryDate: newDates[i], status: DeliveryStatus.PLANNED },
      });
    }

    const updated = await tx.subscription.update({
      where: { id: subscriptionId },
      data: {
        status: SubscriptionStatus.ACTIVE,
        pausedAt: null,
        pausedFrom: null,
        endDate: newDates[newDates.length - 1],
      },
    });
    return { subscription: updated, resumedDeliveries: pausedRows.length, newEndDate: newDates[newDates.length - 1] };
  });

  await writeAudit({
    actorId: options.actorId,
    action: options.byAdmin ? 'SUBSCRIPTION_RESUMED_BY_ADMIN' : 'SUBSCRIPTION_RESUMED',
    entityType: 'Subscription',
    entityId: subscriptionId,
    metadata: { resumedDeliveries: result.resumedDeliveries, newEndDate: formatDisplayDate(result.newEndDate) },
    ipAddress: options.ipAddress,
  });

  if (result.resumedDeliveries > 0) {
    await notifyUser({
      userId: result.subscription.userId,
      type: 'SUBSCRIPTION_RESUMED',
      title: 'Subscription resumed',
      body: `Welcome back! ${result.resumedDeliveries} paused bowl${result.resumedDeliveries === 1 ? '' : 's'} moved to the end of your plan. Your new end date is ${formatDisplayDate(result.newEndDate)}.`,
      email: true,
    });
  }

  await publishEvent('subscription.updated', {
    audiences: ['admin', { userId: result.subscription.userId }],
    data: {
      subscriptionId,
      subscriptionNumber: result.subscription.subscriptionNumber,
      userId: result.subscription.userId,
      action: 'RESUMED',
      summary: `Subscription ${result.subscription.subscriptionNumber} resumed`,
      message: 'Your subscription is active again.',
    },
  });

  return result;
}

/**
 * Skip rule: only PLANNED future deliveries (strictly after today) can be
 * skipped. One replacement delivery is appended after the current last date,
 * so the customer still receives every paid bowl.
 */
export async function skipDelivery(
  subscriptionId: string,
  scheduleId: string,
  options: { actorId: string; userId: string; ipAddress?: string | null },
): Promise<{ replacementDate: Date; newEndDate: Date; subscriptionNumber: string }> {
  const today = todayInIST();
  const result = await prisma.$transaction(async (tx) => {
    await lockSubscriptionRow(tx, subscriptionId);
    const subscription = await tx.subscription.findUnique({ where: { id: subscriptionId } });
    if (!subscription) throw new ApiError(404, 'Subscription not found.');
    if (subscription.userId !== options.userId) throw new ApiError(403, 'You can only change your own deliveries.');
    if (subscription.status === 'PAUSED') throw new ApiError(409, 'Resume your subscription before skipping a delivery.');
    if (subscription.status !== 'ACTIVE') throw new ApiError(409, 'Only active subscriptions can skip a delivery.');

    const schedule = await tx.subscriptionDelivery.findFirst({ where: { id: scheduleId, subscriptionId } });
    if (!schedule) throw new ApiError(404, 'Delivery not found.');
    if (schedule.status !== DeliveryStatus.PLANNED) {
      throw new ApiError(409, 'This delivery is already in preparation or completed, so it cannot be skipped.');
    }
    if (!canChangePlannedDelivery(schedule.deliveryDate, today)) {
      throw new ApiError(409, "Deliveries can only be skipped at least one day before. Today's bowl is already in preparation.");
    }

    const changed = await tx.subscriptionDelivery.updateMany({
      where: { id: schedule.id, status: DeliveryStatus.PLANNED },
      data: { status: DeliveryStatus.SKIPPED },
    });
    if (changed.count === 0) throw new ApiError(409, 'This delivery can no longer be skipped.');

    const tail = await tx.subscriptionDelivery.findFirst({
      where: { subscriptionId },
      orderBy: { deliveryDate: 'desc' },
    });
    if (!tail) throw new ApiError(409, 'No deliveries were found for this subscription.');
    const replacement = appendDeliveryDates(tail.deliveryDate, 1)[0];
    const maxSequence = await tx.subscriptionDelivery.aggregate({
      where: { subscriptionId },
      _max: { sequence: true },
    });

    await tx.subscriptionDelivery.create({
      data: {
        subscriptionId,
        sequence: (maxSequence._max.sequence ?? 0) + 1,
        deliveryDate: replacement,
        status: DeliveryStatus.PLANNED,
      },
    });
    await tx.subscription.update({
      where: { id: subscriptionId },
      data: {
        deliveriesSkipped: { increment: 1 },
        endDate: replacement,
      },
    });

    return {
      skippedDate: schedule.deliveryDate,
      replacementDate: replacement,
      newEndDate: replacement,
      subscriptionNumber: subscription.subscriptionNumber,
    };
  });

  await writeAudit({
    actorId: options.actorId,
    action: 'DELIVERY_SKIPPED',
    entityType: 'Subscription',
    entityId: subscriptionId,
    metadata: {
      skippedDate: formatDisplayDate(result.skippedDate),
      replacementDate: formatDisplayDate(result.replacementDate),
    },
    ipAddress: options.ipAddress,
  });

  await notifyUser({
    userId: options.userId,
    type: 'DELIVERY_SKIPPED',
    title: 'Delivery skipped',
    body: `We skipped your bowl on ${formatDisplayDate(result.skippedDate)}. A replacement bowl is added on ${formatDisplayDate(result.replacementDate)} — your plan still includes every paid delivery.`,
    email: true,
  });

  await publishEvent('subscription.updated', {
    audiences: ['admin', { userId: options.userId }],
    data: {
      subscriptionId,
      subscriptionNumber: result.subscriptionNumber,
      userId: options.userId,
      action: 'DELIVERY_SKIPPED',
      summary: `Delivery skipped on ${formatDisplayDate(result.skippedDate)} · ${result.subscriptionNumber}`,
      message: `Delivery skipped on ${formatDisplayDate(result.skippedDate)}.`,
    },
  });

  return result;
}

export async function cancelSubscription(
  subscriptionId: string,
  options: { actorId: string; reason?: string | null; ipAddress?: string | null },
): Promise<Subscription> {
  const today = todayInIST();
  const result = await prisma.$transaction(async (tx) => {
    await lockSubscriptionRow(tx, subscriptionId);
    const subscription = await tx.subscription.findUnique({ where: { id: subscriptionId } });
    if (!subscription) throw new ApiError(404, 'Subscription not found.');
    if (subscription.status === 'CANCELLED') throw new ApiError(409, 'This subscription is already cancelled.');
    if (subscription.status === 'EXPIRED') throw new ApiError(409, 'Completed subscriptions cannot be cancelled.');

    await tx.subscriptionDelivery.updateMany({
      where: {
        subscriptionId,
        deliveryDate: { gte: today },
        status: { in: [DeliveryStatus.PLANNED, DeliveryStatus.PAUSED, DeliveryStatus.ORDER_GENERATED] },
      },
      data: { status: DeliveryStatus.CANCELLED },
    });
    await tx.order.updateMany({
      where: { subscriptionId, status: { in: UNFULFILLED_ORDER_STATUSES } },
      data: { status: OrderStatus.CANCELLED },
    });
    await tx.payment.updateMany({
      where: { subscriptionId, status: { in: ['CREATED', 'PENDING'] } },
      data: { status: 'FAILED', failureReason: 'Subscription cancelled before payment completed.' },
    });

    return tx.subscription.update({
      where: { id: subscriptionId },
      data: {
        status: SubscriptionStatus.CANCELLED,
        cancelledAt: new Date(),
        cancelReason: options.reason?.trim() || 'Cancelled by administrator',
        pausedAt: null,
        pausedFrom: null,
      },
    });
  });

  await writeAudit({
    actorId: options.actorId,
    action: 'SUBSCRIPTION_CANCELLED',
    entityType: 'Subscription',
    entityId: subscriptionId,
    metadata: { reason: result.cancelReason },
    ipAddress: options.ipAddress,
  });

  await notifyUser({
    userId: result.userId,
    type: 'SUBSCRIPTION_CANCELLED',
    title: 'Subscription cancelled',
    body: `Your subscription ${result.subscriptionNumber} has been cancelled. Future undelivered bowls will not be charged or delivered. Contact support if you have any questions.`,
    email: true,
  });

  await publishEvent('subscription.updated', {
    audiences: ['admin', { userId: result.userId }],
    data: {
      subscriptionId,
      subscriptionNumber: result.subscriptionNumber,
      userId: result.userId,
      action: 'CANCELLED',
      summary: `Subscription ${result.subscriptionNumber} cancelled`,
      message: 'Your subscription was cancelled.',
    },
  });

  return result;
}

/**
 * Marks active subscriptions as completed once no PLANNED or ORDER_GENERATED
 * deliveries remain. Called by the daily job after generation/expiry checks.
 */
export async function expireCompletedSubscriptions(today: Date): Promise<{ expired: number; expiringSoon: number }> {
  const active = await prisma.subscription.findMany({
    where: { status: SubscriptionStatus.ACTIVE },
    select: { id: true, userId: true, subscriptionNumber: true, endDate: true, plan: { select: { name: true } } },
  });

  let expired = 0;
  let expiringSoon = 0;

  for (const subscription of active) {
    const remaining = await prisma.subscriptionDelivery.count({
      where: { subscriptionId: subscription.id, status: { in: [DeliveryStatus.PLANNED, DeliveryStatus.ORDER_GENERATED] } },
    });
    if (remaining === 0) {
      const updated = await prisma.subscription.updateMany({
        where: { id: subscription.id, status: SubscriptionStatus.ACTIVE },
        data: { status: SubscriptionStatus.EXPIRED },
      });
      if (updated.count > 0) {
        expired++;
        await notifyUser({
          userId: subscription.userId,
          type: 'SUBSCRIPTION_EXPIRY',
          title: 'Your plan is complete',
          body: `Your ${subscription.plan.name} plan (${subscription.subscriptionNumber}) is now complete. We hope you enjoyed every bowl. Renew anytime to keep the freshness coming.`,
          email: true,
          dedupeKey: `expired:${subscription.id}`,
        });
      }
      continue;
    }

    // Remind two days before the scheduled end date (in-app + email).
    const endsInDays = Math.round((toDateOnly(subscription.endDate).getTime() - today.getTime()) / 86400000);
    if (endsInDays >= 0 && endsInDays <= 2) {
      expiringSoon++;
      await notifyUser({
        userId: subscription.userId,
        type: 'SUBSCRIPTION_EXPIRY',
        title: 'Your plan ends soon',
        body: `Your ${subscription.plan.name} plan ends on ${formatLongDate(subscription.endDate)}. Renew from your dashboard to keep your delivery slot.`,
        email: true,
        dedupeKey: `expiry-soon:${subscription.id}:${formatDisplayDate(subscription.endDate)}`,
      });
    }
  }

  return { expired, expiringSoon };
}

export function slotWindow(slot: 'MORNING' | 'EVENING'): string {
  return DELIVERY_WINDOWS[slot];
}
