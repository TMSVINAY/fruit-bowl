import type { Metadata } from 'next';
import Link from 'next/link';
import { Prisma, type SubscriptionStatus } from '@prisma/client';
import { Search, Repeat } from 'lucide-react';
import { SubscriptionActions } from '@/components/subscription-actions';
import { Alert, EmptyState, PageHeader, StatusBadge } from '@/components/ui';
import { requireRole } from '@/lib/auth';
import { DELIVERY_SLOTS, SUBSCRIPTION_STATUS_LABEL } from '@/lib/constants';
import { prisma } from '@/lib/db';
import { formatINR, percent } from '@/lib/format';
import { formatDisplayDate } from '@/lib/scheduling';

export const metadata: Metadata = { title: 'Subscriptions' };
export const dynamic = 'force-dynamic';

const STATUSES: SubscriptionStatus[] = ['PENDING', 'ACTIVE', 'PAUSED', 'EXPIRED', 'CANCELLED'];

export default async function AdminSubscriptionsPage({ searchParams }: { searchParams: Promise<{ status?: string; q?: string }> }) {
  await requireRole('ADMIN');
  const params = await searchParams;
  const statusFilter = STATUSES.includes(params.status as SubscriptionStatus) ? (params.status as SubscriptionStatus) : undefined;
  const q = (params.q ?? '').trim();

  const where: Prisma.SubscriptionWhereInput = {
    ...(statusFilter ? { status: statusFilter } : {}),
    ...(q
      ? {
          OR: [
            { subscriptionNumber: { contains: q, mode: 'insensitive' } },
            { user: { name: { contains: q, mode: 'insensitive' } } },
            { user: { email: { contains: q, mode: 'insensitive' } } },
            { user: { mobile: { contains: q } } },
          ],
        }
      : {}),
  };

  const [subscriptions, grouped] = await Promise.all([
    prisma.subscription.findMany({
      where,
      include: {
        user: { select: { name: true, email: true, mobile: true } },
        plan: true,
        address: { select: { label: true, area: true, city: true, pincode: true } },
        _count: { select: { orders: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    }),
    prisma.subscription.groupBy({ by: ['status'], _count: { _all: true } }),
  ]);

  const counts: Record<string, number> = { ALL: grouped.reduce((sum, row) => sum + row._count._all, 0) };
  for (const row of grouped) counts[row.status] = row._count._all;

  function filterHref(status?: string): string {
    const search = new URLSearchParams();
    if (status) search.set('status', status);
    if (q) search.set('q', q);
    const query = search.toString();
    return query ? `/admin/subscriptions?${query}` : '/admin/subscriptions';
  }

  return (
    <div className="mx-auto max-w-[1340px]">
      <PageHeader
        eyebrow="Subscriptions"
        title="Plans & lifecycle"
        description="Pause, resume, cancel, renew or activate plans. Offline actions record a real payment — nothing activates without a payment record."
        actions={<Link href="/admin/plans" className="btn-secondary">Plans &amp; pricing</Link>}
      />

      <div className="card mb-5 p-4 sm:p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap gap-1.5">
            <Link
              href={filterHref(undefined)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${!statusFilter ? 'bg-forest-900 text-white' : 'bg-forest-50 text-forest-800 hover:bg-forest-100'}`}
            >
              All ({counts.ALL ?? 0})
            </Link>
            {STATUSES.map((status) => (
              <Link
                key={status}
                href={filterHref(status)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${statusFilter === status ? 'bg-forest-900 text-white' : 'bg-forest-50 text-forest-800 hover:bg-forest-100'}`}
              >
                {SUBSCRIPTION_STATUS_LABEL[status]} ({counts[status] ?? 0})
              </Link>
            ))}
          </div>
          <form method="GET" action="/admin/subscriptions" className="flex items-center gap-2">
            {statusFilter && <input type="hidden" name="status" value={statusFilter} />}
            <div className="relative flex-1 lg:w-64">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted/70" />
              <input name="q" defaultValue={q} className="input pl-10" placeholder="Name, mobile, email, plan no." aria-label="Search subscriptions" />
            </div>
            <button type="submit" className="btn-secondary">Search</button>
            {(q || statusFilter) && <Link href="/admin/subscriptions" className="btn-ghost btn-sm">Clear</Link>}
          </form>
        </div>
      </div>

      {subscriptions.length === 0 ? (
        <div className="card">
          <EmptyState icon={Repeat} title="No subscriptions match" description="Try a different status filter or search term." action={q || statusFilter ? <Link href="/admin/subscriptions" className="btn-secondary">Clear filters</Link> : undefined} />
        </div>
      ) : (
        <div className="table-shell overflow-x-auto">
          <table className="w-full min-w-[1120px]">
            <thead className="bg-forest-50/60">
              <tr className="border-b border-line">
                <th className="th">Customer</th>
                <th className="th">Plan</th>
                <th className="th">Status</th>
                <th className="th">Schedule</th>
                <th className="th">Progress</th>
                <th className="th">Address</th>
                <th className="th">Price</th>
                <th className="th text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {subscriptions.map((sub) => {
                const progress = percent(sub.deliveriesCompleted, sub.deliveryDaysTotal);
                return (
                  <tr key={sub.id} className="border-b border-line last:border-b-0">
                    <td className="td !py-3.5">
                      <p className="text-sm font-extrabold text-forest-950">{sub.user.name}</p>
                      <p className="mt-0.5 text-[11px] text-muted">{sub.user.mobile}{sub.user.email ? ` · ${sub.user.email}` : ''}</p>
                      <p className="mt-0.5 text-[10px] font-semibold text-muted/80">{sub.subscriptionNumber}</p>
                    </td>
                    <td className="td !py-3.5">
                      <p className="text-xs font-extrabold text-forest-950">{sub.plan.name}</p>
                      <p className="mt-0.5 text-[10px] text-muted">{sub.deliveryDaysTotal} days · {DELIVERY_SLOTS[sub.deliverySlot]}</p>
                    </td>
                    <td className="td !py-3.5">
                      <StatusBadge status={sub.status} />
                      {sub.status === 'PAUSED' && sub.pausedFrom && <p className="mt-1 text-[10px] text-muted">From {formatDisplayDate(sub.pausedFrom)}</p>}
                      {sub.status === 'CANCELLED' && sub.cancelReason && <p className="mt-1 max-w-[150px] text-[10px] leading-snug text-muted">{sub.cancelReason}</p>}
                    </td>
                    <td className="td !py-3.5 text-xs">
                      <p>{formatDisplayDate(sub.startDate)} → {formatDisplayDate(sub.endDate)}</p>
                      <p className="mt-0.5 text-[10px] text-muted">{sub._count.orders} order{sub._count.orders === 1 ? '' : 's'} generated</p>
                    </td>
                    <td className="td !py-3.5">
                      <p className="text-xs font-extrabold text-forest-950">{sub.deliveriesCompleted} / {sub.deliveryDaysTotal}</p>
                      <div className="mt-1.5 h-1.5 w-24 overflow-hidden rounded-full bg-forest-50">
                        <div className="h-full rounded-full bg-forest-600" style={{ width: `${progress}%` }} />
                      </div>
                      {sub.deliveriesSkipped > 0 && <p className="mt-1 text-[10px] text-muted">{sub.deliveriesSkipped} skipped</p>}
                    </td>
                    <td className="td !py-3.5 text-[11px] leading-relaxed text-muted">
                      <span className="font-bold text-forest-900">{sub.address.label}</span><br />
                      {sub.address.area}, {sub.address.city} {sub.address.pincode}
                    </td>
                    <td className="td !py-3.5 text-sm font-extrabold">{formatINR(sub.plan.price)}</td>
                    <td className="td !py-3.5 text-right align-top">
                      <SubscriptionActions subscriptionId={sub.id} status={sub.status} price={Number(sub.plan.price)} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <Alert tone="info" className="mt-5">
        <span className="font-extrabold">Offline payments:</span> “Activate offline” and “Renew offline” record a successful offline payment (cash or bank transfer) for the current plan price, then activate or extend the plan. Customers are notified and the action is written to the activity log. Online renewals happen in the customer panel through Razorpay.
      </Alert>
    </div>
  );
}
