import type { Metadata } from 'next';
import Link from 'next/link';
import { Prisma } from '@prisma/client';
import { MapPin, Search, Users } from 'lucide-react';
import { EmptyState, PageHeader, StatCard, StatusBadge } from '@/components/ui';
import { requireRole } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { formatINR, initials } from '@/lib/format';
import { formatDisplayDate } from '@/lib/scheduling';

export const metadata: Metadata = { title: 'Customers' };
export const dynamic = 'force-dynamic';

export default async function AdminCustomersPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  await requireRole('ADMIN');
  const params = await searchParams;
  const q = (params.q ?? '').trim();

  const where: Prisma.UserWhereInput = {
    role: 'CUSTOMER',
    ...(q
      ? {
          OR: [
            { name: { contains: q, mode: 'insensitive' } },
            { email: { contains: q, mode: 'insensitive' } },
            { mobile: { contains: q } },
          ],
        }
      : {}),
  };

  const [customers, totalCustomers, activePlansCount] = await Promise.all([
    prisma.user.findMany({
      where,
      include: {
        subscriptions: {
          where: { status: { in: ['ACTIVE', 'PAUSED'] } },
          include: { plan: { select: { name: true } } },
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
        _count: { select: { addresses: true, orders: true, subscriptions: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    }),
    prisma.user.count({ where: { role: 'CUSTOMER' } }),
    prisma.subscription.count({ where: { status: { in: ['ACTIVE', 'PAUSED'] } } }),
  ]);

  const ids = customers.map((customer) => customer.id);
  const paid = ids.length
    ? await prisma.payment.groupBy({
        by: ['userId'],
        where: { userId: { in: ids }, status: 'SUCCESS' },
        _sum: { amount: true },
      })
    : [];
  const paidMap = new Map(paid.map((row) => [row.userId, Number(row._sum.amount ?? 0)]));

  return (
    <div className="mx-auto max-w-[1300px]">
      <PageHeader
        eyebrow="Customers"
        title="Customer directory"
        description="Profiles, plans, delivery addresses and payment history for every Fruit Bowl customer."
      />

      <div className="mb-5 grid gap-4 sm:grid-cols-3">
        <StatCard label="Total customers" value={totalCustomers} hint="Registered customer accounts." icon={Users} tone="green" />
        <StatCard label="Active / paused plans" value={activePlansCount} hint="Subscriptions currently running." icon={MapPin} tone="gold" />
        <StatCard label="Showing" value={customers.length} hint={q ? `Results for “${q}”` : 'Latest customers first.'} icon={Search} tone="blue" />
      </div>

      <div className="card mb-5 flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
        <form method="GET" action="/admin/customers" className="flex flex-1 flex-wrap items-center gap-2">
          <div className="relative min-w-[220px] flex-1 sm:max-w-sm">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted/70" />
            <input name="q" defaultValue={q} className="input pl-10" placeholder="Search name, mobile or email" aria-label="Search customers" />
          </div>
          <button type="submit" className="btn-primary btn-sm">Search</button>
          {q && <Link href="/admin/customers" className="btn-ghost btn-sm">Clear</Link>}
        </form>
        <p className="text-xs text-muted">Showing up to 100 customers.</p>
      </div>

      {customers.length === 0 ? (
        <div className="card">
          <EmptyState icon={Users} title={q ? 'No customers found' : 'No customers yet'} description={q ? 'Try a different name, mobile number or email.' : 'New registrations from the customer sign-up page will appear here.'} action={q ? <Link href="/admin/customers" className="btn-secondary">Clear search</Link> : undefined} />
        </div>
      ) : (
        <>
          {/* Compact cards on phones and tablets: no sideways scrolling. */}
          <div className="grid gap-3 sm:grid-cols-2 xl:hidden">
            {customers.map((customer) => {
              const activeSub = customer.subscriptions[0];
              return (
                <article key={customer.id} className="card p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-forest-100 text-[11px] font-extrabold text-forest-800">{initials(customer.name)}</span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-extrabold text-forest-950">{customer.name}</p>
                        <p className="mt-0.5 break-words text-[11px] leading-snug text-muted">{customer.mobile}{customer.email ? ` · ${customer.email}` : ''}</p>
                      </div>
                    </div>
                    <Link href={`/admin/customers/${customer.id}`} className="btn-secondary btn-sm shrink-0">View</Link>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1.5">
                    {activeSub ? (
                      <>
                        <span className="rounded-full bg-forest-50 px-2.5 py-1 text-[11px] font-bold text-forest-800">{activeSub.plan.name}</span>
                        <StatusBadge status={activeSub.status} className="!px-2 !py-0.5 !text-[10px]" />
                      </>
                    ) : (
                      <span className="text-[11px] text-muted">No active plan</span>
                    )}
                    <span className="text-[11px] text-muted">Joined {formatDisplayDate(customer.createdAt, { timeZone: 'Asia/Kolkata' })}</span>
                  </div>

                  <div className="mt-3 grid grid-cols-3 gap-2 border-t border-line pt-3 text-center">
                    <div className="min-w-0 rounded-xl bg-forest-50/60 px-1.5 py-2">
                      <p className="font-display text-lg font-semibold leading-none text-forest-950">{customer._count.addresses}</p>
                      <p className="mt-1 text-[9px] font-extrabold uppercase tracking-[0.02em] text-muted">Addresses</p>
                    </div>
                    <div className="min-w-0 rounded-xl bg-forest-50/60 px-1.5 py-2">
                      <p className="font-display text-lg font-semibold leading-none text-forest-950">{customer._count.orders}</p>
                      <p className="mt-1 text-[9px] font-extrabold uppercase tracking-[0.02em] text-muted">Orders</p>
                    </div>
                    <div className="min-w-0 rounded-xl bg-forest-50/60 px-1.5 py-2">
                      <p className="break-words font-display text-base font-semibold leading-tight text-forest-950">{formatINR(paidMap.get(customer.id) ?? 0)}</p>
                      <p className="mt-1 text-[9px] font-extrabold uppercase tracking-[0.02em] text-muted">Total paid</p>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          {/* Compact table on large screens: fits the card without sideways scroll. */}
          <div className="table-shell hidden overflow-x-auto xl:block">
            <table className="w-full">
              <thead className="bg-forest-50/60">
                <tr className="border-b border-line">
                  <th className="th !px-3 !py-2.5">Customer</th>
                  <th className="th !px-3 !py-2.5">Current plan</th>
                  <th className="th !px-3 !py-2.5">Addresses</th>
                  <th className="th !px-3 !py-2.5">Orders</th>
                  <th className="th !px-3 !py-2.5">Total paid</th>
                  <th className="th !px-3 !py-2.5 text-right">Profile</th>
                </tr>
              </thead>
              <tbody>
                {customers.map((customer) => {
                  const activeSub = customer.subscriptions[0];
                  return (
                    <tr key={customer.id} className="border-b border-line last:border-b-0">
                      <td className="td !px-3 !py-2.5">
                        <div className="flex items-center gap-2.5">
                          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-forest-100 text-[10px] font-extrabold text-forest-800">{initials(customer.name)}</span>
                          <div className="min-w-0">
                            <p className="text-sm font-extrabold text-forest-950">{customer.name}</p>
                            <p className="mt-0.5 text-[11px] text-muted">{customer.mobile}{customer.email ? ` · ${customer.email}` : ''}</p>
                            <p className="mt-0.5 text-[10px] text-muted">Joined {formatDisplayDate(customer.createdAt, { timeZone: 'Asia/Kolkata' })}</p>
                          </div>
                        </div>
                      </td>
                      <td className="td !px-3 !py-2.5">
                        {activeSub ? (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-extrabold text-forest-950">{activeSub.plan.name}</span>
                            <StatusBadge status={activeSub.status} className="!px-2 !py-0.5 !text-[10px]" />
                          </div>
                        ) : (
                          <span className="text-xs text-muted">No active plan</span>
                        )}
                      </td>
                      <td className="td !px-3 !py-2.5 text-sm font-extrabold">{customer._count.addresses}</td>
                      <td className="td !px-3 !py-2.5 text-sm font-extrabold">{customer._count.orders}</td>
                      <td className="td !px-3 !py-2.5 text-sm font-extrabold">{formatINR(paidMap.get(customer.id) ?? 0)}</td>
                      <td className="td !px-3 !py-2.5 text-right">
                        <Link href={`/admin/customers/${customer.id}`} className="btn-secondary btn-sm whitespace-nowrap">View profile</Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
