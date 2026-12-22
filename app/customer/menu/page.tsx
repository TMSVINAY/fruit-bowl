import type { Metadata } from 'next';
import Link from 'next/link';
import { CalendarDays, Info, Leaf, Sparkles, Sun } from 'lucide-react';
import { EmptyState, PageHeader } from '@/components/ui';
import { requireRole } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { fruitEmoji, quantityLabel } from '@/lib/format';
import { formatDisplayDate, isWithin, todayInIST, weekdayName } from '@/lib/scheduling';

export const metadata: Metadata = { title: 'Weekly Menu' };
export const dynamic = 'force-dynamic';

const DAYS = [1, 2, 3, 4, 5, 6] as const;

export default async function CustomerMenuPage() {
  await requireRole('CUSTOMER');
  const today = todayInIST();

  const menus = await prisma.weeklyMenu.findMany({
    where: { status: 'PUBLISHED' },
    orderBy: { weekStart: 'asc' },
    include: {
      items: {
        orderBy: [{ dayOfWeek: 'asc' }, { sortOrder: 'asc' }],
        include: { fruit: { select: { name: true, description: true } } },
      },
    },
  });
  const menu = menus.find((item) => item.validTo >= today) ?? menus[menus.length - 1] ?? null;
  const nextMenu = menu ? menus.find((item) => item.weekStart > menu.weekStart) ?? null : null;

  const isCurrent = menu ? isWithin(today, menu.validFrom, menu.validTo) : false;
  const todayDow = today.getUTCDay();

  return (
    <div className="mx-auto max-w-[1180px]">
      <PageHeader
        eyebrow="Weekly menu"
        title={menu ? menu.title : 'Weekly menu'}
        description={
          menu
            ? `Valid ${formatDisplayDate(menu.validFrom, { weekday: 'short' })} – ${formatDisplayDate(menu.validTo, { weekday: 'short' })}. Every bowl is cut fresh on the morning of delivery.`
            : 'Our kitchen publishes a new seasonal menu every week.'
        }
        actions={<Link href="/customer/plans" className="btn-primary"><Sparkles className="h-4 w-4" /> Subscribe to this menu</Link>}
      />

      {!menu ? (
        <div className="card">
          <EmptyState
            icon={CalendarDays}
            title="No menu is published yet"
            description="The Fruit Bowl team is preparing this week's menu. Check back soon — active subscriptions will receive their bowls once the menu is published."
            action={<Link href="/customer" className="btn-secondary">Back to overview</Link>}
          />
        </div>
      ) : (
        <div className="space-y-6">
          {menu.notes && (
            <div className="flex items-start gap-2.5 rounded-2xl border border-gold-200 bg-gold-50 px-4 py-3 text-sm leading-relaxed text-gold-700">
              <Info className="mt-0.5 h-4 w-4 shrink-0" />
              <span><span className="font-extrabold">From the kitchen:</span> {menu.notes}</span>
            </div>
          )}
          {isCurrent && (
            <div className="flex items-start gap-2.5 rounded-2xl border border-forest-200 bg-forest-50 px-4 py-3 text-sm leading-relaxed text-forest-800">
              <Leaf className="mt-0.5 h-4 w-4 shrink-0" />
              <span>This is the current menu for your deliveries. The kitchen may swap a fruit for an equally fresh seasonal pick if the market runs short — you will see the exact items on each order.</span>
            </div>
          )}
          <div className="flex items-start gap-2.5 rounded-2xl border border-line bg-white px-4 py-3 text-sm leading-relaxed text-forest-800">
            <span className="mt-0.5">🥗</span>
            <span>Nutrition at a glance: fruits for vitamins, sprouts for protein and fibre, dates for natural energy, dry fruits for healthy fats. Bowls are cut at 5 AM, sealed and delivered cold.</span>
          </div>

          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {DAYS.map((day) => {
              const items = menu.items.filter((item) => item.dayOfWeek === day);
              const isToday = todayDow === day && isCurrent;
              return (
                <section key={day} style={{ animationDelay: `${(day - 1) * 70}ms` }} className={`card lift animate-fade-up p-5 ${isToday ? 'ring-2 ring-forest-300' : ''}`}>
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-gold-600">{weekdayName(day)}</p>
                      <h2 className="mt-0.5 font-display text-xl font-medium text-forest-950">{items.length > 0 ? `${items.length} fresh ${items.length === 1 ? 'pick' : 'picks'}` : 'Chef’s seasonal bowl'}</h2>
                    </div>
                    {isToday && <span className="inline-flex items-center gap-1.5 rounded-full bg-forest-900 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-[0.12em] text-gold-300"><span aria-hidden className="live-dot h-1.5 w-1.5 rounded-full bg-gold-300 text-gold-300" /> Today</span>}
                  </div>

                  {items.length === 0 ? (
                    <p className="mt-4 rounded-xl bg-forest-50/60 px-3.5 py-3 text-xs leading-relaxed text-muted">
                      No specific fruits are listed for this day. Our kitchen will pack a fresh seasonal mix.
                    </p>
                  ) : (
                    <ul className="mt-4 space-y-3">
                      {items.map((item) => (
                        <li key={item.id} className="flex items-start gap-3 rounded-xl border border-line p-3">
                          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-forest-50 text-lg">{fruitEmoji(item.fruitName)}</span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-baseline justify-between gap-2">
                              <p className="text-sm font-extrabold text-forest-950">{item.fruitName}</p>
                              <p className="shrink-0 text-[11px] font-extrabold text-forest-700">{quantityLabel(item.quantity, item.unit)}</p>
                            </div>
                            {(item.description || item.fruit.description) && (
                              <p className="mt-0.5 text-[11px] leading-relaxed text-muted">{item.description || item.fruit.description}</p>
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              );
            })}

            <section style={{ animationDelay: '420ms' }} className="flex animate-fade-up flex-col justify-between rounded-3xl border border-dashed border-gold-300 bg-gold-50/60 p-5">
              <div>
                <span className="grid h-11 w-11 place-items-center rounded-2xl bg-white text-gold-600 shadow-sm"><Sun className="h-5 w-5" /></span>
                <p className="mt-4 text-[11px] font-extrabold uppercase tracking-[0.16em] text-gold-700">Sunday</p>
                <h2 className="mt-1 font-display text-2xl font-medium text-forest-950">No delivery. Never counted.</h2>
                <p className="mt-2 text-sm leading-relaxed text-muted">
                  Sunday is a complete rest day for our farmers, kitchen and delivery partners. A weekly plan always gives 6 actual bowls, and a monthly plan always gives 30 actual bowls — Sundays simply extend your end date.
                </p>
              </div>
              <p className="mt-5 text-[11px] font-semibold text-gold-700">Menu runs Monday to Saturday only.</p>
            </section>
            {nextMenu && (
              <section style={{ animationDelay: '490ms' }} className="flex animate-fade-up flex-col justify-between rounded-3xl border border-forest-200 bg-forest-50/70 p-5">
                <div>
                  <p className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-forest-600">Coming next</p>
                  <h2 className="mt-2 font-display text-2xl font-medium text-forest-950">{nextMenu.title}</h2>
                  <p className="mt-2 text-sm leading-relaxed text-muted">
                    Valid {formatDisplayDate(nextMenu.validFrom, { weekday: 'short' })} – {formatDisplayDate(nextMenu.validTo, { weekday: 'short' })}. Published early so you can plan ahead.
                  </p>
                </div>
                <p className="mt-5 text-[11px] font-semibold text-forest-700">Check back here when the week begins.</p>
              </section>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
