import type { Metadata } from 'next';
import Link from 'next/link';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  MapPin,
  PackageCheck,
  Sun,
  Truck,
  UserX,
} from 'lucide-react';
import { AssignOrder, GenerateOrdersButton } from '@/components/order-controls';
import { PageHeader, StatCard, StatusBadge } from '@/components/ui';
import { requireRole } from '@/lib/auth';
import { DELIVERY_WINDOWS } from '@/lib/constants';
import { prisma } from '@/lib/db';
import { addDays, formatDateOnly, formatDisplayDate, isSunday, parseDateOnly, todayInIST } from '@/lib/scheduling';

export const metadata: Metadata = { title: 'Orders & Delivery' };
export const dynamic = 'force-dynamic';

export default async function AdminOrdersPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  await requireRole('ADMIN');
  const params = await searchParams;
  const today = todayInIST();

  let date = today;
  if (params.date && /^\d{4}-\d{2}-\d{2}$/.test(params.date)) {
    try {
      date = parseDateOnly(params.date);
    } catch {
      date = today;
    }
  }

  const dateKey = formatDateOnly(date);
  const todayKey = formatDateOnly(today);
  const isToday = dateKey === todayKey;
  const sunday = isSunday(date);
  const prevKey = formatDateOnly(addDays(date, -1));
  const nextKey = formatDateOnly(addDays(date, 1));

  const [orders, boys] = await Promise.all([
    prisma.order.findMany({
      where: { deliveryDate: date },
      include: {
        items: { orderBy: { sortOrder: 'asc' }, select: { id: true, fruitName: true, quantity: true, unit: true } },
        assignment: { include: { deliveryBoy: { include: { user: { select: { name: true, mobile: true } } } } } },
        subscription: { include: { plan: { select: { name: true } } } },
      },
      orderBy: [{ deliverySlot: 'asc' }, { createdAt: 'asc' }],
    }),
    prisma.deliveryBoy.findMany({
      where: { isActive: true, user: { status: 'ACTIVE' } },
      include: { user: { select: { name: true } } },
      orderBy: { createdAt: 'asc' },
    }),
  ]);

  const partnerOptions = boys.map((boy) => ({ id: boy.id, name: boy.user.name, areas: boy.areas }));

  const total = orders.length;
  const delivered = orders.filter((order) => order.status === 'DELIVERED').length;
  const failed = orders.filter((order) => order.status === 'FAILED').length;
  const pending = orders.filter((order) => order.status === 'PENDING').length;
  const inProgress = orders.filter((order) => ['ASSIGNED', 'ACCEPTED', 'PICKED_UP', 'OUT_FOR_DELIVERY'].includes(order.status)).length;
  const cancelled = orders.filter((order) => order.status === 'CANCELLED').length;

  return (
    <div className="mx-auto max-w-[1420px]">
      <PageHeader
        eyebrow="Orders & delivery"
        title="Daily dispatch board"
        description="Orders are generated from active subscriptions and a published menu, Monday to Saturday only. Assign each order to a delivery partner."
        actions={<GenerateOrdersButton date={dateKey} isToday={isToday} isSunday={sunday} />}
      />

      {/* Date navigation */}
      <div className="card mb-5 flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div className="flex items-center gap-2">
          <Link href={`/admin/orders?date=${prevKey}`} className="grid h-10 w-10 place-items-center rounded-xl border border-line bg-white text-forest-900 transition hover:bg-forest-50" aria-label="Previous day">
            <ChevronLeft className="h-4 w-4" />
          </Link>
          <div className="px-2 text-center">
            <p className="font-display text-xl font-medium leading-none text-forest-950">{formatDisplayDate(date, { weekday: 'long' })}</p>
            <p className="mt-1 text-[11px] font-semibold text-muted">{formatDisplayDate(date, { weekday: undefined, day: 'numeric', month: 'long', year: 'numeric' })}{isToday ? ' · Today (IST)' : ''}</p>
          </div>
          <Link href={`/admin/orders?date=${nextKey}`} className="grid h-10 w-10 place-items-center rounded-xl border border-line bg-white text-forest-900 transition hover:bg-forest-50" aria-label="Next day">
            <ChevronRight className="h-4 w-4" />
          </Link>
        </div>
        <form method="GET" action="/admin/orders" className="flex flex-wrap items-center gap-2">
          <label className="label !mb-0 inline-flex items-center gap-1.5" htmlFor="orders-date"><CalendarDays className="h-3.5 w-3.5 text-gold-600" /> Jump to date</label>
          <input id="orders-date" type="date" name="date" defaultValue={dateKey} className="input !w-auto" />
          <button type="submit" className="btn-secondary btn-sm">View</button>
          {!isToday && <Link href="/admin/orders" className="btn-ghost btn-sm">Today</Link>}
        </form>
      </div>

      {sunday && (
        <div className="mb-5 flex items-start gap-3 rounded-2xl border border-gold-200 bg-gold-50 px-4 py-3.5 text-sm text-gold-700">
          <Sun className="mt-0.5 h-5 w-5 shrink-0 text-gold-600" />
          <div>
            <p className="font-extrabold">Sunday is a complete non-delivery day.</p>
            <p className="mt-0.5 text-xs leading-relaxed text-gold-700/85">No orders are generated, assigned or delivered on Sundays. Weekly and monthly plans resume on Monday.</p>
          </div>
        </div>
      )}

      <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Orders for this day" value={total} hint={sunday ? 'Sunday rest day' : `${delivered} delivered · ${cancelled} cancelled`} icon={Truck} tone="green" />
        <StatCard label="In progress" value={inProgress} hint="Assigned, accepted, picked up or out for delivery." icon={Clock} tone="blue" />
        <StatCard label="Unassigned" value={pending} hint={pending > 0 ? 'Assign these orders to partners.' : 'Every open order has a partner.'} icon={UserX} tone={pending > 0 ? 'gold' : 'neutral'} />
        <StatCard label="Delivered / failed" value={`${delivered} / ${failed}`} hint={failed > 0 ? 'Failed deliveries need a follow-up.' : 'No failed deliveries on this day.'} icon={PackageCheck} tone={failed > 0 ? 'rose' : 'green'} />
      </div>

      {orders.length === 0 ? (
        <div className="card px-6 py-12 text-center">
          <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-forest-50 text-forest-600"><Truck className="h-6 w-6" /></span>
          <h2 className="mt-4 font-display text-2xl font-medium text-forest-950">{sunday ? 'No deliveries on Sunday' : 'No orders for this day'}</h2>
          <p className="mx-auto mt-1.5 max-w-lg text-sm leading-relaxed text-muted">
            {sunday
              ? 'Pick Monday to see the next delivery day.'
              : isToday
                ? 'Generate today’s orders with the button above. If the result says a menu is missing, publish a weekly menu that covers today and try again.'
                : 'Orders are generated automatically each morning (IST) for the current day. You can review them here on the day.'}
          </p>
          {!sunday && isToday && pending === 0 && (
            <p className="mt-3 text-xs text-muted">Active delivery partners: {partnerOptions.length}. Add partners from the Delivery Partners page before assigning.</p>
          )}
        </div>
      ) : (
        <div className="table-shell overflow-x-auto">
          <table className="w-full min-w-[1180px]">
            <thead className="bg-forest-50/60">
              <tr className="border-b border-line">
                <th className="th">Order &amp; bowl</th>
                <th className="th">Customer</th>
                <th className="th">Delivery address &amp; pin</th>
                <th className="th">Window</th>
                <th className="th">Delivery partner</th>
                <th className="th">Status</th>
                <th className="th">Timestamps</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((order) => {
                const locked = order.status === 'DELIVERED' || order.status === 'FAILED' || order.status === 'CANCELLED';
                return (
                  <tr key={order.id} className="border-b border-line last:border-b-0 align-top">
                    <td className="td !py-3.5">
                      <p className="text-xs font-extrabold text-forest-950">{order.orderNumber}</p>
                      <p className="mt-0.5 text-[11px] font-bold text-forest-800">{order.menuTitle}</p>
                      <div className="mt-1.5 flex max-w-[230px] flex-wrap gap-1">
                        {order.items.map((item) => (
                          <span key={item.id} className="rounded-full bg-forest-50 px-2 py-0.5 text-[10px] font-semibold text-forest-800">
                            {item.fruitName} · {Number(item.quantity)} {item.unit}
                          </span>
                        ))}
                      </div>
                      <p className="mt-1 text-[10px] text-muted">{order.subscription.plan.name} · {order.subscription.subscriptionNumber}</p>
                    </td>
                    <td className="td !py-3.5">
                      <p className="text-xs font-extrabold text-forest-950">{order.customerName}</p>
                      <p className="mt-0.5 text-[11px] text-muted">{order.customerPhone}</p>
                      <Link href={`/admin/customers/${order.customerId}`} className="mt-1 inline-block text-[10px] font-bold text-forest-700 hover:underline">Customer profile</Link>
                    </td>
                    <td className="td !py-3.5">
                      <p className="max-w-[230px] text-[11px] leading-relaxed text-forest-900">{order.houseFlat}{order.building ? `, ${order.building}` : ''}, {order.street}, {order.area}, {order.city} {order.pincode}</p>
                      {order.landmark && <p className="mt-0.5 text-[10px] text-muted">Landmark: {order.landmark}</p>}
                      <a
                        href={`https://www.google.com/maps/search/?api=1&query=${order.latitude},${order.longitude}`}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-1 inline-flex items-center gap-1 text-[10px] font-bold text-forest-700 hover:underline"
                      >
                        <MapPin className="h-3 w-3 text-gold-600" /> {order.latitude.toFixed(5)}, {order.longitude.toFixed(5)}
                      </a>
                    </td>
                    <td className="td !py-3.5 text-[11px] font-semibold text-forest-900">{DELIVERY_WINDOWS[order.deliverySlot]}</td>
                    <td className="td !py-3.5">
                      {order.assignment && (
                        <p className="mb-1.5 text-[11px] font-bold text-forest-900">
                          {order.assignment.deliveryBoy.user.name}
                          <span className="block font-normal text-muted">{order.assignment.deliveryBoy.user.mobile}</span>
                        </p>
                      )}
                      <AssignOrder orderId={order.id} currentBoyId={order.assignment?.deliveryBoyId ?? null} boys={partnerOptions} locked={locked} />
                    </td>
                    <td className="td !py-3.5">
                      <StatusBadge status={order.status} />
                      {order.status === 'FAILED' && order.failureReason && <p className="mt-1 max-w-[160px] text-[10px] leading-snug text-red-600">{order.failureReason}</p>}
                    </td>
                    <td className="td !py-3.5 text-[10px] leading-relaxed text-muted">
                      {order.assignedAt && <p>Assigned {new Date(order.assignedAt).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' })}</p>}
                      {order.acceptedAt && <p>Accepted {new Date(order.acceptedAt).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' })}</p>}
                      {order.pickedUpAt && <p>Picked up {new Date(order.pickedUpAt).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' })}</p>}
                      {order.outForDeliveryAt && <p>Out {new Date(order.outForDeliveryAt).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' })}</p>}
                      {order.deliveredAt && <p className="font-bold text-forest-700">Delivered {new Date(order.deliveredAt).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' })}</p>}
                      {order.failedAt && <p className="text-red-600">Failed {new Date(order.failedAt).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' })}</p>}
                      {!order.assignedAt && !order.acceptedAt && !order.pickedUpAt && !order.outForDeliveryAt && !order.deliveredAt && !order.failedAt && <p>Not started</p>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
