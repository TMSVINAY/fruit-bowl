import crypto from 'node:crypto';
import {
  PaymentMethod,
  PaymentPurpose,
  PaymentStatus,
  Prisma,
  SubscriptionStatus,
  type SubscriptionPlan,
} from '@prisma/client';
import { prisma } from '@/lib/db';
import { ApiError } from '@/lib/api';
import { writeAudit } from '@/lib/audit';
import { notifyUser } from '@/lib/notifications';
import { publishEvent } from '@/lib/queue/events';
import { generateOrdersForDate } from '@/lib/orders';
import { BRAND } from '@/lib/constants';
import {
  formatDisplayDate,
  generateDeliveryDates,
  nextDeliveryDate,
  parseDateOnly,
  todayInIST,
} from '@/lib/scheduling';
import {
  BLOCKING_SUBSCRIPTION_STATUSES,
  activateSubscriptionInTx,
  lockSubscriptionRow,
  lockUserRow,
  makeSubscriptionNumber,
  renewSubscriptionInTx,
} from '@/lib/subscriptions';
import { createRazorpayOrder, razorpayCredentials } from '@/lib/razorpay';
import type { paymentCreateSchema } from '@/lib/validation';
import type { z } from 'zod';

type PaymentCreateInput = z.infer<typeof paymentCreateSchema>;

type PaymentMeta = {
  addressId?: string;
  deliverySlot?: 'MORNING' | 'EVENING';
  startDate?: string;
  planId?: string;
  note?: string;
  recordedBy?: string;
};

export function isDemoPaymentsEnabled(): boolean {
  return process.env.PAYMENTS_DEMO_MODE === 'true' && process.env.NODE_ENV !== 'production';
}

export function readPaymentMeta(meta: Prisma.JsonValue | null): PaymentMeta {
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) return {};
  return meta as PaymentMeta;
}

function randomRef(): string {
  return crypto.randomBytes(3).toString('hex').toUpperCase();
}

function makePaymentNumber(): string {
  return `FB-PAY-${Date.now().toString(36).toUpperCase()}-${randomRef()}`;
}

function makeReceiptNumber(): string {
  return `FB-RCPT-${Date.now().toString(36).toUpperCase()}-${randomRef()}`;
}

function methodFromRazorpay(method: string | null | undefined): PaymentMethod {
  switch ((method ?? '').toLowerCase()) {
    case 'upi':
      return PaymentMethod.UPI;
    case 'card':
      return PaymentMethod.CARD;
    case 'netbanking':
      return PaymentMethod.NETBANKING;
    case 'wallet':
      return PaymentMethod.WALLET;
    default:
      return PaymentMethod.RAZORPAY;
  }
}

export type CreatePaymentResult =
  | {
      mode: 'demo';
      paymentId: string;
      paymentNumber: string;
      amount: number;
      currency: 'INR';
      description: string;
      planName: string;
      renewing: boolean;
    }
  | {
      mode: 'razorpay';
      paymentId: string;
      paymentNumber: string;
      keyId: string;
      razorpayOrderId: string;
      amountPaise: number;
      currency: 'INR';
      name: string;
      description: string;
      prefill: { name: string; email?: string; contact: string };
      renewing: boolean;
    };

/**
 * Creates a server-priced payment intent. The browser never supplies the price.
 * The subscription is NOT activated here; only finalizePaymentSuccess (after
 * server-side signature + capture verification) can activate it.
 */
export async function createPaymentIntent(
  user: { id: string; name: string; email: string | null; mobile: string },
  input: PaymentCreateInput,
  ipAddress?: string | null,
): Promise<CreatePaymentResult> {
  const today = todayInIST();

  const address = await prisma.address.findFirst({ where: { id: input.addressId, userId: user.id } });
  if (!address) throw new ApiError(422, 'Choose a saved delivery address that belongs to your account.');

  let requestedStart = today;
  if (!input.renewal && input.startDate) {
    requestedStart = parseDateOnly(input.startDate);
    if (requestedStart.getTime() < today.getTime()) throw new ApiError(422, 'Start date cannot be in the past.');
    const maxStart = new Date(today.getTime() + 60 * 86400000);
    if (requestedStart.getTime() > maxStart.getTime()) throw new ApiError(422, 'Start date can be at most 60 days ahead.');
  }
  const startDate = nextDeliveryDate(requestedStart, true);

  const created = await prisma.$transaction(
    async (tx) => {
      await lockUserRow(tx, user.id);

      if (input.renewal) {
        if (!input.subscriptionId) throw new ApiError(422, 'Subscription is required for a renewal.');
        await lockSubscriptionRow(tx, input.subscriptionId);
        const subscription = await tx.subscription.findUnique({
          where: { id: input.subscriptionId },
          include: { plan: true },
        });
        if (!subscription || subscription.userId !== user.id) throw new ApiError(404, 'Subscription not found.');
        if (subscription.status === 'PENDING') throw new ApiError(409, 'Complete the first payment before renewing.');
        if (subscription.status === 'CANCELLED') {
          throw new ApiError(409, 'Cancelled subscriptions cannot be renewed. Please start a new subscription.');
        }
        if (input.planId !== subscription.planId) throw new ApiError(422, 'A renewal must use your current plan.');

        // A newer renewal checkout supersedes older unpaid attempts for the same plan.
        await tx.payment.updateMany({
          where: {
            userId: user.id,
            subscriptionId: subscription.id,
            purpose: PaymentPurpose.RENEWAL,
            status: { in: ['CREATED', 'PENDING'] },
          },
          data: { status: PaymentStatus.FAILED, failureReason: 'Replaced by a newer renewal checkout.' },
        });

        const payment = await tx.payment.create({
          data: {
            paymentNumber: makePaymentNumber(),
            receiptNumber: makeReceiptNumber(),
            userId: user.id,
            subscriptionId: subscription.id,
            planId: subscription.planId,
            purpose: PaymentPurpose.RENEWAL,
            amount: subscription.plan.price,
            status: PaymentStatus.CREATED,
            provider: 'PENDING',
            meta: {
              addressId: address.id,
              deliverySlot: input.deliverySlot,
              planId: subscription.planId,
            },
          },
        });
        return { payment, plan: subscription.plan, renewing: true };
      }

      const plan = await tx.subscriptionPlan.findUnique({ where: { id: input.planId } });
      if (!plan || !plan.isActive) throw new ApiError(422, 'This subscription plan is not available.');

      const existingBlocking = await tx.subscription.findFirst({
        where: { userId: user.id, status: { in: BLOCKING_SUBSCRIPTION_STATUSES } },
        select: { id: true, status: true, subscriptionNumber: true },
      });
      if (existingBlocking) {
        throw new ApiError(
          409,
          existingBlocking.status === 'PAUSED'
            ? 'You have a paused subscription. Resume it from My Subscription, or renew it, instead of starting a new plan.'
            : 'You already have an active subscription. Renew it from My Subscription instead of starting a new plan.',
        );
      }

      // Supersede unpaid new-subscription attempts from this customer.
      await tx.subscription.updateMany({
        where: { userId: user.id, status: SubscriptionStatus.PENDING },
        data: { status: SubscriptionStatus.CANCELLED, cancelledAt: new Date(), cancelReason: 'Replaced by a newer checkout.' },
      });
      await tx.payment.updateMany({
        where: { userId: user.id, purpose: PaymentPurpose.SUBSCRIPTION, status: { in: ['CREATED', 'PENDING'] } },
        data: { status: PaymentStatus.FAILED, failureReason: 'Replaced by a newer checkout attempt.' },
      });

      const previewDates = generateDeliveryDates(startDate, plan.deliveryDays);
      const subscription = await tx.subscription.create({
        data: {
          subscriptionNumber: makeSubscriptionNumber(),
          userId: user.id,
          planId: plan.id,
          addressId: address.id,
          status: SubscriptionStatus.PENDING,
          startDate: previewDates[0],
          endDate: previewDates[previewDates.length - 1],
          deliveryDaysTotal: plan.deliveryDays,
          deliverySlot: input.deliverySlot,
        },
      });
      const payment = await tx.payment.create({
        data: {
          paymentNumber: makePaymentNumber(),
          receiptNumber: makeReceiptNumber(),
          userId: user.id,
          subscriptionId: subscription.id,
          planId: plan.id,
          purpose: PaymentPurpose.SUBSCRIPTION,
          amount: plan.price,
          status: PaymentStatus.CREATED,
          provider: 'PENDING',
          meta: {
            addressId: address.id,
            deliverySlot: input.deliverySlot,
            startDate: previewDates[0].toISOString().slice(0, 10),
            planId: plan.id,
          },
        },
      });
      return { payment, plan, renewing: false };
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 15_000 },
  );

  const amount = Number(created.payment.amount);
  const description = `${created.plan.name}${created.renewing ? ' — renewal' : ''}`;

  await publishEvent('checkout.started', {
    audiences: ['admin', { userId: user.id }],
    data: {
      paymentId: created.payment.id,
      subscriptionId: created.payment.subscriptionId,
      planName: created.plan.name,
      amount,
      renewing: created.renewing,
      summary: `${user.name} started checkout · ${created.plan.name}`,
    },
  });

  if (isDemoPaymentsEnabled()) {
    const updated = await prisma.payment.update({
      where: { id: created.payment.id },
      data: { status: PaymentStatus.PENDING, provider: 'DEMO', method: PaymentMethod.DEMO },
    });
    await writeAudit({
      actorId: user.id,
      action: 'PAYMENT_INTENT_CREATED_DEMO',
      entityType: 'Payment',
      entityId: updated.id,
      metadata: { amount, plan: created.plan.name, renewing: created.renewing },
      ipAddress,
    });
    return {
      mode: 'demo',
      paymentId: updated.id,
      paymentNumber: updated.paymentNumber,
      amount,
      currency: 'INR',
      description,
      planName: created.plan.name,
      renewing: created.renewing,
    };
  }

  const { keyId, configured } = razorpayCredentials();
  if (!configured || !keyId) {
    await prisma.payment.update({
      where: { id: created.payment.id },
      data: { status: PaymentStatus.FAILED, failureReason: 'Online payments are not configured on this server.' },
    });
    throw new ApiError(503, 'Online payments are not configured yet. Please contact the store or try again later.');
  }

  try {
    const amountPaise = Math.round(amount * 100);
    const order = await createRazorpayOrder({
      amountPaise,
      receipt: created.payment.paymentNumber,
      notes: {
        paymentNumber: created.payment.paymentNumber,
        purpose: created.payment.purpose,
        plan: created.plan.name,
        subscription: created.renewing ? 'renewal' : 'new',
      },
    });
    await prisma.payment.update({
      where: { id: created.payment.id },
      data: { status: PaymentStatus.PENDING, provider: 'RAZORPAY', razorpayOrderId: order.id },
    });
    await writeAudit({
      actorId: user.id,
      action: 'PAYMENT_INTENT_CREATED',
      entityType: 'Payment',
      entityId: created.payment.id,
      metadata: { amount, plan: created.plan.name, renewing: created.renewing, razorpayOrderId: order.id },
      ipAddress,
    });
    return {
      mode: 'razorpay',
      paymentId: created.payment.id,
      paymentNumber: created.payment.paymentNumber,
      keyId,
      razorpayOrderId: order.id,
      amountPaise,
      currency: 'INR',
      name: BRAND.displayName,
      description,
      prefill: {
        name: user.name,
        ...(user.email ? { email: user.email } : {}),
        contact: user.mobile,
      },
      renewing: created.renewing,
    };
  } catch (error) {
    console.error('[payments] Razorpay order creation failed:', error);
    await prisma.payment.update({
      where: { id: created.payment.id },
      data: { status: PaymentStatus.FAILED, failureReason: 'Could not create Razorpay order.' },
    });
    throw new ApiError(502, 'Could not start Razorpay checkout. Please try again.');
  }
}

export type FinalizeSuccessResult = {
  alreadyProcessed: boolean;
  paymentId: string;
  paymentNumber: string;
  subscriptionId: string | null;
  subscriptionNumber: string | null;
  userId: string;
  amount: number;
  planName: string;
  renewing: boolean;
  needsManualRefund: boolean;
  endDate: string | null;
  startDate: string | null;
};

/**
 * Single source of truth for a successful payment. Called by BOTH the checkout
 * verification endpoint (after signature + capture checks) and the Razorpay
 * webhook (after webhook signature verification). Idempotent under row locks.
 */
export async function finalizePaymentSuccess(
  paymentId: string,
  verification: {
    method: PaymentMethod;
    provider?: string;
    razorpayOrderId?: string | null;
    razorpayPaymentId?: string | null;
    razorpaySignature?: string | null;
    actorId?: string | null;
  },
): Promise<FinalizeSuccessResult> {
  const result = await prisma.$transaction(
    async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM "Payment" WHERE id = ${paymentId} FOR UPDATE`;
      if (locked.length === 0) throw new ApiError(404, 'Payment not found.');

      const payment = await tx.payment.findUnique({
        where: { id: paymentId },
        include: { subscription: { include: { plan: true } } },
      });
      if (!payment) throw new ApiError(404, 'Payment not found.');
      if (!payment.subscriptionId || !payment.subscription) {
        throw new ApiError(500, 'Payment is not linked to a subscription.');
      }
      const subscriptionId = payment.subscriptionId;

      if (payment.status === PaymentStatus.SUCCESS) {
        const current = await tx.subscription.findUnique({ where: { id: subscriptionId }, include: { plan: true } });
        return {
          alreadyProcessed: true,
          paymentId: payment.id,
          paymentNumber: payment.paymentNumber,
          subscriptionId,
          subscriptionNumber: current?.subscriptionNumber ?? null,
          userId: payment.userId,
          amount: Number(payment.amount),
          planName: current?.plan.name ?? 'Fruit Bowl plan',
          renewing: payment.purpose === PaymentPurpose.RENEWAL,
          needsManualRefund: false,
          endDate: current ? current.endDate.toISOString().slice(0, 10) : null,
          startDate: current ? current.startDate.toISOString().slice(0, 10) : null,
        } satisfies FinalizeSuccessResult;
      }
      if (payment.status === PaymentStatus.REFUNDED) {
        throw new ApiError(409, 'This payment was already refunded.');
      }

      const meta = readPaymentMeta(payment.meta);
      const now = new Date();
      const today = todayInIST(now);
      let needsManualRefund = false;
      let renewing = false;

      if (payment.purpose === PaymentPurpose.SUBSCRIPTION) {
        const status = payment.subscription.status;
        if (status === SubscriptionStatus.CANCELLED || status === SubscriptionStatus.EXPIRED) {
          // Money was captured for a checkout that was replaced by a newer one.
          // Never lose the record: mark it paid and flag it for a manual refund.
          needsManualRefund = true;
        } else if (status === SubscriptionStatus.PENDING) {
          await activateSubscriptionInTx(tx, subscriptionId, { now });
        }
        // If already ACTIVE/PAUSED, the subscription is live; just record the payment.
      } else {
        await renewSubscriptionInTx(tx, subscriptionId, {
          now,
          addressId: meta.addressId ?? null,
          deliverySlot: meta.deliverySlot ?? null,
        });
        renewing = true;
      }

      await tx.payment.update({
        where: { id: payment.id },
        data: {
          status: PaymentStatus.SUCCESS,
          method: verification.method,
          provider: verification.provider ?? payment.provider,
          razorpayOrderId: verification.razorpayOrderId ?? payment.razorpayOrderId,
          razorpayPaymentId: verification.razorpayPaymentId ?? payment.razorpayPaymentId,
          razorpaySignature: verification.razorpaySignature ?? payment.razorpaySignature,
          verifiedAt: now,
          failureReason: null,
        },
      });

      await writeAudit(
        {
          actorId: verification.actorId ?? payment.userId,
          action: needsManualRefund ? 'PAYMENT_CAPTURED_NEEDS_REFUND' : 'PAYMENT_VERIFIED',
          entityType: 'Payment',
          entityId: payment.id,
          metadata: {
            amount: Number(payment.amount),
            purpose: payment.purpose,
            method: verification.method,
            subscriptionId,
            needsManualRefund,
          },
        },
        tx,
      );

      const current = await tx.subscription.findUnique({ where: { id: subscriptionId }, include: { plan: true } });
      if (!current) throw new ApiError(404, 'Subscription not found.');

      return {
        alreadyProcessed: false,
        paymentId: payment.id,
        paymentNumber: payment.paymentNumber,
        subscriptionId,
        subscriptionNumber: current.subscriptionNumber,
        userId: payment.userId,
        amount: Number(payment.amount),
        planName: current.plan.name,
        renewing,
        needsManualRefund,
        endDate: current.endDate.toISOString().slice(0, 10),
        startDate: current.startDate.toISOString().slice(0, 10),
      } satisfies FinalizeSuccessResult;
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 20_000 },
  );

  if (result.alreadyProcessed) return result;

  const amountText = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(result.amount);

  if (result.needsManualRefund) {
    await notifyUser({
      userId: result.userId,
      type: 'PAYMENT_CONFIRMED',
      title: 'Payment received for a replaced checkout',
      body: `We received ${amountText} (${result.paymentNumber}) for a checkout that was replaced before activation. Our team will contact you and refund this payment. No subscription was activated from this payment.`,
      sms: true,
      email: true,
      dedupeKey: `refund-needed:${result.paymentId}`,
    });
    await publishEvent('payment.confirmed', {
      audiences: ['admin', { userId: result.userId }],
      data: {
        paymentId: result.paymentId,
        paymentNumber: result.paymentNumber,
        subscriptionId: result.subscriptionId,
        subscriptionNumber: result.subscriptionNumber,
        userId: result.userId,
        amount: result.amount,
        planName: result.planName,
        renewing: result.renewing,
        needsManualRefund: true,
        summary: `Refund needed · ${amountText} (${result.paymentNumber})`,
        message: 'Payment received. Our team will contact you about a refund.',
      },
    });
    return result;
  }

  await notifyUser({
    userId: result.userId,
    type: 'PAYMENT_CONFIRMED',
    title: 'Payment confirmed',
    body: `We received ${amountText} for ${result.planName} (${result.paymentNumber}). Receipt: ${result.paymentNumber}.`,
    sms: true,
    email: true,
    dedupeKey: `payment-confirmed:${result.paymentId}`,
  });

  const endText = result.endDate ? formatDisplayDate(parseDateOnly(result.endDate)) : '';
  if (result.renewing) {
    await notifyUser({
      userId: result.userId,
      type: 'SUBSCRIPTION_RENEWED',
      title: 'Subscription renewed',
      body: `Your ${result.planName} plan (${result.subscriptionNumber}) has been renewed. Your deliveries now run until ${endText}.`,
      sms: true,
      email: true,
      dedupeKey: `renewed:${result.paymentId}`,
    });
  } else {
    await notifyUser({
      userId: result.userId,
      type: 'SUBSCRIPTION_ACTIVATED',
      title: 'Subscription activated',
      body: `Your ${result.planName} plan (${result.subscriptionNumber}) is active. Deliveries run Monday to Saturday until ${endText}. Sundays are never counted.`,
      sms: true,
      email: true,
      dedupeKey: `activated:${result.paymentId}`,
    });
  }

  await publishEvent('payment.confirmed', {
    audiences: ['admin', { userId: result.userId }],
    data: {
      paymentId: result.paymentId,
      paymentNumber: result.paymentNumber,
      subscriptionId: result.subscriptionId,
      subscriptionNumber: result.subscriptionNumber,
      userId: result.userId,
      amount: result.amount,
      planName: result.planName,
      renewing: result.renewing,
      needsManualRefund: false,
      summary: `Payment ${amountText} confirmed · ${result.planName} (${result.subscriptionNumber})`,
      message: result.renewing ? 'Payment confirmed. Your plan was renewed.' : 'Payment confirmed. Your plan is active.',
    },
  });

  // If the plan starts today and a valid menu is published, create today's order now.
  try {
    await generateOrdersForDate(todayInIST());
  } catch (error) {
    console.error('[payments] Order generation after payment failed (daily job will retry):', error);
  }

  return result;
}

export async function handlePaymentFailure(
  paymentId: string,
  input: { reason: string; razorpayOrderId?: string | null; razorpayPaymentId?: string | null },
): Promise<{ notified: boolean }> {
  const payment = await prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM "Payment" WHERE id = ${paymentId} FOR UPDATE`;
    if (locked.length === 0) throw new ApiError(404, 'Payment not found.');
    const current = await tx.payment.findUnique({ where: { id: paymentId } });
    if (!current) throw new ApiError(404, 'Payment not found.');
    if (current.status === PaymentStatus.SUCCESS || current.status === PaymentStatus.REFUNDED) return null;

    return tx.payment.update({
      where: { id: paymentId },
      data: {
        status: PaymentStatus.FAILED,
        failureReason: input.reason.slice(0, 300),
        razorpayOrderId: input.razorpayOrderId ?? current.razorpayOrderId,
        razorpayPaymentId: input.razorpayPaymentId ?? current.razorpayPaymentId,
      },
    });
  });

  if (!payment) return { notified: false };

  await writeAudit({
    actorId: payment.userId,
    action: 'PAYMENT_FAILED',
    entityType: 'Payment',
    entityId: payment.id,
    metadata: { reason: payment.failureReason, amount: Number(payment.amount) },
  });
  await notifyUser({
    userId: payment.userId,
    type: 'PAYMENT_FAILED',
    title: 'Payment did not go through',
    body: `Your payment of ₹${Number(payment.amount).toFixed(0)} (${payment.paymentNumber}) failed. No subscription was activated and no money was captured. You can try again from checkout.`,
    dedupeKey: `payment-failed:${payment.id}`,
  });
  await publishEvent('payment.failed', {
    audiences: ['admin', { userId: payment.userId }],
    data: {
      paymentId: payment.id,
      paymentNumber: payment.paymentNumber,
      userId: payment.userId,
      amount: Number(payment.amount),
      summary: `Payment failed · ${payment.paymentNumber}`,
    },
  });
  return { notified: true };
}

export function methodFromRazorpayPayment(method: string | null | undefined): PaymentMethod {
  return methodFromRazorpay(method);
}

// ---------------------------------------------------------------------------
// Admin offline payments (cash / bank transfer collected outside Razorpay)
// ---------------------------------------------------------------------------

export async function adminOfflineActivate(
  subscriptionId: string,
  adminId: string,
  note: string | null | undefined,
  ipAddress?: string | null,
): Promise<{ paymentId: string; subscriptionId: string }> {
  const result = await prisma.$transaction(async (tx) => {
    await lockSubscriptionRow(tx, subscriptionId);
    const subscription = await tx.subscription.findUnique({
      where: { id: subscriptionId },
      include: { plan: true },
    });
    if (!subscription) throw new ApiError(404, 'Subscription not found.');
    if (subscription.status !== SubscriptionStatus.PENDING) {
      throw new ApiError(409, 'Only a pending-payment subscription can be activated with an offline payment.');
    }

    const activated = await activateSubscriptionInTx(tx, subscriptionId);
    const payment = await tx.payment.create({
      data: {
        paymentNumber: makePaymentNumber(),
        receiptNumber: makeReceiptNumber(),
        userId: subscription.userId,
        subscriptionId,
        planId: subscription.planId,
        purpose: PaymentPurpose.SUBSCRIPTION,
        amount: subscription.plan.price,
        status: PaymentStatus.SUCCESS,
        method: PaymentMethod.OFFLINE,
        provider: 'OFFLINE',
        verifiedAt: new Date(),
        meta: { note: note ?? null, recordedBy: adminId },
      },
    });
    await writeAudit(
      {
        actorId: adminId,
        action: 'OFFLINE_PAYMENT_RECORDED_AND_ACTIVATED',
        entityType: 'Subscription',
        entityId: subscriptionId,
        metadata: { paymentId: payment.id, amount: Number(subscription.plan.price), note: note ?? null },
        ipAddress,
      },
      tx,
    );
    return { paymentId: payment.id, subscription: activated, planName: subscription.plan.name, amount: Number(subscription.plan.price) };
  });

  await notifyUser({
    userId: result.subscription.userId,
    type: 'SUBSCRIPTION_ACTIVATED',
    title: 'Subscription activated',
    body: `Your ${result.planName} plan (${result.subscription.subscriptionNumber}) is active. An offline payment of ₹${result.amount.toFixed(0)} (${result.paymentId}) was recorded by our team. Deliveries run Monday to Saturday until ${formatDisplayDate(result.subscription.endDate)}.`,
    sms: false,
    email: true,
    dedupeKey: `activated-offline:${result.paymentId}`,
  });

  await publishEvent('payment.confirmed', {
    audiences: ['admin', { userId: result.subscription.userId }],
    data: {
      paymentId: result.paymentId,
      subscriptionId: result.subscription.id,
      subscriptionNumber: result.subscription.subscriptionNumber,
      userId: result.subscription.userId,
      amount: result.amount,
      planName: result.planName,
      renewing: false,
      summary: `Offline payment recorded · ${result.planName} (${result.subscription.subscriptionNumber})`,
      message: 'Offline payment recorded. Your plan is active.',
    },
  });

  try {
    await generateOrdersForDate(todayInIST());
  } catch (error) {
    console.error('[payments] Order generation after offline activation failed:', error);
  }

  return { paymentId: result.paymentId, subscriptionId: result.subscription.id };
}

export async function adminOfflineRenew(
  subscriptionId: string,
  adminId: string,
  note: string | null | undefined,
  ipAddress?: string | null,
): Promise<{ paymentId: string; subscriptionId: string; endDate: Date }> {
  const result = await prisma.$transaction(async (tx) => {
    await lockSubscriptionRow(tx, subscriptionId);
    const subscription = await tx.subscription.findUnique({
      where: { id: subscriptionId },
      include: { plan: true },
    });
    if (!subscription) throw new ApiError(404, 'Subscription not found.');
    if (subscription.status === SubscriptionStatus.PENDING) {
      throw new ApiError(409, 'Activate this subscription before renewing it.');
    }
    if (subscription.status === SubscriptionStatus.CANCELLED) {
      throw new ApiError(409, 'Cancelled subscriptions cannot be renewed.');
    }

    const renewed = await renewSubscriptionInTx(tx, subscriptionId);
    const payment = await tx.payment.create({
      data: {
        paymentNumber: makePaymentNumber(),
        receiptNumber: makeReceiptNumber(),
        userId: subscription.userId,
        subscriptionId,
        planId: subscription.planId,
        purpose: PaymentPurpose.RENEWAL,
        amount: subscription.plan.price,
        status: PaymentStatus.SUCCESS,
        method: PaymentMethod.OFFLINE,
        provider: 'OFFLINE',
        verifiedAt: new Date(),
        meta: { note: note ?? null, recordedBy: adminId },
      },
    });
    await writeAudit(
      {
        actorId: adminId,
        action: 'OFFLINE_RENEWAL_RECORDED',
        entityType: 'Subscription',
        entityId: subscriptionId,
        metadata: { paymentId: payment.id, amount: Number(subscription.plan.price), note: note ?? null },
        ipAddress,
      },
      tx,
    );
    return { paymentId: payment.id, subscription: renewed, planName: subscription.plan.name };
  });

  await notifyUser({
    userId: result.subscription.userId,
    type: 'SUBSCRIPTION_RENEWED',
    title: 'Subscription renewed',
    body: `Your ${result.planName} plan (${result.subscription.subscriptionNumber}) has been renewed. Your deliveries now run until ${formatDisplayDate(result.subscription.endDate)}.`,
    sms: false,
    email: true,
    dedupeKey: `renewed-offline:${result.paymentId}`,
  });

  await publishEvent('payment.confirmed', {
    audiences: ['admin', { userId: result.subscription.userId }],
    data: {
      paymentId: result.paymentId,
      subscriptionId: result.subscription.id,
      subscriptionNumber: result.subscription.subscriptionNumber,
      userId: result.subscription.userId,
      planName: result.planName,
      renewing: true,
      summary: `Offline renewal recorded · ${result.planName} (${result.subscription.subscriptionNumber})`,
      message: 'Offline renewal recorded. Your plan was renewed.',
    },
  });

  return { paymentId: result.paymentId, subscriptionId: result.subscription.id, endDate: result.subscription.endDate };
}

export type { SubscriptionPlan };
