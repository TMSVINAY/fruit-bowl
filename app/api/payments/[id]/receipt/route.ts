import { prisma } from '@/lib/db';
import { ApiError, handleApiError } from '@/lib/api';
import { requireApiUser } from '@/lib/auth';
import { PAYMENT_METHOD_LABEL } from '@/lib/constants';
import { buildReceiptPdf } from '@/lib/pdf';
import { formatDateTimeIST } from '@/lib/scheduling';
import { readPaymentMeta } from '@/lib/payments';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** PDF payment receipt. Customers can download only their own receipts; admins can download any. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireApiUser(['ADMIN', 'CUSTOMER']);
    const { id } = await params;
    const payment = await prisma.payment.findUnique({
      where: { id },
      include: {
        user: { select: { name: true, email: true, mobile: true } },
        plan: { select: { name: true } },
        subscription: { include: { plan: { select: { name: true } } } },
      },
    });
    if (!payment) throw new ApiError(404, 'Payment not found.');
    if (user.role === 'CUSTOMER' && payment.userId !== user.id) throw new ApiError(404, 'Payment not found.');
    if (payment.status !== 'SUCCESS') throw new ApiError(409, 'A receipt is available only for a successful payment.');

    const meta = readPaymentMeta(payment.meta);
    const buffer = await buildReceiptPdf({
      receiptNumber: payment.receiptNumber,
      paymentNumber: payment.paymentNumber,
      paidAt: formatDateTimeIST(payment.verifiedAt ?? payment.createdAt),
      customerName: payment.user.name,
      customerEmail: payment.user.email,
      customerMobile: payment.user.mobile,
      amount: Number(payment.amount),
      method: PAYMENT_METHOD_LABEL[payment.method ?? ''] ?? payment.method ?? 'Razorpay',
      planName: payment.plan?.name ?? payment.subscription?.plan.name ?? 'Fruit Bowl plan',
      purpose: payment.purpose === 'RENEWAL' ? 'Subscription renewal' : 'New subscription',
      subscriptionNumber: payment.subscription?.subscriptionNumber ?? null,
      razorpayPaymentId: payment.razorpayPaymentId,
      notes: meta.note ? `Recorded by Fruit Bowl team: ${meta.note}` : null,
    });

    return new Response(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${payment.receiptNumber}.pdf"`,
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
