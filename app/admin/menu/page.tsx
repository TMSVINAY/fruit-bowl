import type { Metadata } from 'next';
import Link from 'next/link';
import { CalendarDays, ChevronRight, ListChecks, Plus, Sun } from 'lucide-react';
import { MenuCreateForm } from '@/components/menu-create-form';
import { EmptyState, PageHeader, StatusBadge } from '@/components/ui';
import { requireRole } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { formatDisplayDate, nextDeliveryDate, todayInIST } from '@/lib/scheduling';

export const metadata: Metadata = { title: 'Weekly Menu' };
export const dynamic = 'force-dynamic';

export default async function AdminMenuPage() {
  await requireRole('ADMIN');
  const today = todayInIST();
  const nextWeekStart = nextDeliveryDate(today, true);

  const menus = await prisma.weeklyMenu.findMany({
    orderBy: [{ weekStart: 'desc' }],
    include: {
      createdBy: { select: { name: true } },
      _count: { select: { items: true, orders: true } },
    },
  });

  const published = menus.find((menu) => menu.status === 'PUBLISHED') ?? null;
  const others = menus.filter((menu) => menu.id !== published?.id);

  return (
    <div className="mx-auto max-w-[1240px]">
      <PageHeader
        eyebrow="Menu builder"
        title="Weekly menus"
        description="Build a Monday–Saturday menu, publish it for customers, and keep old menus as history. Publishing a new menu archives the previous one."
        actions={<MenuCreateForm />}
      />

      <div className="mb-6 flex items-start gap-2.5 rounded-2xl border border-gold-200 bg-gold-50 px-4 py-3 text-xs leading-relaxed text-gold-700">
        <Sun className="mt-0.5 h-4 w-4 shrink-0" />
        <span>
          <span className="font-extrabold">Sunday rule:</span> menus only contain Monday to Saturday. Sunday has no items, no orders and no deliveries. Suggested next week start: <span className="font-extrabold">{formatDisplayDate(nextWeekStart, { weekday: 'long' })}</span>.
        </span>
      </div>

      {published ? (
        <section className="card mb-8 overflow-hidden">
          <div className="flex flex-col gap-4 bg-forest-950 p-6 text-white sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-gold-300">Published menu · live for customers</p>
              <h2 className="mt-2 font-display text-3xl font-medium leading-tight text-white">{published.title}</h2>
              <p className="mt-2 text-xs font-semibold text-forest-100/70">
                Valid {formatDisplayDate(published.validFrom, { weekday: 'short' })} – {formatDisplayDate(published.validTo, { weekday: 'short' })} · {published._count.items} items · {published._count.orders} orders snapshot
              </p>
            </div>
            <Link href={`/admin/menu/${published.id}`} className="btn-gold shrink-0">
              Open builder <ChevronRight className="h-4 w-4" />
            </Link>
          </div>
          <div className="grid gap-4 p-5 sm:grid-cols-3 sm:p-6">
            <div className="rounded-2xl bg-forest-50/70 p-4">
              <p className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-muted">Menu week</p>
              <p className="mt-1 text-sm font-extrabold text-forest-950">{formatDisplayDate(published.weekStart)} → {formatDisplayDate(published.weekEnd)}</p>
            </div>
            <div className="rounded-2xl bg-forest-50/70 p-4">
              <p className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-muted">Published on</p>
              <p className="mt-1 text-sm font-extrabold text-forest-950">{published.publishedAt ? formatDisplayDate(published.publishedAt, { timeZone: 'Asia/Kolkata' }) : '—'}</p>
            </div>
            <div className="rounded-2xl bg-forest-50/70 p-4">
              <p className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-muted">Created by</p>
              <p className="mt-1 text-sm font-extrabold text-forest-950">{published.createdBy.name}</p>
            </div>
          </div>
        </section>
      ) : (
        <div className="card mb-8 border-dashed">
          <EmptyState
            icon={CalendarDays}
            title="No menu is published right now"
            description="Customers cannot see a menu until one is published. Create a draft, add fruits, sprouts, dates and dry fruits for Monday to Saturday, then publish it. Publishing automatically generates today's orders if the menu covers today."
          />
        </div>
      )}

      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="font-display text-2xl font-medium text-forest-950">All menus &amp; history</h2>
        <span className="text-xs text-muted">{others.length} {others.length === 1 ? 'menu' : 'menus'}</span>
      </div>

      {menus.length === 0 ? (
        <div className="card">
          <EmptyState icon={ListChecks} title="No menus yet" description="Create your first weekly menu with the “New weekly menu” button." action={<MenuCreateForm />} />
        </div>
      ) : (
        <div className="table-shell overflow-x-auto">
          <table className="w-full min-w-[820px]">
            <thead className="bg-forest-50/60">
              <tr className="border-b border-line">
                <th className="th">Menu</th>
                <th className="th">Week</th>
                <th className="th">Valid for deliveries</th>
                <th className="th">Items</th>
                <th className="th">Status</th>
                <th className="th text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {menus.map((menu) => (
                <tr key={menu.id} className="border-b border-line last:border-b-0">
                  <td className="td !py-3.5">
                    <p className="text-sm font-extrabold text-forest-950">{menu.title}</p>
                    <p className="mt-0.5 text-[11px] text-muted">By {menu.createdBy.name} · {menu._count.orders} orders use this menu</p>
                  </td>
                  <td className="td !py-3.5 text-xs">{formatDisplayDate(menu.weekStart)} – {formatDisplayDate(menu.weekEnd)}</td>
                  <td className="td !py-3.5 text-xs">{formatDisplayDate(menu.validFrom)} – {formatDisplayDate(menu.validTo)}</td>
                  <td className="td !py-3.5 text-sm font-extrabold">{menu._count.items}</td>
                  <td className="td !py-3.5"><StatusBadge status={menu.status} /></td>
                  <td className="td !py-3.5 text-right">
                    <Link href={`/admin/menu/${menu.id}`} className="btn-secondary btn-sm">
                      {menu.status === 'ARCHIVED' ? 'View' : menu.status === 'DRAFT' ? 'Build menu' : 'Manage'} <ChevronRight className="h-3.5 w-3.5" />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
