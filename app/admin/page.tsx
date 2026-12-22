import type { Metadata } from 'next';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  Bike,
  CalendarClock,
  CircleDollarSign,
  ClipboardList,
  Package,
  Repeat,
  Sun,
  Truck,
  Users,
} from 'lucide-react';
import { PageHeader, StatCard, StatusBadge } from '@/components/ui';
import { requireRole } from '@/lib/auth';
import { DELIVERY_WINDOWS, STOCK_UNIT_LABEL } from '@/lib/constants';
import { prisma } from '@/lib/db';
import { formatINR } from '@/lib/format';
import { addDays, formatDateTimeIST, formatDisplayDate, isSunday, todayInIST } from '@/lib/scheduling';

export const metadata: Metadata = { title: 'Admin Overview' };
export const dynamic = 'force-dynamic';

export default async function AdminOverviewPage() {
  await requireRole('ADMIN');
  const today = todayInIST();
  const sunday = isSunday(today);
  const monthStartIst = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1) - 330 * 60000);
  const horizon = addDays(today, 7);

  const [
    todayOrders,
    activeSubs,
    pausedSubs,
    pendingSubs,
    customersCount,
    partnersCount,
    monthPayments,
    inventories,
    recentPayments,
    endingSoon,
  ] = await Promise.all([
    prisma.order.findMany({
      where: { deliveryDate: today },
      include: {
        items: { select: { fruitName: true }, orderBy: { sortOrder: 'asc' } },
        assignment: { include: { deliveryBoy: { include: { user: { select: { name: true } } } } } },
      },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.subscription.count({ where: { status: 'ACTIVE' } }),
    prisma.subscription.count({ where: { status: 'PAUSED' } }),
    prisma.subscription.count({ where: { status: 'PENDING' } }),
    prisma.user.count({ where: { role: 'CUSTOMER', status: 'ACTIVE' } }),
    prisma.deliveryBoy.count({ where: { isActive: true, user: { status: 'ACTIVE' } } }),
    prisma.payment.findMany({ where: { status: 'SUCCESS', createdAt: { gte: monthStartIst } }, select: { amount: true, purpose: true } }),
    prisma.inventory.findMany({ include: { fruit: { select: { name: true, unit: true, isActive: true } } } }),
    prisma.payment.findMany({
      where: { status: 'SUCCESS' },
      include: { user: { select: { name: true } }, plan: { select: { name: true } } },
      orderBy: { verifiedAt: 'desc' },
      take: 5,
    }),
    prisma.subscription.findMany({
      where: { status: 'ACTIVE', endDate: { lte: horizon } },
      include: { user: { select: { name: true, mobile: true } }, plan: { select: { name: true } } },
      orderBy: { endDate: 'asc' },
      take: 5,
    }),
  ]);

  const revenue = monthPayments.reduce((sum, payment) => sum + Number(payment.amount), 0);
  const lowStock = inventories
    .filter((row) => row.fruit.isActive && Number(row.currentStock) <= Number(row.lowStockThreshold))
    .sort((a, b) => Number(a.currentStock) - Number(b.currentStock));

  const countBy = (status: string) => todayOrders.filter((order) => order.status === status).length;
  const delivered = countBy('DELIVERED');
  const inProgress = todayOrders.filter((order) => ['ASSIGNED', 'ACCEPTED', 'PICKED_UP', 'OUT_FOR_DELIVERY'].includes(order.status)).length;
  const pending = countBy('PENDING');
  const failed = countBy('FAILED');
  const unassigned = pending;

  return (
    <div className="mx-auto max-w-[1340px]">
      <PageHeader
        eyebrow={`${formatDisplayDate(today, { weekday: 'long' })} · Business date (IST)`}
        title="Operations overview"
        description="Today's kitchen and delivery pulse, with the stock and renewal signals that need attention."
        actions={
          <>
            <Link href="/admin/orders" className="btn-primary"><Truck className="h-4 w-4" /> Orders &amp; dispatch</Link>
            <Link href="/admin/menu" className="btn-secondary"><ClipboardList className="h-4 w-4" /> Weekly menu</Link>
          </>
        }
      />

      {sunday && (
        <div className="mb-6 flex items-start gap-3 rounded-2xl border border-gold-200 bg-gold-50 px-4 py-3.5 text-sm text-gold-700">
          <Sun className="mt-0.5 h-5 w-5 shrink-0 text-gold-600" />
          <div>
            <p className="font-extrabold">Today is Sunday — a complete non-delivery day.</p>
            <p className="mt-0.5 text-xs leading-relaxed text-gold-700/85">No orders are generated, no assignments are made and no deliveries are scheduled. Active plans continue on Monday.</p>
          </div>
        </div>
      )}

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Today's orders"
          value={todayOrders.length}
          hint={sunday ? 'Sunday · no deliveries today' : `${delivered} delivered · ${inProgress} on the road · ${pending} unassigned`}
          icon={Truck}
          tone="green"
        />
        <StatCard
          label="Active subscriptions"
          value={activeSubs}
          hint={`${pausedSubs} paused · ${pendingSubs} awaiting payment`}
          icon={Repeat}
          tone="gold"
        />
        <StatCard
          label="Revenue this month"
          value={formatINR(revenue, { compact: revenue >= 100000 })}
          hint={`${monthPayments.length} verified payment${monthPayments.length === 1 ? '' : 's'} since ${formatDisplayDate(monthStartIst, { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short' })}`}
          icon={CircleDollarSign}
          tone="blue"
        />
        <StatCard
          label="Low stock alerts"
          value={lowStock.length}
          hint={lowStock.length === 0 ? 'All items are above their threshold.' : `${lowStock.length} item${lowStock.length === 1 ? '' : 's'} at or below threshold.`}
          icon={AlertTriangle}
          tone={lowStock.length > 0 ? 'rose' : 'neutral'}
        />
      </div>

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="card flex items-center gap-3.5 p-4">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-forest-50 text-forest-700"><Users className="h-[18px] w-[18px]" /></span>
          <div>
            <p className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-muted">Customers</p>
            <p className="font-display text-xl font-semibold text-forest-950">{customersCount}</p>
          </div>
        </div>
        <div className="card flex items-center gap-3.5 p-4">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-sky-50 text-sky-700"><Bike className="h-[18px] w-[18px]" /></span>
          <div>
            <p className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-muted">Active partners</p>
            <p className="font-display text-xl font-semibold text-forest-950">{partnersCount}</p>
          </div>
        </div>
        <div className="card flex items-center gap-3.5 p-4">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-amber-50 text-amber-700"><Package className="h-[18px] w-[18px]" /></span>
          <div>
            <p className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-muted">Awaiting assignment</p>
            <p className="font-display text-xl font-semibold text-forest-950">{unassigned}</p>
          </div>
        </div>
        <div className="card flex items-center gap-3.5 p-4">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-violet-50 text-violet-700"><CalendarClock className="h-[18px] w-[18px]" /></span>
          <div>
            <p className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-muted">Ending in 7 days</p>
            <p className="font-display text-xl font-semibold text-forest-950">{endingSoon.length}</p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1.35fr_0.65fr]">
        <div className="min-w-0 space-y-6">
          <section className="card overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
              <div>
                <h2 className="font-display text-xl font-medium text-forest-950">Today&apos;s delivery board</h2>
                <p className="text-xs text-muted">{formatDisplayDate(today)} · {sunday ? 'Rest day' : 'Generate, assign and track orders'}</p>
              </div>
              <Link href="/admin/orders" className="btn-secondary btn-sm">Open dispatch <ArrowRight className="h-3.5 w-3.5" /></Link>
            </div>
            {todayOrders.length === 0 ? (
              <div className="px-6 py-10 text-center">
                <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-forest-50 text-forest-600"><Truck className="h-5 w-5" /></span>
                <p className="mt-3 text-sm font-extrabold text-forest-950">{sunday ? 'No orders on Sunday.' : 'No orders generated for today yet.'}</p>
                <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-muted">
                  {sunday
                    ? 'The next delivery day is Monday. Active subscriptions are scheduled automatically.'
                    : 'Orders are generated from active subscriptions when a published menu covers today. Publish a menu or generate today’s orders from the dispatch page.'}
                </p>
                {!sunday && <Link href="/admin/orders" className="btn-primary btn-sm mt-4">Go to orders &amp; dispatch</Link>}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px]">
                  <thead className="bg-forest-50/50">
                    <tr className="border-b border-line">
                      <th className="th">Order</th>
                      <th className="th">Customer</th>
                      <th className="th">Area</th>
                      <th className="th">Window</th>
                      <th className="th">Partner</th>
                      <th className="th">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {todayOrders.map((order) => (
                      <tr key={order.id} className="border-b border-line last:border-b-0">
                        <td className="td !py-3">
                          <p className="text-xs font-extrabold text-forest-950">{order.orderNumber}</p>
                          <p className="mt-0.5 max-w-[190px] truncate text-[10px] text-muted">{order.items.map((item) => item.fruitName).join(', ') || order.menuTitle}</p>
                        </td>
                        <td className="td !py-3">
                          <p className="text-xs font-bold text-forest-950">{order.customerName}</p>
                          <p className="text-[10px] text-muted">{order.customerPhone}</p>
                        </td>
                        <td className="td !py-3 text-xs">{order.area}</td>
                        <td className="td !py-3 text-xs">{DELIVERY_WINDOWS[order.deliverySlot]}</td>
                        <td className="td !py-3 text-xs">{order.assignment ? order.assignment.deliveryBoy.user.name : <span className="font-bold text-amber-700">Unassigned</span>}</td>
                        <td className="td !py-3"><StatusBadge status={order.status} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {todayOrders.length > 0 && (
              <div className="flex flex-wrap gap-x-5 gap-y-1 border-t border-line bg-forest-50/40 px-5 py-3 text-[11px] font-semibold text-forest-800 sm:px-6">
                <span>Delivered: {delivered}</span>
                <span>In progress: {inProgress}</span>
                <span>Unassigned: {pending}</span>
                {failed > 0 && <span className="text-red-600">Failed: {failed}</span>}
              </div>
            )}
          </section>

          <section className="card overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
              <div>
                <h2 className="font-display text-xl font-medium text-forest-950">Recent verified payments</h2>
                <p className="text-xs text-muted">Latest successful payments across subscriptions and renewals.</p>
              </div>
              <Link href="/admin/reports" className="btn-secondary btn-sm">Reports <ArrowRight className="h-3.5 w-3.5" /></Link>
            </div>
            {recentPayments.length === 0 ? (
              <p className="px-6 py-8 text-center text-sm text-muted">No successful payments yet.</p>
            ) : (
              <ul className="divide-y divide-line">
                {recentPayments.map((payment) => (
                  <li key={payment.id} className="flex items-center justify-between gap-3 px-5 py-3.5 sm:px-6">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-extrabold text-forest-950">{payment.user.name} <span className="font-semibold text-muted">· {payment.plan?.name ?? 'Plan'}</span></p>
                      <p className="mt-0.5 text-[11px] text-muted">{formatDateTimeIST(payment.verifiedAt ?? payment.createdAt)} · {payment.purpose === 'RENEWAL' ? 'Renewal' : 'New plan'} · {payment.paymentNumber}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-3">
                      <span className="text-sm font-extrabold text-forest-950">{formatINR(payment.amount)}</span>
                      <a href={`/api/payments/${payment.id}/receipt`} className="btn-ghost btn-sm" target="_blank" rel="noreferrer">Receipt</a>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <aside className="min-w-0 space-y-6">
          <section className="card p-5 sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <h2 className="inline-flex items-center gap-2 font-display text-xl font-medium text-forest-950">
                <AlertTriangle className="h-[18px] w-[18px] text-rose-500" /> Low stock
              </h2>
              <Link href="/admin/inventory" className="text-xs font-extrabold text-forest-700 hover:text-forest-900">Inventory</Link>
            </div>
            {lowStock.length === 0 ? (
              <p className="mt-3 rounded-2xl border border-dashed border-line px-4 py-5 text-center text-xs text-muted">All items are above their low-stock threshold.</p>
            ) : (
              <ul className="mt-3 space-y-2.5">
                {lowStock.map((row) => (
                  <li key={row.id} className="flex items-center justify-between gap-3 rounded-xl border border-rose-100 bg-rose-50/60 px-3.5 py-2.5">
                    <div>
                      <p className="text-sm font-extrabold text-forest-950">{row.fruit.name}</p>
                      <p className="text-[11px] text-muted">Threshold {Number(row.lowStockThreshold)} {STOCK_UNIT_LABEL[row.fruit.unit] ?? row.fruit.unit}</p>
                    </div>
                    <span className={`text-sm font-extrabold ${Number(row.currentStock) <= 0 ? 'text-red-600' : 'text-amber-700'}`}>
                      {Number(row.currentStock)} {STOCK_UNIT_LABEL[row.fruit.unit] ?? row.fruit.unit}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="card p-5 sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <h2 className="inline-flex items-center gap-2 font-display text-xl font-medium text-forest-950">
                <CalendarClock className="h-[18px] w-[18px] text-gold-600" /> Ending soon
              </h2>
              <Link href="/admin/subscriptions" className="text-xs font-extrabold text-forest-700 hover:text-forest-900">All plans</Link>
            </div>
            {endingSoon.length === 0 ? (
              <p className="mt-3 rounded-2xl border border-dashed border-line px-4 py-5 text-center text-xs text-muted">No active plan ends in the next 7 days.</p>
            ) : (
              <ul className="mt-3 space-y-2.5">
                {endingSoon.map((sub) => (
                  <li key={sub.id} className="rounded-xl border border-line px-3.5 py-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-extrabold text-forest-950">{sub.user.name}</p>
                      <span className="text-[11px] font-extrabold text-gold-700">{formatDisplayDate(sub.endDate, { day: 'numeric', month: 'short' })}</span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-muted">{sub.plan.name} · {sub.subscriptionNumber}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-3xl bg-forest-950 p-5 text-white sm:p-6">
            <p className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-gold-300">Daily routine</p>
            <h2 className="mt-2 font-display text-xl font-medium text-white">Keep the kitchen in rhythm</h2>
            <ol className="mt-3 space-y-2 text-xs leading-relaxed text-forest-100/75">
              <li>1. Menu for the week is published (Mon–Sat).</li>
              <li>2. Daily job generates today&apos;s orders after midnight IST.</li>
              <li>3. Assign each order to a delivery partner.</li>
              <li>4. Partners update Accepted → Picked Up → Out for Delivery → Delivered.</li>
              <li>5. Stock usage is deducted automatically on delivery.</li>
            </ol>
            <Link href="/admin/activity" className="mt-4 inline-flex items-center gap-1.5 text-xs font-extrabold text-gold-300 hover:text-gold-200">
              View activity log <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </section>
        </aside>
      </div>
    </div>
  );
}
