import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import {
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  Clock,
  MapPin,
  PackageCheck,
  Phone,
  Sun,
  Truck,
} from 'lucide-react';
import { PageHeader, StatusBadge } from '@/components/ui';
import { requireRole } from '@/lib/auth';
import { DELIVERY_WINDOWS } from '@/lib/constants';
import { prisma } from '@/lib/db';
import { googleMapsDirectionsUrl } from '@/lib/address';
import { formatDisplayDate, formatTimeIST, isSunday, todayInIST } from '@/lib/scheduling';

export const metadata: Metadata = { title: 'Today’s Deliveries' };
export const dynamic = 'force-dynamic';

export default async function DeliveryTodayPage() {
  const user = await requireRole('DELIVERY_BOY');
  const boy = await prisma.deliveryBoy.findUnique({ where: { userId: user.id } });
  if (!boy || !boy.isActive) redirect('/delivery/login');

  const today = todayInIST();
  const sunday = isSunday(today);

  const orders = await prisma.order.findMany({
    where: { deliveryDate: today, assignment: { deliveryBoyId: boy.id } },
    include: {
      items: { orderBy: { sortOrder: 'asc' }, select: { id: true, fruitName: true } },
    },
    orderBy: [{ deliverySlot: 'asc' }, { createdAt: 'asc' }],
  });

  const active = orders.filter((order) => !['DELIVERED', 'FAILED', 'CANCELLED'].includes(order.status));
  const done = orders.filter((order) => order.status === 'DELIVERED');
  const failed = orders.filter((order) => order.status === 'FAILED');
  const nextOrder = active.find((order) => order.status === 'OUT_FOR_DELIVERY') ?? active[0] ?? null;

  return (
    <div className="mx-auto max-w-[860px]">
      <PageHeader
        eyebrow={`${formatDisplayDate(today, { weekday: 'long' })} · ${boy.areas.slice(0, 2).join(', ') || 'Delivery partner'}`}
        title={`Today’s route, ${user.name.split(' ')[0]}`}
        description="Only orders assigned to you appear here. Update each status as you go so the customer knows where their bowl is."
      />

      {sunday && (
        <div className="mb-5 flex items-start gap-3 rounded-2xl border border-gold-200 bg-gold-50 px-4 py-3.5 text-sm text-gold-700">
          <Sun className="mt-0.5 h-5 w-5 shrink-0 text-gold-600" />
          <div>
            <p className="font-extrabold">Sunday is a rest day.</p>
            <p className="mt-0.5 text-xs leading-relaxed text-gold-700/85">There are no deliveries today. Enjoy your day off — your next route starts Monday.</p>
          </div>
        </div>
      )}

      {/* Summary */}
      <div className="mb-5 grid grid-cols-3 gap-2.5 sm:gap-3">
        <div className="min-w-0 rounded-2xl border border-line bg-white p-3 shadow-card sm:p-3.5">
          <p className="text-[9.5px] font-extrabold uppercase tracking-[0.04em] text-muted sm:text-[10px] sm:tracking-[0.12em]">Today&apos;s total</p>
          <p className="mt-1 font-display text-2xl font-semibold text-forest-950">{orders.length}</p>
        </div>
        <div className="min-w-0 rounded-2xl border border-line bg-white p-3 shadow-card sm:p-3.5">
          <p className="text-[9.5px] font-extrabold uppercase tracking-[0.04em] text-muted sm:text-[10px] sm:tracking-[0.12em]">Pending</p>
          <p className="mt-1 font-display text-2xl font-semibold text-amber-700">{active.length}</p>
        </div>
        <div className="min-w-0 rounded-2xl border border-line bg-white p-3 shadow-card sm:p-3.5">
          <p className="text-[9.5px] font-extrabold uppercase tracking-[0.04em] text-muted sm:text-[10px] sm:tracking-[0.12em]">Delivered</p>
          <p className="mt-1 font-display text-2xl font-semibold text-forest-700">{done.length}</p>
        </div>
      </div>

      {nextOrder && (
        <div className="mb-5 rounded-3xl bg-forest-950 p-5 text-white">
          <p className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-gold-300">Next stop</p>
          <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="font-display text-2xl font-medium leading-tight text-white">{nextOrder.customerName}</p>
              <p className="mt-1 inline-flex items-center gap-1.5 text-xs font-semibold text-forest-100/75">
                <MapPin className="h-3.5 w-3.5 text-gold-300" /> {nextOrder.houseFlat}, {nextOrder.area} · {nextOrder.pincode}
              </p>
              <p className="mt-1 inline-flex items-center gap-1.5 text-xs font-semibold text-forest-100/75">
                <Clock className="h-3.5 w-3.5 text-gold-300" /> {DELIVERY_WINDOWS[nextOrder.deliverySlot]}
              </p>
            </div>
            <StatusBadge status={nextOrder.status} className="!bg-white/10 !text-white !ring-white/20" />
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link href={`/delivery/orders/${nextOrder.id}`} className="btn-gold btn-sm">
              Open delivery <ArrowRight className="h-3.5 w-3.5" />
            </Link>
            <a href={`tel:${nextOrder.customerPhone}`} className="btn btn-sm border border-white/20 bg-white/[0.06] text-white hover:bg-white/[0.12]">
              <Phone className="h-3.5 w-3.5" /> Call
            </a>
            <a href={googleMapsDirectionsUrl(nextOrder.latitude, nextOrder.longitude)} target="_blank" rel="noreferrer" className="btn btn-sm border border-white/20 bg-white/[0.06] text-white hover:bg-white/[0.12]">
              <MapPin className="h-3.5 w-3.5" /> Navigate
            </a>
          </div>
        </div>
      )}

      {orders.length === 0 ? (
        <div className="rounded-3xl border border-line bg-white px-6 py-12 text-center shadow-card">
          <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-forest-50 text-forest-600">
            {sunday ? <Sun className="h-6 w-6" /> : <PackageCheck className="h-6 w-6" />}
          </span>
          <h2 className="mt-4 font-display text-2xl font-medium text-forest-950">{sunday ? 'No deliveries on Sunday' : 'No deliveries assigned today'}</h2>
          <p className="mx-auto mt-1.5 max-w-sm text-sm leading-relaxed text-muted">
            {sunday
              ? 'Rest well. New assignments appear on Monday morning.'
              : 'When the Fruit Bowl team assigns an order to you, it appears here with the address, map pin and customer phone number.'}
          </p>
          <Link href="/delivery/history" className="btn-secondary btn-sm mt-5"><CalendarDays className="h-3.5 w-3.5" /> View history</Link>
        </div>
      ) : (
        <div className="space-y-3">
          {[...active, ...failed, ...done].map((order) => (
            <Link
              key={order.id}
              href={`/delivery/orders/${order.id}`}
              className="block rounded-3xl border border-line bg-white p-4 shadow-card transition hover:-translate-y-0.5 hover:border-forest-200 sm:p-5"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-extrabold text-forest-950">{order.customerName}</p>
                    <span className="rounded-full bg-forest-50 px-2 py-0.5 text-[10px] font-extrabold text-forest-700">{DELIVERY_WINDOWS[order.deliverySlot]}</span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-muted">{order.houseFlat}{order.building ? `, ${order.building}` : ''}, {order.street}, {order.area} {order.pincode}</p>
                  <p className="mt-1.5 text-[11px] font-semibold text-forest-700">
                    {order.items.map((item) => item.fruitName).join(' · ') || order.menuTitle}
                  </p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-2">
                  <StatusBadge status={order.status} />
                  <ArrowRight className="h-4 w-4 text-muted" />
                </div>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line pt-3 text-[11px] font-semibold text-muted">
                <span>{order.orderNumber}</span>
                {order.deliveredAt && <span className="inline-flex items-center gap-1 text-forest-700"><CheckCircle2 className="h-3.5 w-3.5" /> Delivered {formatTimeIST(order.deliveredAt)}</span>}
                {order.status === 'FAILED' && order.failureReason && <span className="text-red-600">Failed: {order.failureReason}</span>}
                {active.includes(order) && <span className="inline-flex items-center gap-1"><Truck className="h-3.5 w-3.5 text-gold-600" /> Tap to open &amp; update</span>}
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
