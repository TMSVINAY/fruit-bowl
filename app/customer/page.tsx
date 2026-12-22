import type { Metadata } from 'next';
import Link from 'next/link';
import {
  ArrowRight,
  Bell,
  CalendarDays,
  CreditCard,
  MapPin,
  PackageCheck,
  Repeat,
  Sparkles,
  Sun,
  Truck,
} from 'lucide-react';
import { PageHeader, StatCard, StatusBadge } from '@/components/ui';
import { requireRole } from '@/lib/auth';
import { DELIVERY_WINDOWS, PAYMENT_METHOD_LABEL, PAYMENT_STATUS_LABEL } from '@/lib/constants';
import { prisma } from '@/lib/db';
import { firstName, formatINR, fruitEmoji, percent, quantityLabel } from '@/lib/format';
import { formatDateOnly, formatDateTimeIST, formatDisplayDate, isSunday, todayInIST } from '@/lib/scheduling';

export const metadata: Metadata = { title: 'Overview' };
export const dynamic = 'force-dynamic';

export default async function CustomerOverviewPage() {
  const user = await requireRole('CUSTOMER');
  const today = todayInIST();
  const sunday = isSunday(today);

  const [subscriptions, upcomingOrders, addressesCount, notifications, payments, deliveredCount] = await Promise.all([
    prisma.subscription.findMany({
      where: { userId: user.id },
      include: {
        plan: true,
        address: true,
        deliveries: { orderBy: { deliveryDate: 'asc' } },
      },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.order.findMany({
      where: { customerId: user.id, deliveryDate: { gte: today }, status: { not: 'CANCELLED' } },
      include: {
        items: { orderBy: { sortOrder: 'asc' } },
        assignment: { include: { deliveryBoy: { include: { user: { select: { name: true } } } } } },
      },
      orderBy: { deliveryDate: 'asc' },
      take: 5,
    }),
    prisma.address.count({ where: { userId: user.id } }),
    prisma.notification.findMany({ where: { userId: user.id, channel: 'IN_APP' }, orderBy: { createdAt: 'desc' }, take: 4 }),
    prisma.payment.findMany({ where: { userId: user.id }, include: { plan: { select: { name: true } } }, orderBy: { createdAt: 'desc' }, take: 3 }),
    prisma.order.count({ where: { customerId: user.id, status: 'DELIVERED' } }),
  ]);

  const active = subscriptions.find((sub) => sub.status === 'ACTIVE' || sub.status === 'PAUSED') ?? null;
  const pending = subscriptions.find((sub) => sub.status === 'PENDING') ?? null;
  const current = active ?? pending;
  const nextDelivery = active?.deliveries.find((d) => d.status === 'PLANNED' || d.status === 'ORDER_GENERATED') ?? null;
  const remaining = active?.deliveries.filter((d) => d.status === 'PLANNED' || d.status === 'ORDER_GENERATED').length ?? 0;
  const progress = active ? percent(active.deliveriesCompleted, active.deliveryDaysTotal) : 0;
  const todayOrder = upcomingOrders.find((order) => formatDateOnly(order.deliveryDate) === formatDateOnly(today)) ?? null;

  return (
    <div className="mx-auto max-w-[1240px]">
      <PageHeader
        eyebrow={`${sunday ? 'Sunday · rest day' : 'Delivery day'} · ${formatDisplayDate(today, { weekday: 'long' })}`}
        title={`Hello, ${firstName(user.name)}`}
        description="Here is your fruit ritual at a glance. Fresh bowls arrive Monday to Saturday, never on Sunday."
        actions={
          <>
            <Link href="/customer/menu" className="btn-secondary"><CalendarDays className="h-4 w-4" /> Weekly menu</Link>
            {active ? (
              <Link href="/customer/subscription" className="btn-primary"><Repeat className="h-4 w-4" /> Manage plan</Link>
            ) : (
              <Link href="/customer/plans" className="btn-primary"><Sparkles className="h-4 w-4" /> Choose a plan</Link>
            )}
          </>
        }
      />

      {sunday && (
        <div className="mb-6 flex items-start gap-3 rounded-2xl border border-gold-200 bg-gold-50 px-4 py-3.5 text-sm text-gold-700">
          <Sun className="mt-0.5 h-5 w-5 shrink-0 text-gold-600" />
          <div>
            <p className="font-extrabold">Today is Sunday — no deliveries.</p>
            <p className="mt-0.5 text-xs leading-relaxed text-gold-700/85">Our kitchen and partners rest on Sunday. Your next bowl arrives on Monday. Sundays never count toward your plan.</p>
          </div>
        </div>
      )}

      {/* Current plan */}
      {current ? (
        <section className="card mb-6 overflow-hidden">
          <div className="grid grid-cols-1 gap-0 lg:grid-cols-[1.2fr_0.8fr]">
            <div className="p-6 sm:p-7">
              <div className="flex flex-wrap items-center gap-2.5">
                <p className="eyebrow">Your plan</p>
                <StatusBadge status={current.status} />
              </div>
              <h2 className="mt-2 font-display text-[2rem] font-medium leading-tight text-forest-950">{current.plan.name}</h2>
              <p className="mt-1 text-xs font-semibold text-muted">
                {current.subscriptionNumber} · {formatINR(current.plan.price)} · {current.deliveryDaysTotal} delivery days
              </p>

              {pending ? (
                <div className="mt-5">
                  <p className="rounded-2xl bg-amber-50 px-4 py-3 text-sm leading-relaxed text-amber-800">
                    Payment for this plan is not complete, so deliveries have not started. Finish the payment to activate your schedule.
                  </p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Link href={`/customer/checkout?planId=${current.planId}`} className="btn-primary"><CreditCard className="h-4 w-4" /> Complete payment</Link>
                    <Link href="/customer/subscription" className="btn-secondary">View subscription</Link>
                  </div>
                </div>
              ) : (
                <>
                  <div className="mt-5 grid gap-3 sm:grid-cols-3">
                    <div className="rounded-2xl bg-forest-50/70 p-3.5">
                      <p className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-muted">Delivered</p>
                      <p className="mt-1 font-display text-2xl font-semibold text-forest-950">{active?.deliveriesCompleted ?? 0} <span className="text-sm font-normal text-muted">/ {active?.deliveryDaysTotal ?? 0}</span></p>
                    </div>
                    <div className="rounded-2xl bg-forest-50/70 p-3.5">
                      <p className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-muted">Remaining bowls</p>
                      <p className="mt-1 font-display text-2xl font-semibold text-forest-950">{remaining}</p>
                    </div>
                    <div className="rounded-2xl bg-forest-50/70 p-3.5">
                      <p className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-muted">Plan ends</p>
                      <p className="mt-1.5 text-sm font-extrabold text-forest-950">{active ? formatDisplayDate(active.endDate) : '—'}</p>
                    </div>
                  </div>
                  <div className="mt-4">
                    <div className="h-2.5 overflow-hidden rounded-full bg-forest-50">
                      <div className="bar-shine h-full rounded-full bg-gradient-to-r from-forest-700 via-forest-500 to-gold-400 transition-all duration-1000" style={{ width: `${progress}%` }} />
                    </div>
                  </div>
                  <div className="mt-5 flex flex-wrap items-center gap-2">
                    <Link href="/customer/subscription" className="btn-primary btn-sm"><Repeat className="h-3.5 w-3.5" /> Manage plan</Link>
                    <Link href="/customer/orders" className="btn-secondary btn-sm"><Truck className="h-3.5 w-3.5" /> All deliveries</Link>
                  </div>
                </>
              )}
            </div>

            <div className="relative flex flex-col justify-between gap-4 overflow-hidden border-t border-line bg-forest-950 p-6 text-white sm:p-7 lg:border-l lg:border-t-0">
              <div aria-hidden className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-gold-400/20 blur-2xl animate-aurora" />
              <div className="relative">
                <p className="flex items-center gap-2 text-[10px] font-extrabold uppercase tracking-[0.18em] text-gold-300">
                  {todayOrder && <span aria-hidden className="live-dot h-1.5 w-1.5 rounded-full bg-gold-300 text-gold-300" />}
                  {todayOrder ? 'Today’s bowl' : 'Next bowl'}
                </p>
                {todayOrder ? (
                  <>
                    <p className="mt-2 font-display text-2xl font-medium text-white">Arriving {todayOrder.status === 'OUT_FOR_DELIVERY' ? 'soon' : 'today'}</p>
                    <p className="mt-1 text-xs font-semibold text-forest-100/70">Window: {DELIVERY_WINDOWS[todayOrder.deliverySlot]}</p>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {todayOrder.items.map((item) => (
                        <span key={item.id} className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-forest-100/90">
                          {fruitEmoji(item.fruitName)} {item.fruitName} · {quantityLabel(item.quantity, item.unit)}
                        </span>
                      ))}
                    </div>
                    <div className="mt-3">
                      <StatusBadge status={todayOrder.status} className="!bg-white/10 !text-white !ring-white/20" />
                    </div>
                    {todayOrder.assignment && (
                      <p className="mt-2 text-[11px] text-forest-100/65">Delivery partner: {todayOrder.assignment.deliveryBoy.user.name}</p>
                    )}
                  </>
                ) : nextDelivery ? (
                  <>
                    <p className="mt-2 font-display text-2xl font-medium text-white">{formatDisplayDate(nextDelivery.deliveryDate, { weekday: 'long', day: 'numeric', month: 'short' })}</p>
                    <p className="mt-1 text-xs font-semibold text-forest-100/70">Window: {DELIVERY_WINDOWS[active?.deliverySlot ?? 'MORNING']}</p>
                    <p className="mt-2 text-[11px] leading-relaxed text-forest-100/60">Your bowl is scheduled and will be prepared fresh that morning.</p>
                  </>
                ) : (
                  <>
                    <p className="mt-2 font-display text-2xl font-medium text-white">No upcoming bowl scheduled</p>
                    <p className="mt-1 text-xs text-forest-100/70">Renew your plan to keep deliveries coming.</p>
                  </>
                )}
              </div>
              {active && (
                <div className="relative rounded-2xl border border-white/10 bg-white/[0.05] p-4">
                  <p className="flex items-center gap-1.5 text-[11px] font-bold text-gold-300"><MapPin className="h-3.5 w-3.5" /> Delivering to</p>
                  <p className="mt-1 text-xs font-extrabold text-white">{active.address.label}</p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-forest-100/65">{active.address.houseFlat}, {active.address.street}, {active.address.area}, {active.address.city} {active.address.pincode}</p>
                </div>
              )}
            </div>
          </div>
        </section>
      ) : (
        <section className="card mb-6 flex flex-col items-start gap-4 p-6 sm:flex-row sm:items-center sm:justify-between sm:p-7">
          <div>
            <p className="eyebrow">Start your ritual</p>
            <h2 className="mt-2 font-display text-2xl font-medium text-forest-950">You don&apos;t have a plan yet</h2>
            <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-muted">Choose a weekly plan for 6 bowls or a monthly plan for 30 bowls. Add your delivery pin and pay securely to begin.</p>
          </div>
          <Link href="/customer/plans" className="btn-primary shrink-0"><Sparkles className="h-4 w-4" /> Explore plans <ArrowRight className="h-4 w-4" /></Link>
        </section>
      )}

      {/* Stats */}
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Bowls delivered" value={deliveredCount} hint="All completed deliveries on your account." icon={PackageCheck} tone="green" />
        <StatCard label="Remaining bowls" value={remaining} hint={active ? `${active.plan.name} · ends ${formatDisplayDate(active.endDate)}` : 'No active plan.'} icon={Truck} tone="gold" />
        <StatCard
          label="Next delivery"
          value={nextDelivery ? formatDisplayDate(nextDelivery.deliveryDate, { day: 'numeric', month: 'short' }) : '—'}
          hint={sunday ? 'Today is Sunday, a no-delivery day.' : active ? `Window: ${DELIVERY_WINDOWS[active.deliverySlot]}` : 'Start a plan to schedule bowls.'}
          icon={CalendarDays}
          tone="blue"
        />
        <StatCard label="Saved addresses" value={addressesCount} hint="Pinned addresses for delivery." icon={MapPin} tone="violet" />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.3fr_0.7fr]">
        <div className="min-w-0 space-y-6">
          {/* Upcoming deliveries */}
          <section className="card p-5 sm:p-6">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-xl font-medium text-forest-950">Upcoming deliveries</h2>
                <p className="text-xs text-muted">Orders already generated for today and the next few days.</p>
              </div>
              <Link href="/customer/orders" className="text-xs font-extrabold text-forest-700 hover:text-forest-900">View all</Link>
            </div>
            {upcomingOrders.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-line px-4 py-6 text-center text-sm text-muted">
                {active
                  ? 'No orders are generated yet for upcoming days. They appear here once the day’s kitchen list is prepared.'
                  : 'Once your plan is active, your deliveries will appear here.'}
              </p>
            ) : (
              <ul className="space-y-3">
                {upcomingOrders.map((order) => (
                  <li key={order.id} className="rounded-2xl border border-line p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-extrabold text-forest-950">{formatDisplayDate(order.deliveryDate, { weekday: 'short', day: 'numeric', month: 'short' })}</p>
                        <p className="text-[11px] font-semibold text-muted">{order.orderNumber} · {DELIVERY_WINDOWS[order.deliverySlot]}</p>
                      </div>
                      <StatusBadge status={order.status} />
                    </div>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {order.items.map((item) => (
                        <span key={item.id} className="rounded-full bg-forest-50 px-2.5 py-1 text-[11px] font-semibold text-forest-800">
                          {fruitEmoji(item.fruitName)} {item.fruitName} · {quantityLabel(item.quantity, item.unit)}
                        </span>
                      ))}
                    </div>
                    {order.assignment && (
                      <p className="mt-2 text-[11px] text-muted">Delivery partner: <span className="font-bold text-forest-800">{order.assignment.deliveryBoy.user.name}</span></p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Recent payments */}
          <section className="card p-5 sm:p-6">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-xl font-medium text-forest-950">Recent payments</h2>
                <p className="text-xs text-muted">Receipts are available for every successful payment.</p>
              </div>
              <Link href="/customer/payments" className="text-xs font-extrabold text-forest-700 hover:text-forest-900">View all</Link>
            </div>
            {payments.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-line px-4 py-6 text-center text-sm text-muted">No payments yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[520px]">
                  <thead>
                    <tr className="border-b border-line">
                      <th className="th">Date</th>
                      <th className="th">Plan</th>
                      <th className="th">Amount</th>
                      <th className="th">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {payments.map((payment) => (
                      <tr key={payment.id} className="border-b border-line last:border-b-0">
                        <td className="td !py-3 text-xs text-muted">{formatDateTimeIST(payment.createdAt)}</td>
                        <td className="td !py-3 text-xs font-bold">{payment.plan?.name ?? 'Fruit Bowl plan'}</td>
                        <td className="td !py-3 text-sm font-extrabold">{formatINR(payment.amount)}</td>
                        <td className="td !py-3">
                          <StatusBadge status={payment.status} label={PAYMENT_STATUS_LABEL[payment.status]} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {payments.some((payment) => payment.method) && (
              <p className="mt-3 text-[11px] text-muted">
                Last payment method: {PAYMENT_METHOD_LABEL[payments[0].method ?? ''] ?? payments[0].method ?? '—'}
              </p>
            )}
          </section>
        </div>

        <aside className="min-w-0 space-y-6">
          {/* Notifications */}
          <section className="card p-5 sm:p-6">
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="inline-flex items-center gap-2 font-display text-xl font-medium text-forest-950"><Bell className="h-[18px] w-[18px] text-gold-600" /> Notifications</h2>
              <Link href="/customer/notifications" className="text-xs font-extrabold text-forest-700 hover:text-forest-900">View all</Link>
            </div>
            {notifications.length === 0 ? (
              <p className="text-sm text-muted">You have no notifications yet.</p>
            ) : (
              <ul className="space-y-3">
                {notifications.map((notification) => (
                  <li key={notification.id} className="rounded-2xl border border-line p-3.5">
                    <div className="flex items-start gap-2.5">
                      <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${notification.readAt ? 'bg-line' : 'bg-gold-400'}`} />
                      <div className="min-w-0">
                        <p className="text-[13px] font-extrabold text-forest-950">{notification.title}</p>
                        <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-muted">{notification.body}</p>
                        <p className="mt-1.5 text-[10px] font-semibold text-muted/80">{formatDateTimeIST(notification.createdAt)}</p>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Quick links */}
          <section className="card p-5 sm:p-6">
            <h2 className="font-display text-xl font-medium text-forest-950">Quick links</h2>
            <div className="mt-4 grid gap-2.5">
              {[
                { href: '/customer/menu', label: 'This week’s menu', icon: CalendarDays },
                { href: '/customer/addresses', label: 'Manage addresses & map pins', icon: MapPin },
                { href: '/customer/payments', label: 'Payments & receipts', icon: CreditCard },
                { href: '/customer/orders', label: 'Delivery history', icon: Truck },
              ].map((link) => (
                <Link key={link.href} href={link.href} className="flex items-center justify-between gap-3 rounded-xl border border-line px-3.5 py-3 text-sm font-bold text-forest-900 transition hover:border-forest-200 hover:bg-forest-50">
                  <span className="inline-flex items-center gap-2.5"><link.icon className="h-4 w-4 text-gold-600" /> {link.label}</span>
                  <ArrowRight className="h-4 w-4 text-muted" />
                </Link>
              ))}
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
