import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import {
  ArrowLeft,
  Check,
  Clock,
  MapPin,
  Navigation,
  Phone,
  StickyNote,
  Truck,
} from 'lucide-react';
import { DeliveryStatusPanel } from '@/components/delivery-status-panel';
import { MiniMap } from '@/components/mini-map';
import { StatusBadge } from '@/components/ui';
import { requireRole } from '@/lib/auth';
import { googleMapsDirectionsUrl, googleMapsPinUrl } from '@/lib/address';
import { DELIVERY_WINDOWS } from '@/lib/constants';
import { prisma } from '@/lib/db';
import { fruitEmoji, quantityLabel } from '@/lib/format';
import { formatDisplayDate, formatTimeIST } from '@/lib/scheduling';

export const metadata: Metadata = { title: 'Delivery Detail' };
export const dynamic = 'force-dynamic';

const CHAIN = ['ASSIGNED', 'ACCEPTED', 'PICKED_UP', 'OUT_FOR_DELIVERY', 'DELIVERED'] as const;
const CHAIN_LABEL: Record<string, string> = {
  ASSIGNED: 'Assigned',
  ACCEPTED: 'Accepted',
  PICKED_UP: 'Picked up',
  OUT_FOR_DELIVERY: 'Out for delivery',
  DELIVERED: 'Delivered',
};

export default async function DeliveryOrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireRole('DELIVERY_BOY');
  const boy = await prisma.deliveryBoy.findUnique({ where: { userId: user.id } });
  if (!boy || !boy.isActive) redirect('/delivery/login');

  const { id } = await params;
  const order = await prisma.order.findFirst({
    where: { id, assignment: { deliveryBoyId: boy.id } },
    include: {
      items: { orderBy: { sortOrder: 'asc' } },
      assignment: { select: { assignedAt: true } },
    },
  });
  if (!order) notFound();

  const failed = order.status === 'FAILED';
  const currentIndex = failed ? -1 : CHAIN.indexOf(order.status as (typeof CHAIN)[number]);
  const directionsUrl = googleMapsDirectionsUrl(order.latitude, order.longitude);
  const timestamps: Array<{ label: string; at: Date | null }> = [
    { label: 'Assigned', at: order.assignedAt },
    { label: 'Accepted', at: order.acceptedAt },
    { label: 'Picked up', at: order.pickedUpAt },
    { label: 'Out for delivery', at: order.outForDeliveryAt },
    { label: 'Delivered', at: order.deliveredAt },
  ];

  return (
    <div className="mx-auto max-w-[720px] space-y-4">
      <div className="flex items-center justify-between gap-3">
        <Link href="/delivery" className="inline-flex items-center gap-1.5 text-xs font-extrabold text-forest-800">
          <ArrowLeft className="h-4 w-4" /> Today&apos;s route
        </Link>
        <span className="text-[11px] font-semibold text-muted">{order.orderNumber}</span>
      </div>

      {/* Customer */}
      <section className="rounded-3xl border border-line bg-white p-5 shadow-card">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-gold-600">Deliver to</p>
            <h1 className="mt-1 font-display text-3xl font-medium leading-tight text-forest-950">{order.customerName}</h1>
            <p className="mt-1 inline-flex items-center gap-1.5 text-xs font-semibold text-muted">
              <Clock className="h-3.5 w-3.5 text-gold-600" /> {formatDisplayDate(order.deliveryDate, { weekday: 'short' })} · {DELIVERY_WINDOWS[order.deliverySlot]}
            </p>
          </div>
          <StatusBadge status={order.status} />
        </div>

        <div className="mt-4 grid grid-cols-1 gap-2.5 min-[430px]:grid-cols-2">
          <a href={`tel:${order.customerPhone}`} className="btn-primary w-full !py-3">
            <Phone className="h-4 w-4" /> Call customer
          </a>
          <a href={directionsUrl} target="_blank" rel="noreferrer" className="btn-gold w-full !py-3">
            <Navigation className="h-4 w-4" /> Navigate
          </a>
        </div>
        <p className="mt-2 text-center text-[11px] text-muted">Customer phone: <span className="font-bold text-forest-900">{order.customerPhone}</span></p>
      </section>

      {/* Address and map */}
      <section className="rounded-3xl border border-line bg-white p-5 shadow-card">
        <h2 className="inline-flex items-center gap-2 font-display text-xl font-medium text-forest-950">
          <MapPin className="h-[18px] w-[18px] text-gold-600" /> Delivery address &amp; pin
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-forest-900">
          {order.houseFlat}{order.building ? `, ${order.building}` : ''}<br />
          {order.street}, {order.area}<br />
          {order.city}{order.pincode ? ` – ${order.pincode}` : ''}
        </p>
        {order.landmark && (
          <p className="mt-3 flex items-start gap-2 rounded-xl bg-gold-50 px-3.5 py-2.5 text-xs font-semibold leading-relaxed text-gold-700">
            <StickyNote className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {order.landmark}
          </p>
        )}
        <div className="mt-4">
          <MiniMap latitude={order.latitude} longitude={order.longitude} />
        </div>
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <span className="font-bold text-forest-800">Pin: {order.latitude.toFixed(6)}, {order.longitude.toFixed(6)}</span>
          <a href={googleMapsPinUrl(order.latitude, order.longitude)} target="_blank" rel="noreferrer" className="font-extrabold text-forest-700 underline underline-offset-2">
            Open pin in Google Maps
          </a>
        </div>
      </section>

      {/* Status chain */}
      <section className="rounded-3xl border border-line bg-white p-5 shadow-card">
        <h2 className="font-display text-xl font-medium text-forest-950">Delivery progress</h2>
        {failed ? (
          <div className="mt-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            <p className="font-extrabold">Failed delivery</p>
            {order.failureReason && <p className="mt-0.5 text-xs leading-relaxed">Reason: {order.failureReason}</p>}
          </div>
        ) : order.status === 'CANCELLED' ? (
          <div className="mt-3 rounded-2xl border border-line bg-stone-50 px-4 py-3 text-sm text-stone-600">This order was cancelled. No delivery is needed.</div>
        ) : (
          <ol className="mt-4 grid grid-cols-5 gap-1.5">
            {CHAIN.map((step, index) => {
              const reached = currentIndex >= index;
              const current = currentIndex === index;
              return (
                <li key={step} className="flex flex-col items-center text-center">
                  <span
                    className={`grid h-8 w-8 place-items-center rounded-full text-[11px] font-extrabold ring-2 ${
                      reached ? 'bg-forest-900 text-gold-300 ring-forest-900' : 'bg-white text-muted ring-line'
                    } ${current ? 'ring-offset-2 ring-offset-white' : ''}`}
                  >
                    {reached ? <Check className="h-4 w-4" /> : index + 1}
                  </span>
                  <span className={`mt-1.5 text-[9.5px] font-extrabold uppercase leading-tight tracking-[0.04em] ${reached ? 'text-forest-900' : 'text-muted'}`}>
                    {CHAIN_LABEL[step]}
                  </span>
                </li>
              );
            })}
          </ol>
        )}

        <div className="mt-4 border-t border-line pt-3">
          <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-[11px] sm:grid-cols-3">
            {timestamps.map((item) => (
              <div key={item.label} className="flex items-center justify-between gap-2">
                <dt className="text-muted">{item.label}</dt>
                <dd className="font-bold text-forest-900">{item.at ? formatTimeIST(item.at) : '—'}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* Status action */}
      <DeliveryStatusPanel orderId={order.id} status={order.status} />

      {/* Bowl contents */}
      <section className="rounded-3xl border border-line bg-white p-5 shadow-card">
        <h2 className="inline-flex items-center gap-2 font-display text-xl font-medium text-forest-950">
          <Truck className="h-[18px] w-[18px] text-gold-600" /> Bowl contents
        </h2>
        <p className="mt-0.5 text-[11px] text-muted">{order.menuTitle} · frozen snapshot for this order</p>
        <ul className="mt-3 space-y-2">
          {order.items.length === 0 ? (
            <li className="rounded-xl bg-forest-50/60 px-3.5 py-3 text-xs text-muted">No item snapshot for this order.</li>
          ) : (
            order.items.map((item) => (
              <li key={item.id} className="flex items-center gap-3 rounded-xl border border-line px-3.5 py-2.5">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-forest-50 text-base">{fruitEmoji(item.fruitName)}</span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-extrabold text-forest-950">{item.fruitName}</p>
                  {item.description && <p className="text-[11px] leading-snug text-muted">{item.description}</p>}
                </div>
                <span className="shrink-0 text-[11px] font-extrabold text-forest-700">{quantityLabel(item.quantity, item.unit)}</span>
              </li>
            ))
          )}
        </ul>
      </section>

      <Link href="/delivery/history" className="block text-center text-xs font-bold text-forest-700 hover:text-forest-900">View delivery history</Link>
    </div>
  );
}
