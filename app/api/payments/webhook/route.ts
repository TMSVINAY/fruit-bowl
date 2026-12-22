import { PaymentMethod } from '@prisma/client';
import { prisma } from '@/lib/db';
import { ApiError, apiError, apiSuccess } from '@/lib/api';
import { writeAudit } from '@/lib/audit';
import {
  finalizePaymentSuccess,
  handlePaymentFailure,
  methodFromRazorpayPayment,
} from '@/lib/payments';
import { verifyWebhookSignature } from '@/lib/razorpay';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type WebhookEntity = {
  id?: string;
  order_id?: string | null;
  amount?: number;
  currency?: string;
  status?: string;
  method?: string;
  error_description?: string;
};

/**
 * Razorpay webhook endpoint.
 * Configure in Razorpay Dashboard -> Settings -> Webhooks:
 *   URL:    https://<your-domain>/api/payments/webhook
 *   Events: payment.captured, payment.failed, order.paid
 * The raw request body is verified with RAZORPAY_WEBHOOK_SECRET before any
 * processing. This endpoint never trusts the client.
 */
export async function POST(request: Request) {
  const rawBody = await request.text();
  const signature = request.headers.get('x-razorpay-signature');
  if (!verifyWebhookSignature(rawBody, signature)) {
    return apiError('Invalid webhook signature.', 400);
  }

  let event: { id?: string; event?: string; payload?: { payment?: { entity?: WebhookEntity } } };
  try {
    event = JSON.parse(rawBody);
  } catch {
    return apiError('Invalid webhook payload.', 400);
  }

  const eventId = event.id ?? null;
  const eventName = event.event ?? 'unknown';
  const entity = event.payload?.payment?.entity;
  if (!entity) return apiSuccess({ received: true, ignored: true });

  try {
    if (eventName === 'payment.captured' || eventName === 'order.paid') {
      const payment = await prisma.payment.findFirst({
        where: {
          OR: [
            ...(entity.id ? [{ razorpayPaymentId: entity.id }] : []),
            ...(entity.order_id ? [{ razorpayOrderId: entity.order_id }] : []),
          ],
        },
      });
      if (!payment) {
        await writeAudit({
          action: 'WEBHOOK_PAYMENT_NOT_FOUND',
          entityType: 'RazorpayWebhook',
          entityId: eventId,
          metadata: { eventName, razorpayOrderId: entity.order_id ?? null, razorpayPaymentId: entity.id ?? null },
        });
        return apiSuccess({ received: true, ignored: true });
      }

      const expectedAmountPaise = Math.round(Number(payment.amount) * 100);
      if (entity.amount !== expectedAmountPaise || (entity.currency && entity.currency !== 'INR')) {
        await writeAudit({
          action: 'WEBHOOK_AMOUNT_MISMATCH',
          entityType: 'Payment',
          entityId: payment.id,
          metadata: { eventId, eventName, expectedAmountPaise, receivedAmount: entity.amount ?? null },
        });
        return apiSuccess({ received: true, ignored: true });
      }

      await finalizePaymentSuccess(payment.id, {
        method: methodFromRazorpayPayment(entity.method),
        provider: 'RAZORPAY',
        razorpayOrderId: entity.order_id ?? payment.razorpayOrderId,
        razorpayPaymentId: entity.id ?? payment.razorpayPaymentId,
        razorpaySignature: null,
        actorId: null,
      });
      await writeAudit({
        action: 'RAZORPAY_WEBHOOK_PROCESSED',
        entityType: 'RazorpayWebhook',
        entityId: eventId,
        metadata: { eventName, paymentId: payment.id },
      });
      return apiSuccess({ received: true, processed: true });
    }

    if (eventName === 'payment.failed') {
      const payment = await prisma.payment.findFirst({
        where: {
          OR: [
            ...(entity.id ? [{ razorpayPaymentId: entity.id }] : []),
            ...(entity.order_id ? [{ razorpayOrderId: entity.order_id }] : []),
          ],
        },
      });
      if (payment) {
        await handlePaymentFailure(payment.id, {
          reason: entity.error_description || 'Payment failed at Razorpay (webhook).',
          razorpayOrderId: entity.order_id ?? null,
          razorpayPaymentId: entity.id ?? null,
        });
      }
      return apiSuccess({ received: true, processed: Boolean(payment) });
    }

    return apiSuccess({ received: true, ignored: true });
  } catch (error) {
    if (error instanceof ApiError && error.status < 500) {
      return apiSuccess({ received: true, ignored: true, reason: error.message });
    }
    console.error('[razorpay-webhook] Processing failed; Razorpay will retry:', error);
    return apiError('Webhook processing failed. Please retry.', 500);
  }
}
