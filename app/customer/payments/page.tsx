import type { Metadata } from 'next';
import Link from 'next/link';
import { Download, ReceiptText, ShieldCheck } from 'lucide-react';
import { EmptyState, PageHeader, StatusBadge } from '@/components/ui';
import { requireRole } from '@/lib/auth';
import { PAYMENT_METHOD_LABEL } from '@/lib/constants';
import { prisma } from '@/lib/db';
import { formatINR } from '@/lib/format';
import { formatDateTimeIST } from '@/lib/scheduling';

export const metadata: Metadata = { title: 'Payments' };
export const dynamic = 'force-dynamic';

export default async function CustomerPaymentsPage() {
  const user = await requireRole('CUSTOMER');
  const payments = await prisma.payment.findMany({
    where: { userId: user.id },
    include: {
      plan: { select: { name: true } },
      subscription: { include: { plan: { select: { name: true } } } },
    },
    orderBy: { createdAt: 'desc' },
    take: 80,
  });

  const paid = payments.filter((payment) => payment.status === 'SUCCESS');
  const totalPaid = paid.reduce((sum, payment) => sum + Number(payment.amount), 0);

  return (
    <div className="mx-auto max-w-[1100px]">
      <PageHeader
        eyebrow="Payments"
        title="Payments & receipts"
        description="Every verified payment with its receipt. A plan is activated only after the payment is confirmed by our server."
        actions={<Link href="/customer/plans" className="btn-primary">View plans</Link>}
      />

      {payments.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={ReceiptText}
            title="No payments yet"
            description="When you start or renew a plan, your payments and receipts will appear here."
            action={<Link href="/customer/plans" className="btn-primary">Explore plans</Link>}
          />
        </div>
      ) : (
        <>
          <div className="mb-5 grid gap-3 sm:grid-cols-3">
            <div className="card p-4">
              <p className="text-[10px] font-extrabold uppercase tracking-[0.13em] text-muted">Total paid</p>
              <p className="mt-1 font-display text-2xl font-semibold text-forest-950">{formatINR(totalPaid)}</p>
            </div>
            <div className="card p-4">
              <p className="text-[10px] font-extrabold uppercase tracking-[0.13em] text-muted">Successful payments</p>
              <p className="mt-1 font-display text-2xl font-semibold text-forest-950">{paid.length}</p>
            </div>
            <div className="card p-4">
              <p className="text-[10px] font-extrabold uppercase tracking-[0.13em] text-muted">Receipts ready</p>
              <p className="mt-1 font-display text-2xl font-semibold text-forest-950">{paid.length}</p>
            </div>
          </div>

          <div className="table-shell overflow-x-auto">
            <table className="w-full min-w-[860px]">
              <thead className="bg-forest-50/60">
                <tr className="border-b border-line">
                  <th className="th">Date (IST)</th>
                  <th className="th">Payment / receipt</th>
                  <th className="th">Plan</th>
                  <th className="th">Purpose</th>
                  <th className="th">Method</th>
                  <th className="th">Amount</th>
                  <th className="th">Status</th>
                  <th className="th text-right">Receipt</th>
                </tr>
              </thead>
              <tbody>
                {payments.map((payment) => (
                  <tr key={payment.id} className="border-b border-line last:border-b-0">
                    <td className="td !py-3.5 text-xs text-muted">{formatDateTimeIST(payment.verifiedAt ?? payment.createdAt)}</td>
                    <td className="td !py-3.5">
                      <p className="text-xs font-extrabold text-forest-950">{payment.receiptNumber}</p>
                      <p className="mt-0.5 text-[10px] text-muted">{payment.paymentNumber}</p>
                    </td>
                    <td className="td !py-3.5 text-xs font-bold">{payment.plan?.name ?? payment.subscription?.plan.name ?? 'Fruit Bowl plan'}</td>
                    <td className="td !py-3.5 text-xs">{payment.purpose === 'RENEWAL' ? 'Renewal' : 'New subscription'}</td>
                    <td className="td !py-3.5 text-xs">{PAYMENT_METHOD_LABEL[payment.method ?? ''] ?? payment.method ?? '—'}</td>
                    <td className="td !py-3.5 text-sm font-extrabold">{formatINR(payment.amount)}</td>
                    <td className="td !py-3.5">
                      <StatusBadge status={payment.status} />
                      {payment.status === 'FAILED' && payment.failureReason && (
                        <p className="mt-1 max-w-[200px] text-[10px] leading-relaxed text-red-600">{payment.failureReason}</p>
                      )}
                    </td>
                    <td className="td !py-3.5 text-right">
                      {payment.status === 'SUCCESS' ? (
                        <a href={`/api/payments/${payment.id}/receipt`} className="btn-secondary btn-sm" target="_blank" rel="noreferrer">
                          <Download className="h-3.5 w-3.5" /> PDF
                        </a>
                      ) : (
                        <span className="text-[11px] text-muted">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <p className="mt-4 flex items-start gap-2 text-[11px] leading-relaxed text-muted">
            <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-forest-600" />
            Payments are processed by Razorpay and verified on our server with a secure signature check. If you see a failed payment but money was deducted, it is reconciled automatically and our team will contact you.
          </p>
        </>
      )}
    </div>
  );
}
