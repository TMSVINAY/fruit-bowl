import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowRight, CheckCircle2, History, XCircle } from 'lucide-react';
import { PageHeader, StatusBadge } from '@/components/ui';
import { requireRole } from '@/lib/auth';
import { DELIVERY_WINDOWS } from '@/lib/constants';
import { prisma } from '@/lib/db';
import { formatDisplayDate, formatTimeIST } from '@/lib/scheduling';

export const metadata: Metadata = { title: 'Delivery History' };
export const dynamic = 'force-dynamic';

export default async function DeliveryHistoryPage() {
  const user = await requireRole('DELIVERY_BOY');
  const boy = await prisma.deliveryBoy.findUnique({ where: { userId: user.id } });
  if (!boy || !boy.isActive) redirect('/delivery/login');

  const orders = await prisma.order.findMany({
    where: { assignment: { deliveryBoyId: boy.id }, status: { in: ['DELIVERED', 'FAILED'] } },
    include: { items: { select: { fruitName: true }, orderBy: { sortOrder: 'asc' } } },
    orderBy: [{ deliveryDate: 'desc' }, { createdAt: 'desc' }],
    take: 60,
  });

  const delivered = orders.filter((order) => order.status === 'DELIVERED').length;
  const failed = orders.filter((order) => order.status === 'FAILED').length;

  return (
    <div className="mx-auto max-w-[860px]">
      <PageHeader
        eyebrow="History"
        title="Completed deliveries"
        description="Your delivered and failed orders. Tap an order to see the customer and address again."
      />

      <div className="mb-5 grid grid-cols-2 gap-3">
        <div className="rounded-2xl border border-line bg-white p-3.5 shadow-card">
          <p className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-muted">Delivered</p>
          <p className="mt-1 font-display text-2xl font-semibold text-forest-700">{delivered}</p>
        </div>
        <div className="rounded-2xl border border-line bg-white p-3.5 shadow-card">
          <p className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-muted">Failed</p>
          <p className="mt-1 font-display text-2xl font-semibold text-red-600">{failed}</p>
        </div>
      </div>

      {orders.length === 0 ? (
        <div className="rounded-3xl border border-line bg-white px-6 py-12 text-center shadow-card">
          <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-forest-50 text-forest-600"><History className="h-6 w-6" /></span>
          <h2 className="mt-4 font-display text-2xl font-medium text-forest-950">No completed deliveries yet</h2>
          <p className="mx-auto mt-1.5 max-w-sm text-sm text-muted">Delivered and failed orders will appear here after you update them from your route.</p>
          <Link href="/delivery" className="btn-primary btn-sm mt-5">Back to today&apos;s route</Link>
        </div>
      ) : (
        <div className="space-y-3">
          {orders.map((order) => (
            <Link
              key={order.id}
              href={`/delivery/orders/${order.id}`}
              className="block rounded-3xl border border-line bg-white p-4 shadow-card transition hover:border-forest-200"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-extrabold text-forest-950">{order.customerName}</p>
                  <p className="mt-0.5 text-[11px] font-semibold text-muted">
                    {formatDisplayDate(order.deliveryDate, { weekday: 'short', day: 'numeric', month: 'short' })} · {DELIVERY_WINDOWS[order.deliverySlot]} · {order.orderNumber}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-muted">{order.houseFlat}, {order.street}, {order.area} {order.pincode}</p>
                  <p className="mt-1 text-[11px] font-semibold text-forest-700">{order.items.map((item) => item.fruitName).join(' · ') || order.menuTitle}</p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-2">
                  <StatusBadge status={order.status} />
                  <ArrowRight className="h-4 w-4 text-muted" />
                </div>
              </div>
              <div className="mt-3 flex items-center gap-2 border-t border-line pt-3 text-[11px] font-semibold">
                {order.status === 'DELIVERED' ? (
                  <span className="inline-flex items-center gap-1.5 text-forest-700"><CheckCircle2 className="h-3.5 w-3.5" /> Delivered {order.deliveredAt ? formatTimeIST(order.deliveredAt) : ''}</span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-red-600"><XCircle className="h-3.5 w-3.5" /> Failed {order.failedAt ? formatTimeIST(order.failedAt) : ''}{order.failureReason ? ` — ${order.failureReason}` : ''}</span>
                )}
              </div>
            </Link>
          ))}
          {orders.length >= 60 && <p className="text-center text-[11px] text-muted">Showing your latest 60 completed deliveries.</p>}
        </div>
      )}
    </div>
  );
}
