import type { Metadata } from 'next';
import Link from 'next/link';
import { CalendarDays, Clock, MapPin, Truck } from 'lucide-react';
import { EmptyState, PageHeader, StatusBadge } from '@/components/ui';
import { requireRole } from '@/lib/auth';
import { DELIVERY_WINDOWS } from '@/lib/constants';
import { prisma } from '@/lib/db';
import { formatINR, fruitEmoji, quantityLabel } from '@/lib/format';
import { formatDateTimeIST, formatDisplayDate, formatTimeIST } from '@/lib/scheduling';

export const metadata: Metadata = { title: 'Deliveries' };
export const dynamic = 'force-dynamic';

export default async function CustomerOrdersPage() {
  const user = await requireRole('CUSTOMER');
  const orders = await prisma.order.findMany({
    where: { customerId: user.id },
    include: {
      items: { orderBy: { sortOrder: 'asc' } },
      assignment: { include: { deliveryBoy: { include: { user: { select: { name: true, mobile: true } } } } } },
      subscription: { include: { plan: { select: { name: true, price: true } } } },
    },
    orderBy: [{ deliveryDate: 'desc' }, { createdAt: 'desc' }],
    take: 90,
  });

  return (
    <div className="mx-auto max-w-[1100px]">
      <PageHeader
        eyebrow="Deliveries"
        title="Your delivery history"
        description="Every bowl order, its frozen menu snapshot, delivery partner and live status."
        actions={<Link href="/customer/menu" className="btn-secondary"><CalendarDays className="h-4 w-4" /> Weekly menu</Link>}
      />

      {orders.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={Truck}
            title="No deliveries yet"
            description="Orders appear here once your active plan reaches a delivery day. Start or renew a plan to schedule bowls."
            action={<Link href="/customer/plans" className="btn-primary">View plans</Link>}
          />
        </div>
      ) : (
        <div className="space-y-4">
          {orders.map((order) => (
            <article key={order.id} className="card p-5 sm:p-6">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <p className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-gold-600">
                      {formatDisplayDate(order.deliveryDate, { weekday: 'long', day: 'numeric', month: 'long' })}
                    </p>
                    <StatusBadge status={order.status} />
                  </div>
                  <h2 className="mt-1 font-display text-xl font-medium text-forest-950">{order.menuTitle}</h2>
                  <p className="mt-1 text-[11px] font-semibold text-muted">
                    {order.orderNumber} · {order.subscription.plan.name} · {DELIVERY_WINDOWS[order.deliverySlot]}
                  </p>
                </div>
                <div className="text-left sm:text-right">
                  <p className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-muted">Plan value</p>
                  <p className="text-sm font-extrabold text-forest-950">{formatINR(order.subscription.plan.price)}</p>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap gap-2">
                {order.items.map((item) => (
                  <span key={item.id} className="inline-flex items-center gap-1.5 rounded-full border border-line bg-forest-50/60 px-3 py-1.5 text-xs font-semibold text-forest-900">
                    <span>{fruitEmoji(item.fruitName)}</span> {item.fruitName} · {quantityLabel(item.quantity, item.unit)}
                  </span>
                ))}
              </div>

              <div className="mt-4 grid gap-3 border-t border-line pt-4 text-xs sm:grid-cols-3">
                <div className="flex items-start gap-2">
                  <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold-600" />
                  <div>
                    <p className="font-extrabold text-forest-950">Delivery address</p>
                    <p className="mt-0.5 leading-relaxed text-muted">{order.addressLine}</p>
                    {order.landmark && <p className="mt-0.5 text-muted">Landmark: {order.landmark}</p>}
                  </div>
                </div>
                <div className="flex items-start gap-2">
                  <Truck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold-600" />
                  <div>
                    <p className="font-extrabold text-forest-950">Delivery partner</p>
                    {order.assignment ? (
                      <p className="mt-0.5 text-muted">{order.assignment.deliveryBoy.user.name} · {order.assignment.deliveryBoy.user.mobile}</p>
                    ) : (
                      <p className="mt-0.5 text-muted">{order.status === 'CANCELLED' ? 'Order cancelled' : 'Not assigned yet'}</p>
                    )}
                  </div>
                </div>
                <div className="flex items-start gap-2">
                  <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold-600" />
                  <div>
                    <p className="font-extrabold text-forest-950">Timeline</p>
                    <div className="mt-0.5 space-y-0.5 text-muted">
                      {order.acceptedAt && <p>Accepted {formatTimeIST(order.acceptedAt)}</p>}
                      {order.outForDeliveryAt && <p>Out for delivery {formatTimeIST(order.outForDeliveryAt)}</p>}
                      {order.deliveredAt && <p className="font-bold text-forest-700">Delivered {formatDateTimeIST(order.deliveredAt)}</p>}
                      {order.failedAt && <p className="text-red-600">Failed {formatTimeIST(order.failedAt)}{order.failureReason ? ` — ${order.failureReason}` : ''}</p>}
                      {!order.acceptedAt && !order.outForDeliveryAt && !order.deliveredAt && !order.failedAt && <p>Awaiting partner action</p>}
                    </div>
                  </div>
                </div>
              </div>
            </article>
          ))}
          {orders.length >= 90 && <p className="text-center text-xs text-muted">Showing the latest 90 deliveries.</p>}
        </div>
      )}
    </div>
  );
}
