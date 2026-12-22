import { PaymentMethod } from '@prisma/client';
import { prisma } from '@/lib/db';
import { ApiError, apiSuccess, assertSameOrigin, handleApiError, readJson } from '@/lib/api';
import { writeAudit } from '@/lib/audit';
import { requireApiUser } from '@/lib/auth';
import {
  finalizePaymentSuccess,
  handlePaymentFailure,
  isDemoPaymentsEnabled,
  methodFromRazorpayPayment,
} from '@/lib/payments';
import {
  captureRazorpayPayment,
  fetchRazorpayPayment,
  razorpayCredentials,
  verifyPaymentSignature,
} from '@/lib/razorpay';
import { paymentVerifySchema } from '@/lib/validation';

export const runtime = 'nodejs';

/**
 * Called by the checkout UI after Razorpay reports success.
 * The backend independently verifies the HMAC signature, fetches the payment
 * from Razorpay, confirms the amount/order and only then activates the plan.
 * The Razorpay webhook is a second, independent path to the same finalizer.
 */
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireApiUser(['CUSTOMER']);
    const input = paymentVerifySchema.parse(await readJson(request));

    // ---- Local development simulator (never available in production) ----
    if (input.demoPaymentId) {
      if (!isDemoPaymentsEnabled()) throw new ApiError(403, 'Demo payments are disabled on this server.');
      const payment = await prisma.payment.findFirst({ where: { id: input.demoPaymentId, userId: user.id } });
      if (!payment) throw new ApiError(404, 'Payment not found.');
      if (payment.provider !== 'DEMO' || payment.method !== PaymentMethod.DEMO) {
        throw new ApiError(400, 'This payment is not a demo payment.');
      }

      if (input.outcome === 'FAILED') {
        await handlePaymentFailure(payment.id, { reason: 'Test payment declined in demo mode.' });
        return apiSuccess({ status: 'FAILED', message: 'Payment failed. No subscription was activated.' });
      }
      if (input.outcome !== 'SUCCESS') throw new ApiError(422, 'Choose a payment outcome.');

      const result = await finalizePaymentSuccess(payment.id, {
        method: PaymentMethod.DEMO,
        provider: 'DEMO',
        actorId: user.id,
      });
      return apiSuccess({
        status: 'SUCCESS',
        paymentId: result.paymentId,
        paymentNumber: result.paymentNumber,
        subscriptionId: result.subscriptionId,
        renewing: result.renewing,
        alreadyProcessed: result.alreadyProcessed,
      });
    }

    // ---- Real Razorpay verification ----
    if (!input.razorpayOrderId || !input.razorpayPaymentId || !input.razorpaySignature) {
      throw new ApiError(422, 'Razorpay order, payment and signature are required.');
    }
    if (!razorpayCredentials().configured) throw new ApiError(503, 'Razorpay is not configured on this server.');

    const payment = await prisma.payment.findUnique({ where: { razorpayOrderId: input.razorpayOrderId } });
    if (!payment || payment.userId !== user.id) throw new ApiError(404, 'Payment not found.');

    if (payment.status === 'SUCCESS') {
      return apiSuccess({
        status: 'SUCCESS',
        paymentId: payment.id,
        paymentNumber: payment.paymentNumber,
        subscriptionId: payment.subscriptionId,
        renewing: payment.purpose === 'RENEWAL',
        alreadyProcessed: true,
      });
    }

    const signatureValid = verifyPaymentSignature({
      orderId: input.razorpayOrderId,
      paymentId: input.razorpayPaymentId,
      signature: input.razorpaySignature,
    });
    if (!signatureValid) {
      await writeAudit({
        actorId: user.id,
        action: 'PAYMENT_SIGNATURE_MISMATCH',
        entityType: 'Payment',
        entityId: payment.id,
        metadata: { razorpayOrderId: input.razorpayOrderId, razorpayPaymentId: input.razorpayPaymentId },
      });
      throw new ApiError(400, 'Payment verification failed. If money was deducted, it will be reconciled automatically.');
    }

    const expectedAmountPaise = Math.round(Number(payment.amount) * 100);
    let rp = await fetchRazorpayPayment(input.razorpayPaymentId);
    if (rp.order_id !== input.razorpayOrderId) throw new ApiError(400, 'Payment does not belong to this order.');
    if (rp.amount !== expectedAmountPaise || rp.currency !== 'INR') {
      await writeAudit({
        actorId: user.id,
        action: 'PAYMENT_AMOUNT_MISMATCH',
        entityType: 'Payment',
        entityId: payment.id,
        metadata: { expectedAmountPaise, receivedAmount: rp.amount, currency: rp.currency },
      });
      throw new ApiError(400, 'Payment amount does not match the order.');
    }

    if (rp.status === 'authorized') {
      rp = await captureRazorpayPayment(rp.id, expectedAmountPaise, 'INR');
    }
    if (rp.status !== 'captured') {
      if (rp.status === 'failed') {
        await handlePaymentFailure(payment.id, {
          reason: rp.error_description || 'Payment failed at Razorpay.',
          razorpayOrderId: rp.order_id,
          razorpayPaymentId: rp.id,
        });
      }
      throw new ApiError(402, 'Payment is not captured yet. If money was deducted, your plan will activate automatically once Razorpay confirms it.');
    }

    const result = await finalizePaymentSuccess(payment.id, {
      method: methodFromRazorpayPayment(rp.method),
      provider: 'RAZORPAY',
      razorpayOrderId: rp.order_id,
      razorpayPaymentId: rp.id,
      razorpaySignature: input.razorpaySignature,
      actorId: user.id,
    });

    return apiSuccess({
      status: 'SUCCESS',
      paymentId: result.paymentId,
      paymentNumber: result.paymentNumber,
      subscriptionId: result.subscriptionId,
      renewing: result.renewing,
      alreadyProcessed: result.alreadyProcessed,
      needsManualRefund: result.needsManualRefund,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
