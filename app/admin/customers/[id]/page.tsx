import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  ArrowLeft,
  Bell,
  CalendarDays,
  CreditCard,
  Download,
  MapPin,
  Phone,
  ReceiptText,
  Repeat,
  Truck,
  UserRound,
} from 'lucide-react';
import { PageHeader, StatCard, StatusBadge } from '@/components/ui';
import { formatAddress } from '@/lib/address';
import { requireRole } from '@/lib/auth';
import { DELIVERY_WINDOWS, PAYMENT_METHOD_LABEL } from '@/lib/constants';
import { prisma } from '@/lib/db';
import { formatINR, fruitEmoji, initials, quantityLabel } from '@/lib/format';
import { formatDateTimeIST, formatDisplayDate } from '@/lib/scheduling';

export const metadata: Metadata = { title: 'Customer Profile' };
export const dynamic = 'force-dynamic';

export default async function AdminCustomerDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await requireRole('ADMIN');
  const { id } = await params;

  const customer = await prisma.user.findFirst({
    where: { id, role: 'CUSTOMER' },
    include: {
      customerProfile: true,
      addresses: { orderBy: [{ isDefault: 'desc' }, { updatedAt: 'desc' }] },
      subscriptions: {
        include: { plan: true, address: { select: { label: true, area: true } }, _count: { select: { orders: true } } },
        orderBy: { createdAt: 'desc' },
      },
      orders: {
        include: {
          items: { orderBy: { sortOrder: 'asc' } },
          assignment: { include: { deliveryBoy: { include: { user: { select: { name: true } } } } } },
        },
        orderBy: [{ deliveryDate: 'desc' }, { createdAt: 'desc' }],
        take: 10,
      },
      payments: {
        include: { plan: { select: { name: true } } },
        orderBy: { createdAt: 'desc' },
        take: 10,
      },
      notifications: { where: { channel: 'IN_APP' }, orderBy: { createdAt: 'desc' }, take: 10 },
      _count: { select: { addresses: true, orders: true, subscriptions: true } },
    },
  });

  if (!customer) notFound();

  const [paidAgg, deliveredCount] = await Promise.all([
    prisma.payment.aggregate({ where: { userId: customer.id, status: 'SUCCESS' }, _sum: { amount: true } }),
    prisma.order.count({ where: { customerId: customer.id, status: 'DELIVERED' } }),
  ]);

  return (
    <div className="mx-auto max-w-[1240px]">
      <PageHeader
        eyebrow="Customer profile"
        title={customer.name}
        description={customer.email ? `${customer.mobile} · ${customer.email}` : customer.mobile}
        actions={
          <>
            <Link href="/admin/customers" className="btn-secondary"><ArrowLeft className="h-4 w-4" /> All customers</Link>
            <Link href={`/admin/orders?date=${formatDisplayDate(new Date(), { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).split('/').reverse().join('-')}`} className="btn-secondary"><Truck className="h-4 w-4" /> Dispatch board</Link>
          </>
        }
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total paid" value={formatINR(paidAgg._sum.amount ?? 0)} hint={`${customer._count.subscriptions} subscription${customer._count.subscriptions === 1 ? '' : 's'} lifetime`} icon={CreditCard} tone="green" />
        <StatCard label="Bowls delivered" value={deliveredCount} hint={`${customer._count.orders} orders generated`} icon={Truck} tone="gold" />
        <StatCard label="Addresses" value={customer._count.addresses} hint="Saved delivery pins." icon={MapPin} tone="blue" />
        <StatCard label="Account status" value={customer.status === 'ACTIVE' ? 'Active' : 'Inactive'} hint={`Joined ${formatDisplayDate(customer.createdAt, { timeZone: 'Asia/Kolkata' })}`} icon={UserRound} tone={customer.status === 'ACTIVE' ? 'green' : 'neutral'} />
      </div>

      <div className="mb-6 grid gap-6 lg:grid-cols-[0.8fr_1.2fr]">
        <section className="card p-5 sm:p-6">
          <h2 className="font-display text-xl font-medium text-forest-950">Contact &amp; profile</h2>
          <div className="mt-4 space-y-3 text-sm">
            <p className="flex items-center gap-2.5"><span className="grid h-8 w-8 place-items-center rounded-lg bg-forest-50 text-forest-700"><UserRound className="h-4 w-4" /></span> <span className="font-bold text-forest-950">{customer.name}</span></p>
            <p className="flex items-center gap-2.5"><span className="grid h-8 w-8 place-items-center rounded-lg bg-forest-50 text-forest-700"><Phone className="h-4 w-4" /></span> <span>{customer.mobile}</span></p>
            {customer.email && <p className="flex items-center gap-2.5"><span className="grid h-8 w-8 place-items-center rounded-lg bg-forest-50 text-forest-700"><Bell className="h-4 w-4" /></span> <span>{customer.email}</span></p>}
          </div>
          <dl className="mt-5 grid gap-3 border-t border-line pt-4 text-xs sm:grid-cols-2">
            <div>
              <dt className="font-extrabold uppercase tracking-[0.1em] text-muted">Alternate phone</dt>
              <dd className="mt-1 text-forest-950">{customer.customerProfile?.alternatePhone ?? '—'}</dd>
            </div>
            <div>
              <dt className="font-extrabold uppercase tracking-[0.1em] text-muted">Last login</dt>
              <dd className="mt-1 text-forest-950">{customer.lastLoginAt ? formatDateTimeIST(customer.lastLoginAt) : '—'}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="font-extrabold uppercase tracking-[0.1em] text-muted">Internal notes</dt>
              <dd className="mt-1 leading-relaxed text-forest-950">{customer.customerProfile?.notes ?? '—'}</dd>
            </div>
          </dl>
        </section>

        <section className="card p-5 sm:p-6">
          <h2 className="inline-flex items-center gap-2 font-display text-xl font-medium text-forest-950"><MapPin className="h-[18px] w-[18px] text-gold-600" /> Saved addresses</h2>
          {customer.addresses.length === 0 ? (
            <p className="mt-4 rounded-2xl border border-dashed border-line px-4 py-6 text-center text-sm text-muted">No addresses saved yet.</p>
          ) : (
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {customer.addresses.map((address) => (
                <div key={address.id} className="rounded-2xl border border-line p-4">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-extrabold text-forest-950">{address.label}</p>
                    {address.isDefault && <StatusBadge status="ACTIVE" label="Default" className="!px-2 !py-0.5 !text-[10px]" />}
                  </div>
                  <p className="mt-1 text-[11px] font-semibold text-forest-800">{address.fullName} · {address.mobile}</p>
                  <p className="mt-1 text-xs leading-relaxed text-muted">{formatAddress(address)}</p>
                  {address.landmark && <p className="mt-1 text-[11px] text-muted">Landmark: {address.landmark}</p>}
                  <a
                    href={`https://www.google.com/maps/search/?api=1&query=${address.latitude},${address.longitude}`}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-2 inline-flex items-center gap-1 text-[11px] font-bold text-forest-700 hover:underline"
                  >
                    <MapPin className="h-3 w-3 text-gold-600" /> {address.latitude.toFixed(5)}, {address.longitude.toFixed(5)}
                  </a>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <section className="card mb-6 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-line px-5 py-4 sm:px-6">
          <h2 className="inline-flex items-center gap-2 font-display text-xl font-medium text-forest-950"><Repeat className="h-[18px] w-[18px] text-gold-600" /> Subscriptions</h2>
          <Link href="/admin/subscriptions" className="text-xs font-extrabold text-forest-700 hover:text-forest-900">Manage subscriptions</Link>
        </div>
        {customer.subscriptions.length === 0 ? (
          <p className="px-6 py-8 text-center text-sm text-muted">No subscriptions yet.</p>
        ) : (
          <>
          <ul className="divide-y divide-line xl:hidden">
            {customer.subscriptions.map((sub) => (
              <li key={sub.id} className="space-y-2.5 p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-extrabold text-forest-950">{sub.plan.name}</p>
                    <p className="mt-0.5 text-[10px] text-muted">{sub.subscriptionNumber}</p>
                  </div>
                  <StatusBadge status={sub.status} />
                </div>
                <p className="text-xs text-forest-900">
                  <span className="font-bold text-muted">Schedule:</span> {formatDisplayDate(sub.startDate)} → {formatDisplayDate(sub.endDate)}
                </p>
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-xl bg-forest-50/60 px-3 py-2">
                    <p className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-muted">Progress</p>
                    <p className="mt-0.5 text-xs font-bold text-forest-950">{sub.deliveriesCompleted} / {sub.deliveryDaysTotal} bowls{sub.deliveriesSkipped > 0 ? ` · ${sub.deliveriesSkipped} skipped` : ''}</p>
                  </div>
                  <div className="rounded-xl bg-forest-50/60 px-3 py-2">
                    <p className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-muted">Price</p>
                    <p className="mt-0.5 text-xs font-bold text-forest-950">{formatINR(sub.plan.price)}</p>
                  </div>
                </div>
                <p className="text-xs text-muted">
                  <span className="font-bold text-forest-900">Address:</span> {sub.address.label}, {sub.address.area}
                </p>
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto xl:block">
            <table className="w-full min-w-[760px]">
              <thead className="bg-forest-50/50">
                <tr className="border-b border-line">
                  <th className="th">Plan</th>
                  <th className="th">Status</th>
                  <th className="th">Schedule</th>
                  <th className="th">Progress</th>
                  <th className="th">Address</th>
                  <th className="th">Price</th>
                </tr>
              </thead>
              <tbody>
                {customer.subscriptions.map((sub) => (
                  <tr key={sub.id} className="border-b border-line last:border-b-0">
                    <td className="td !py-3.5">
                      <p className="text-xs font-extrabold text-forest-950">{sub.plan.name}</p>
                      <p className="mt-0.5 text-[10px] text-muted">{sub.subscriptionNumber}</p>
                    </td>
                    <td className="td !py-3.5"><StatusBadge status={sub.status} /></td>
                    <td className="td !py-3.5 text-xs">{formatDisplayDate(sub.startDate)} → {formatDisplayDate(sub.endDate)}</td>
                    <td className="td !py-3.5 text-xs">{sub.deliveriesCompleted} / {sub.deliveryDaysTotal} bowls{sub.deliveriesSkipped > 0 ? ` · ${sub.deliveriesSkipped} skipped` : ''}</td>
                    <td className="td !py-3.5 text-xs text-muted">{sub.address.label}, {sub.address.area}</td>
                    <td className="td !py-3.5 text-sm font-extrabold">{formatINR(sub.plan.price)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}
      </section>

      <div className="grid gap-6 xl:grid-cols-[1.15fr_0.85fr]">
        <div className="space-y-6">
          <section className="card overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-line px-5 py-4 sm:px-6">
              <h2 className="inline-flex items-center gap-2 font-display text-xl font-medium text-forest-950"><Truck className="h-[18px] w-[18px] text-gold-600" /> Recent orders</h2>
              <span className="text-xs text-muted">Latest {customer.orders.length} orders</span>
            </div>
            {customer.orders.length === 0 ? (
              <p className="px-6 py-8 text-center text-sm text-muted">No orders generated yet.</p>
            ) : (
              <ul className="divide-y divide-line">
                {customer.orders.map((order) => (
                  <li key={order.id} className="px-5 py-4 sm:px-6">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-extrabold text-forest-950">{formatDisplayDate(order.deliveryDate, { weekday: 'short', day: 'numeric', month: 'short' })} <span className="font-semibold text-muted">· {order.orderNumber}</span></p>
                        <p className="mt-0.5 text-[11px] text-muted">{order.menuTitle} · {DELIVERY_WINDOWS[order.deliverySlot]}{order.assignment ? ` · ${order.assignment.deliveryBoy.user.name}` : ' · Unassigned'}</p>
                      </div>
                      <StatusBadge status={order.status} />
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {order.items.map((item) => (
                        <span key={item.id} className="rounded-full bg-forest-50 px-2.5 py-0.5 text-[10px] font-semibold text-forest-800">
                          {fruitEmoji(item.fruitName)} {item.fruitName} · {quantityLabel(item.quantity, item.unit)}
                        </span>
                      ))}
                    </div>
                    {order.failureReason && <p className="mt-1.5 text-[11px] text-red-600">Failure reason: {order.failureReason}</p>}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="card overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-line px-5 py-4 sm:px-6">
              <h2 className="inline-flex items-center gap-2 font-display text-xl font-medium text-forest-950"><ReceiptText className="h-[18px] w-[18px] text-gold-600" /> Recent payments</h2>
              <span className="text-xs text-muted">Latest {customer.payments.length} payments</span>
            </div>
            {customer.payments.length === 0 ? (
              <p className="px-6 py-8 text-center text-sm text-muted">No payments yet.</p>
            ) : (
              <>
              <ul className="divide-y divide-line lg:hidden">
                {customer.payments.map((payment) => (
                  <li key={payment.id} className="space-y-2 p-4 sm:p-5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-base font-extrabold text-forest-950">{formatINR(payment.amount)}</p>
                        <p className="mt-0.5 text-[11px] text-muted">{formatDateTimeIST(payment.createdAt)}</p>
                      </div>
                      <StatusBadge status={payment.status} />
                    </div>
                    <p className="text-xs text-forest-900">
                      <span className="font-bold text-muted">Plan:</span> {payment.plan?.name ?? 'Plan'} · <span className="font-bold text-muted">Method:</span> {PAYMENT_METHOD_LABEL[payment.method ?? ''] ?? payment.method ?? '—'}
                    </p>
                    {payment.failureReason && <p className="text-[11px] leading-snug text-red-600">{payment.failureReason}</p>}
                    {payment.status === 'SUCCESS' && (
                      <a href={`/api/payments/${payment.id}/receipt`} target="_blank" rel="noreferrer" className="btn-secondary btn-sm"><Download className="h-3.5 w-3.5" /> PDF receipt</a>
                    )}
                  </li>
                ))}
              </ul>
              <div className="hidden overflow-x-auto lg:block">
                <table className="w-full min-w-[640px]">
                  <thead className="bg-forest-50/50">
                    <tr className="border-b border-line">
                      <th className="th">Date</th>
                      <th className="th">Plan</th>
                      <th className="th">Method</th>
                      <th className="th">Amount</th>
                      <th className="th">Status</th>
                      <th className="th text-right">Receipt</th>
                    </tr>
                  </thead>
                  <tbody>
                    {customer.payments.map((payment) => (
                      <tr key={payment.id} className="border-b border-line last:border-b-0">
                        <td className="td !py-3 text-[11px] text-muted">{formatDateTimeIST(payment.createdAt)}</td>
                        <td className="td !py-3 text-xs font-bold">{payment.plan?.name ?? 'Plan'}</td>
                        <td className="td !py-3 text-xs">{PAYMENT_METHOD_LABEL[payment.method ?? ''] ?? payment.method ?? '—'}</td>
                        <td className="td !py-3 text-sm font-extrabold">{formatINR(payment.amount)}</td>
                        <td className="td !py-3">
                          <StatusBadge status={payment.status} />
                          {payment.failureReason && <p className="mt-1 max-w-[170px] text-[10px] leading-snug text-red-600">{payment.failureReason}</p>}
                        </td>
                        <td className="td !py-3 text-right">
                          {payment.status === 'SUCCESS' ? (
                            <a href={`/api/payments/${payment.id}/receipt`} target="_blank" rel="noreferrer" className="btn-secondary btn-sm"><Download className="h-3.5 w-3.5" /> PDF</a>
                          ) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              </>
            )}
          </section>
        </div>

        <aside className="space-y-6">
          <section className="card p-5 sm:p-6">
            <h2 className="inline-flex items-center gap-2 font-display text-xl font-medium text-forest-950"><Bell className="h-[18px] w-[18px] text-gold-600" /> Notifications</h2>
            {customer.notifications.length === 0 ? (
              <p className="mt-3 text-sm text-muted">No notifications sent yet.</p>
            ) : (
              <ul className="mt-3 space-y-3">
                {customer.notifications.map((notification) => (
                  <li key={notification.id} className="rounded-2xl border border-line p-3.5">
                    <div className="flex items-start gap-2.5">
                      <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${notification.readAt ? 'bg-line' : 'bg-gold-400'}`} />
                      <div className="min-w-0">
                        <p className="text-[13px] font-extrabold text-forest-950">{notification.title}</p>
                        <p className="mt-0.5 text-xs leading-relaxed text-muted">{notification.body}</p>
                        <p className="mt-1 text-[10px] font-semibold text-muted/80">{formatDateTimeIST(notification.createdAt)}</p>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-3xl bg-forest-950 p-5 text-white sm:p-6">
            <div className="flex items-center gap-3">
              <span className="grid h-11 w-11 place-items-center rounded-full bg-white/10 text-sm font-extrabold text-gold-300">{initials(customer.name)}</span>
              <div>
                <p className="font-display text-xl font-medium text-white">{customer.name}</p>
                <p className="text-[11px] text-forest-100/65">Customer since {formatDisplayDate(customer.createdAt, { timeZone: 'Asia/Kolkata', month: 'long', year: 'numeric' })}</p>
              </div>
            </div>
            <div className="mt-4 flex items-start gap-2 rounded-2xl border border-white/10 bg-white/[0.05] p-3.5 text-[11px] leading-relaxed text-forest-100/75">
              <CalendarDays className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold-300" />
              Sundays are never counted in any plan. Skipped and paused bowls are added to the end of the plan automatically.
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
