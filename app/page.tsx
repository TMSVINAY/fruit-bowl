import Link from 'next/link';
import type { CSSProperties } from 'react';
import {
  ArrowRight,
  CalendarDays,
  Check,
  Clock,
  CreditCard,
  Leaf,
  MapPin,
  PauseCircle,
  ShieldCheck,
  Sparkles,
  Star,
  Truck,
} from 'lucide-react';
import { Logo } from '@/components/logo';
import { MotionRoot } from '@/components/landing-motion';
import { prisma } from '@/lib/db';
import { BOWL_SIZE_LABEL, BRAND, DELIVERY_WINDOWS } from '@/lib/constants';
import { formatINR, fruitEmoji, quantityLabel } from '@/lib/format';
import { formatDisplayDate, todayInIST, weekdayName } from '@/lib/scheduling';
import { PLAN_INCLUDES, PRODUCT_CATEGORIES, PRODUCT_CATEGORY_KEYS } from '@/lib/constants';

export const dynamic = 'force-dynamic';

const STEPS = [
  {
    icon: Sparkles,
    title: 'Choose your plan',
    text: 'Weekly (6 bowls) or monthly (30 actual bowls). Petite, Classic or Family size.',
  },
  {
    icon: MapPin,
    title: 'Pin your address',
    text: 'Drop your exact map pin, save multiple addresses and pick a delivery window.',
  },
  {
    icon: CreditCard,
    title: 'Pay securely',
    text: 'Razorpay checkout with server-side verification. Your plan activates only after payment is confirmed.',
  },
  {
    icon: Truck,
    title: 'Fresh bowls arrive',
    text: 'Monday to Saturday, packed fresh every morning with fruits, sprouts, dates and dry fruits.',
  },
];

const CATEGORY_SAMPLES: Record<string, string[]> = {
  FRUITS: ['Apple', 'Papaya', 'Mango', 'Kiwi', 'Pomegranate'],
  SPROUTS: ['Moong sprouts', 'Mixed sprouts', 'Chana sprouts'],
  DATES: ['Medjool dates', 'Kimia dates', 'Arabian dates'],
  DRY_FRUITS: ['Almonds', 'Cashews', 'Walnuts', 'Pistachios', 'Raisins'],
};

const VALUES = [
  { icon: Leaf, title: 'Cut fresh each morning', text: 'Seasonal fruit, fresh sprouts, soft dates and dry fruits — washed, portioned and packed the same day.' },
  { icon: CalendarDays, title: 'Sundays never count', text: 'Weekly plans give 6 real bowls. Monthly plans give 30 real bowls.' },
  { icon: PauseCircle, title: 'Pause or skip freely', text: 'Travelling? Skipped and paused bowls move to the end of your plan.' },
  { icon: ShieldCheck, title: 'Verified payments', text: 'Every payment is checked on our server before a plan goes live.' },
];

const TICKER = [
  '🍓 Cut fresh at 5 AM',
  '❄️ Sealed cold',
  '🚚 Monday to Saturday',
  '🌿 Sundays never count',
  '🥗 Fruits · Sprouts · Dates · Dry fruits',
  '✨ Pause or skip anytime',
  '📍 Exact map pin delivery',
];

function PlanCard({ plan, delay = 0 }: { plan: { id: string; name: string; description: string | null; durationType: string; bowlSize: string; deliveryDays: number; price: number; slug: string }; delay?: number }) {
  const isMonthly = plan.durationType === 'MONTHLY';
  const perDay = plan.deliveryDays > 0 ? plan.price / plan.deliveryDays : 0;
  const includes = PLAN_INCLUDES[isMonthly ? 'monthly' : 'weekly'];
  return (
    <div data-reveal style={{ '--reveal-delay': `${delay}ms` } as CSSProperties} className={`lift relative flex flex-col rounded-3xl border p-6 ${isMonthly ? 'border-forest-900 bg-forest-950 text-white shadow-soft' : 'border-line bg-white'}`}>
      {isMonthly && (
        <span className="absolute -top-3 left-6 rounded-full bg-gold-400 px-3 py-1 text-[10px] font-extrabold uppercase tracking-[0.14em] text-forest-950">
          Best value
        </span>
      )}
      <p className={`text-[10px] font-extrabold uppercase tracking-[0.18em] ${isMonthly ? 'text-gold-300' : 'text-gold-600'}`}>
        {isMonthly ? 'Monthly · 30 bowls' : 'Weekly · 6 bowls'}
      </p>
      <h3 className={`mt-2 font-display text-2xl font-medium ${isMonthly ? 'text-white' : 'text-forest-950'}`}>{plan.name}</h3>
      <p className={`mt-1 text-xs font-bold uppercase tracking-[0.12em] ${isMonthly ? 'text-forest-100/60' : 'text-muted'}`}>
        {BOWL_SIZE_LABEL[plan.bowlSize] ?? plan.bowlSize}
      </p>
      <div className="mt-5 flex items-end gap-2">
        <span className={`font-display text-[2.6rem] font-semibold leading-none tracking-[-0.03em] ${isMonthly ? 'text-white' : 'text-forest-950'}`}>{formatINR(plan.price)}</span>
        <span className={`pb-1 text-xs ${isMonthly ? 'text-forest-100/60' : 'text-muted'}`}>/ {plan.deliveryDays} bowls</span>
      </div>
      <p className={`mt-1 text-xs ${isMonthly ? 'text-gold-300' : 'text-gold-700'}`}>About {formatINR(perDay)} per bowl</p>
      {plan.description && <p className={`mt-3 text-sm leading-relaxed ${isMonthly ? 'text-forest-100/70' : 'text-muted'}`}>{plan.description}</p>}
      <ul className="mt-5 flex-1 space-y-2.5">
        {includes.map((item) => (
          <li key={item} className={`flex items-start gap-2 text-[13px] ${isMonthly ? 'text-forest-100/85' : 'text-forest-900'}`}>
            <Check className={`mt-0.5 h-4 w-4 shrink-0 ${isMonthly ? 'text-gold-300' : 'text-forest-600'}`} />
            {item}
          </li>
        ))}
      </ul>
      <Link
        href={`/register`}
        className={`mt-6 inline-flex items-center justify-center gap-2 rounded-full px-5 py-3 text-sm font-bold transition ${isMonthly ? 'bg-gold-400 text-forest-950 hover:bg-gold-300' : 'bg-forest-900 text-white hover:bg-forest-800'}`}
      >
        Start with {plan.name} <ArrowRight className="h-4 w-4" />
      </Link>
    </div>
  );
}

export default async function LandingPage() {
  const today = todayInIST();
  const [menus, plans] = await Promise.all([
    prisma.weeklyMenu.findMany({
      where: { status: 'PUBLISHED' },
      orderBy: { weekStart: 'asc' },
      include: {
        items: {
          orderBy: [{ dayOfWeek: 'asc' }, { sortOrder: 'asc' }],
          include: { fruit: { select: { name: true } } },
        },
      },
    }),
    prisma.subscriptionPlan.findMany({
      where: { isActive: true },
      orderBy: [{ durationType: 'asc' }, { sortOrder: 'asc' }],
    }),
  ]);
  const menu = menus.find((item) => item.validTo >= today) ?? menus[menus.length - 1] ?? null;
  const nextMenu = menu ? menus.find((item) => item.weekStart > menu.weekStart) ?? null : null;

  const plainPlans = plans.map((plan) => ({
    id: plan.id,
    name: plan.name,
    description: plan.description,
    durationType: plan.durationType as string,
    bowlSize: plan.bowlSize as string,
    deliveryDays: plan.deliveryDays,
    price: Number(plan.price),
    slug: plan.slug,
  }));
  const weeklyPlans = plainPlans.filter((plan) => plan.durationType === 'WEEKLY');
  const monthlyPlans = plainPlans.filter((plan) => plan.durationType === 'MONTHLY');

  const menuDays = menu ? [1, 2, 3, 4, 5, 6].map((day) => ({
    day,
    name: weekdayName(day),
    items: menu.items.filter((item) => item.dayOfWeek === day),
  })) : [];

  const menuRange = menu ? `${formatDisplayDate(menu.validFrom, { month: 'short', day: 'numeric' })} – ${formatDisplayDate(menu.validTo, { month: 'short', day: 'numeric' })}` : null;

  return (
    <MotionRoot className="min-h-screen bg-cream">
      {/* Header */}
      <header className="sticky top-0 z-40 border-b border-line/70 bg-cream/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-[1240px] items-center justify-between gap-2 px-4 sm:h-[72px] sm:px-8">
          <Logo />
          <nav className="hidden items-center gap-8 text-sm font-bold text-forest-900 md:flex">
            <a href="#how" className="transition hover:text-forest-600">How it works</a>
            <a href="#menu" className="transition hover:text-forest-600">This week&apos;s menu</a>
            <a href="#plans" className="transition hover:text-forest-600">Plans</a>
            <a href="#inside" className="transition hover:text-forest-600">What&apos;s inside</a>
          </nav>
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <Link href="/login" className="whitespace-nowrap rounded-full px-2 py-2 text-xs font-bold text-forest-900 transition hover:bg-forest-50 sm:px-4 sm:text-sm">Sign in</Link>
            <Link href="/register" className="btn-primary whitespace-nowrap !px-3 !py-2 !text-xs sm:!px-5 sm:!py-2.5 sm:!text-sm">Get started <ArrowRight className="hidden h-4 w-4 sm:block" /></Link>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="relative overflow-hidden">
        <div className="pointer-events-none absolute inset-0 hero-grid" />
        <div className="pointer-events-none absolute -left-40 top-10 h-[26rem] w-[26rem] rounded-full bg-forest-100/70 blur-3xl animate-aurora" />
        <div className="pointer-events-none absolute -right-32 top-40 h-[24rem] w-[24rem] rounded-full bg-gold-100/70 blur-3xl animate-aurora-slow" />
        <div className="pointer-events-none absolute -top-24 left-1/3 h-72 w-72 rounded-full bg-emerald-200/40 blur-3xl animate-aurora" style={{ animationDelay: '-7s' }} />
        <div className="relative mx-auto grid max-w-[1240px] items-center gap-12 px-5 pb-16 pt-14 sm:px-8 lg:grid-cols-[1.05fr_0.95fr] lg:pb-24 lg:pt-20">
          <div>
            <div className="inline-flex max-w-full items-center gap-2 rounded-full border border-gold-200 bg-white/80 px-3 py-1.5 text-[10px] font-extrabold uppercase tracking-[0.14em] text-gold-700 shadow-sm backdrop-blur sm:px-4 sm:text-[11px] sm:tracking-[0.17em]">
              <Star className="h-3.5 w-3.5 shrink-0 fill-gold-400 text-gold-400" /> <span>{BRAND.city}&apos;s daily bowl ritual</span>
              <span className="live-dot h-2 w-2 rounded-full bg-gold-500 text-gold-500" aria-hidden />
            </div>
            <h1 className="mt-6 font-display text-[2.35rem] font-medium leading-[1.02] tracking-[-0.035em] text-forest-950 min-[400px]:text-[2.9rem] sm:text-[3.7rem] lg:text-[4.2rem]">
              A nourishing bowl,<br />
              <span className="text-shimmer italic">delivered like clockwork.</span>
            </h1>
            <p className="mt-6 max-w-xl text-base leading-relaxed text-muted sm:text-[17px]">
              Seasonal fruits, fresh sprouts, soft dates and premium dry fruits — washed, portioned every morning and brought to your door Monday to Saturday. Weekly and monthly plans that never count Sundays — and let you pause or skip anytime.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link href="/register" className="btn-primary btn-sheen animate-glow-green !px-6 !py-3.5 !text-[15px]">Start your daily bowl <ArrowRight className="h-4 w-4" /></Link>
              <a href="#menu" className="btn-secondary btn-sheen !px-6 !py-3.5 !text-[15px]">See this week&apos;s menu</a>
            </div>
            <div className="mt-9 flex flex-wrap items-center gap-x-7 gap-y-3 text-xs font-bold text-forest-800">
              <span className="inline-flex items-center gap-2"><Check className="h-4 w-4 text-forest-600" /> Fruits, sprouts, dates &amp; dry fruits</span>
              <span className="inline-flex items-center gap-2"><Check className="h-4 w-4 text-forest-600" /> Sundays never counted</span>
              <span className="inline-flex items-center gap-2"><Check className="h-4 w-4 text-forest-600" /> Secure Razorpay payments</span>
            </div>
          </div>

          <div className="relative mx-auto w-full max-w-[520px]">
            <div className="absolute inset-0 -rotate-3 rounded-[2.5rem] bg-forest-900/95" />
            <div className="relative overflow-hidden rounded-[2.5rem] border border-white/20 shadow-soft">
              <img src="/images/hero-bowl.jpg" alt="A fresh bowl with fruits, sprouts, dates and dry fruits" className="h-[420px] w-full object-cover sm:h-[500px]" />
              <div className="absolute inset-x-4 bottom-4 rounded-2xl border border-white/30 bg-white/90 p-4 backdrop-blur">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-gold-700">Next delivery</p>
                    <p className="mt-0.5 text-sm font-extrabold text-forest-950">Tomorrow · {DELIVERY_WINDOWS.MORNING}</p>
                  </div>
                  <span className="grid h-11 w-11 place-items-center rounded-2xl bg-forest-900 text-gold-300"><Truck className="h-5 w-5" /></span>
                </div>
                <div className="mt-3 flex items-center gap-2 text-[11px] font-bold text-forest-800">
                  <Clock className="h-3.5 w-3.5 text-forest-600" /> Cut at 5 AM · At your door by 9 AM
                </div>
              </div>
            </div>
            <div className="absolute -right-3 top-8 hidden rotate-2 rounded-2xl border border-line bg-white px-4 py-3 shadow-card sm:block">
              <p className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-muted">Today</p>
              <p className="font-display text-lg font-semibold text-forest-950">{weekdayName(today.getUTCDay())}</p>
              <p className="text-[11px] font-bold text-forest-600">{today.getUTCDay() === 0 ? 'Sunday · Rest day' : 'Delivery day'}</p>
            </div>
            <span aria-hidden className="absolute -left-6 top-16 hidden h-12 w-12 place-items-center rounded-2xl border border-line bg-white text-2xl shadow-card animate-float-soft sm:grid">🍓</span>
            <span aria-hidden className="absolute -left-3 bottom-44 hidden h-11 w-11 place-items-center rounded-2xl border border-line bg-white text-xl shadow-card animate-float-soft sm:grid" style={{ animationDelay: '-2.2s' }}>🫐</span>
            <span aria-hidden className="absolute -right-7 bottom-36 hidden h-12 w-12 place-items-center rounded-2xl border border-line bg-white text-2xl shadow-card animate-float-soft sm:grid" style={{ animationDelay: '-4s' }}>🥝</span>
          </div>
        </div>
      </section>

      {/* Live promise ticker */}
      <section aria-hidden className="overflow-hidden border-y border-forest-800 bg-forest-950 text-forest-50">
        <div className="marquee-mask flex overflow-hidden py-3">
          <div className="animate-marquee flex shrink-0 items-center gap-8 whitespace-nowrap pr-8 text-[11px] font-extrabold uppercase tracking-[0.2em]">
            {[...TICKER, ...TICKER].map((item, index) => (
              <span key={`${item}-${index}`} className="inline-flex items-center gap-8">
                {item}
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-gold-400" />
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* Value strip */}
      <section className="border-b border-line bg-white">
        <div className="mx-auto grid max-w-[1240px] gap-6 px-5 py-10 sm:grid-cols-2 sm:px-8 lg:grid-cols-4">
          {VALUES.map((item, index) => (
            <div key={item.title} data-reveal style={{ '--reveal-delay': `${index * 90}ms` } as CSSProperties} className="group flex items-start gap-3.5">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-forest-50 text-forest-700 transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:scale-110"><item.icon className="h-5 w-5" strokeWidth={1.8} /></span>
              <div>
                <p className="text-sm font-extrabold text-forest-950">{item.title}</p>
                <p className="mt-1 text-xs leading-relaxed text-muted">{item.text}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Freshness promise */}
      <section className="mx-auto max-w-[1240px] px-5 py-16 sm:px-8">
        <div className="grid items-stretch gap-8 lg:grid-cols-[1fr_1fr]">
          <div data-reveal>
            <p className="eyebrow">Freshness promise</p>
            <h2 className="section-title mt-3">Cut at dawn. Sealed and tracked.</h2>
            <p className="mt-3 text-sm leading-relaxed text-muted">
              Every bowl is prepared in small batches each morning and reaches your door with a clear record of what it contains and when it was cut.
            </p>
          </div>
          <ul className="grid gap-3 sm:grid-cols-2">
            {[
              { title: 'Cut at 5 AM', text: 'Fruits are washed, cut and portioned the same morning.' },
              { title: 'Sealed bowls', text: 'Each bowl is sealed and kept cold from kitchen to door.' },
              { title: 'FSSAI-licensed kitchen', text: 'Our kitchen follows licensed food-safety standards.' },
              { title: 'QR traceability', text: 'Scan the bowl to see its cut time and batch.' },
              { title: 'Local sourcing', text: 'Produce comes from local farms and trusted markets.' },
              { title: 'No added sugar', text: 'Sweetness comes from fruit, dates and dry fruits only.' },
            ].map((item, index) => (
              <li key={item.title} data-reveal style={{ '--reveal-delay': `${index * 70}ms` } as CSSProperties} className="lift rounded-2xl border border-line bg-white p-4">
                <p className="text-sm font-extrabold text-forest-950">{item.title}</p>
                <p className="mt-1 text-xs leading-relaxed text-muted">{item.text}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* What's inside */}
      <section id="inside" className="mx-auto max-w-[1240px] px-5 py-20 sm:px-8">
        <div data-reveal className="mx-auto max-w-2xl text-center">
          <p className="eyebrow">What&apos;s inside</p>
          <h2 className="section-title mt-3">One bowl. Four nourishing groups.</h2>
          <p className="mt-3 text-sm leading-relaxed text-muted">
            Every menu rotates through seasonal fruits, fresh sprouts, soft dates and premium dry fruits, so each delivery does more than just taste good.
          </p>
          <p className="mt-2 text-xs font-semibold text-forest-700">
            Nutrition at a glance: fruits for vitamins and hydration, sprouts for protein and fibre, dates for natural energy, dry fruits for healthy fats.
          </p>
        </div>
        <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {PRODUCT_CATEGORY_KEYS.map((key, index) => {
            const category = PRODUCT_CATEGORIES[key];
            return (
              <div key={key} data-reveal style={{ '--reveal-delay': `${index * 90}ms` } as CSSProperties} className="card lift flex flex-col p-6">
                <span className="grid h-12 w-12 place-items-center rounded-2xl bg-forest-50 text-2xl">{category.emoji}</span>
                <h3 className="mt-4 font-display text-xl font-medium text-forest-950">{category.label}</h3>
                <p className="mt-2 flex-1 text-sm leading-relaxed text-muted">{category.blurb}</p>
                <div className="mt-4 flex flex-wrap gap-1.5">
                  {CATEGORY_SAMPLES[key].map((name) => (
                    <span key={name} className="rounded-full bg-forest-50 px-2.5 py-1 text-[10px] font-bold text-forest-800">{name}</span>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* How it works */}
      <section id="how" className="border-t border-line bg-white">
        <div className="mx-auto max-w-[1240px] px-5 py-20 sm:px-8">
        <div data-reveal className="mx-auto max-w-2xl text-center">
          <p className="eyebrow">How it works</p>
          <h2 className="section-title mt-3">From our kitchen to your doorstep in four simple steps.</h2>
        </div>
        <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((step, index) => (
            <div key={step.title} data-reveal style={{ '--reveal-delay': `${index * 90}ms` } as CSSProperties} className="card lift relative p-6">
              <span className="absolute right-5 top-5 font-display text-4xl font-semibold text-forest-100">0{index + 1}</span>
              <span className="grid h-12 w-12 place-items-center rounded-2xl bg-forest-900 text-gold-300"><step.icon className="h-5 w-5" strokeWidth={1.8} /></span>
              <h3 className="mt-5 font-display text-xl font-medium text-forest-950">{step.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">{step.text}</p>
            </div>
          ))}
        </div>
        </div>
      </section>

      {/* Menu preview */}
      <section id="menu" className="border-y border-line bg-[#F5F4EE]">
        <div className="mx-auto max-w-[1240px] px-5 py-20 sm:px-8">
          <div data-reveal className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="eyebrow">This week&apos;s menu</p>
              <h2 className="section-title mt-3">{menu ? menu.title : 'A new menu is being prepared.'}</h2>
              {menu && (
                <p className="mt-2 text-sm text-muted">
                  Published week of {menuRange} · {menu.items.length} seasonal picks across Monday to Saturday
                </p>
              )}
              {nextMenu && (
                <p className="mt-1 text-xs font-bold text-forest-700">
                  Next week&apos;s menu is ready: {nextMenu.title} ({formatDisplayDate(nextMenu.validFrom, { month: 'short', day: 'numeric' })} – {formatDisplayDate(nextMenu.validTo, { month: 'short', day: 'numeric' })}). Sign in to preview it.
                </p>
              )}
            </div>
            <Link href="/login" className="btn-secondary self-start sm:self-auto">See full menu in your panel <ArrowRight className="h-4 w-4" /></Link>
          </div>

          {menu ? (
            <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {menuDays.map((day, index) => (
                <div key={day.day} data-reveal style={{ '--reveal-delay': `${index * 70}ms` } as CSSProperties} className="card lift p-5">
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-gold-600">{day.name}</p>
                    <span className="rounded-full bg-forest-50 px-2.5 py-1 text-[10px] font-extrabold text-forest-700">{day.items.length} {day.items.length === 1 ? 'item' : 'items'}</span>
                  </div>
                  {day.items.length === 0 ? (
                    <p className="mt-4 text-sm text-muted">Chef&apos;s choice of seasonal picks.</p>
                  ) : (
                    <ul className="mt-4 space-y-3">
                      {day.items.map((item) => (
                        <li key={item.id} className="flex items-center gap-3">
                          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-forest-50 text-lg">{fruitEmoji(item.fruitName)}</span>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-extrabold text-forest-950">{item.fruitName}</p>
                            <p className="text-[11px] font-semibold text-muted">{quantityLabel(item.quantity, item.unit)}{item.description ? ` · ${item.description}` : ''}</p>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
              <div data-reveal style={{ '--reveal-delay': '420ms' } as CSSProperties} className="flex flex-col justify-between rounded-3xl border border-dashed border-forest-200 bg-forest-50/70 p-5">
                <div>
                  <p className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-forest-600">Sunday</p>
                  <h3 className="mt-2 font-display text-2xl font-medium text-forest-950">A rest day, by design.</h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted">
                    We never deliver on Sundays, and Sundays never count toward your plan. A weekly plan gives 6 real bowls; a monthly plan gives 30 real bowls.
                  </p>
                </div>
                <Link href="/register" className="mt-5 inline-flex items-center gap-2 text-sm font-extrabold text-forest-800">
                  Start your plan <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            </div>
          ) : (
            <div className="card mt-10 p-8 text-center">
              <p className="text-sm text-muted">The next weekly menu will appear here as soon as our team publishes it.</p>
            </div>
          )}
        </div>
      </section>

      {/* Plans */}
      <section id="plans" className="mx-auto max-w-[1240px] px-5 py-20 sm:px-8">
        <div data-reveal className="mx-auto max-w-2xl text-center">
          <p className="eyebrow">Plans &amp; pricing</p>
          <h2 className="section-title mt-3">Pick a rhythm that fits your week.</h2>
          <p className="mt-3 text-sm leading-relaxed text-muted">
            Every plan includes doorstep delivery and full flexibility. Prices are per plan, with no hidden charges.
          </p>
        </div>

        <div className="mt-12">
          <h3 className="mb-4 flex items-center gap-2 text-sm font-extrabold uppercase tracking-[0.14em] text-forest-800"><CalendarDays className="h-4 w-4 text-gold-600" /> Weekly plans · 6 bowls</h3>
          <div className="grid gap-5 md:grid-cols-3">
            {weeklyPlans.map((plan, index) => <PlanCard key={plan.id} plan={plan} delay={index * 90} />)}
          </div>
        </div>
        <div className="mt-10">
          <h3 className="mb-4 flex items-center gap-2 text-sm font-extrabold uppercase tracking-[0.14em] text-forest-800"><Sparkles className="h-4 w-4 text-gold-600" /> Monthly plans · 30 actual bowls</h3>
          <div className="grid gap-5 md:grid-cols-3">
            {monthlyPlans.map((plan, index) => <PlanCard key={plan.id} plan={plan} delay={index * 90} />)}
          </div>
        </div>
        <p className="mt-6 text-center text-xs text-muted">
          Monthly end dates extend automatically for every Sunday. Example: a monthly plan started on a Monday ends on the fifth Saturday after 30 delivery days.
        </p>
      </section>

      {/* Why */}
      <section id="why" className="border-y border-line bg-white">
        <div className="mx-auto grid max-w-[1240px] items-center gap-12 px-5 py-20 sm:px-8 lg:grid-cols-2">
          <div data-reveal className="relative order-2 lg:order-1">
            <img src="/images/bowls-trio.jpg" alt="Three Fruit Bowl bowls in petite, classic and family sizes" className="h-[360px] w-full rounded-[2rem] object-cover shadow-card sm:h-[420px]" />
            <div className="absolute -bottom-5 left-6 rounded-2xl border border-line bg-white px-4 py-3 shadow-card">
              <p className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-muted">Portion sizes</p>
              <p className="text-sm font-extrabold text-forest-950">Petite · Classic · Family</p>
            </div>
          </div>
          <div data-reveal style={{ '--reveal-delay': '120ms' } as CSSProperties} className="order-1 lg:order-2">
            <p className="eyebrow">Why Fruit Bowl</p>
            <h2 className="section-title mt-3">Freshness you can plan your week around.</h2>
            <p className="mt-4 text-sm leading-relaxed text-muted sm:text-[15px]">
              Fruit Bowl is built for people who want a wholesome bowl every day without the market trip, the washing or the guesswork. Our kitchen preps each bowl in the morning, packs it cold and sends it out with our own delivery partners.
            </p>
            <div className="mt-7 space-y-4">
              {[
                { icon: Leaf, title: 'Seasonal, not frozen', text: 'The menu changes with what is best in the market that week — fruits, sprouts, dates and dry fruits.' },
                { icon: MapPin, title: 'Exact map pin delivery', text: 'Drop a pin on your gate, not just your street. Our partners reach the right door.' },
                { icon: PauseCircle, title: 'Real flexibility', text: 'Pause the plan, skip a day, or resume later. Your paid bowls are always honoured.' },
                { icon: ShieldCheck, title: 'Clear records', text: 'Every payment has a receipt. Every delivery has a status and time stamp.' },
              ].map((item) => (
                <div key={item.title} className="flex items-start gap-3.5">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gold-50 text-gold-600"><item.icon className="h-[18px] w-[18px]" strokeWidth={1.9} /></span>
                  <div>
                    <p className="text-sm font-extrabold text-forest-950">{item.title}</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-muted">{item.text}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="mx-auto max-w-[1240px] px-5 py-20 sm:px-8">
        <div data-reveal className="relative overflow-hidden rounded-[2.5rem] bg-forest-950 px-6 py-14 text-center text-white sm:px-12 sm:py-16">
          <div className="pointer-events-none absolute -right-16 -top-20 h-72 w-72 rounded-full border-[38px] border-white/[0.05] animate-spin-slow" />
          <div className="pointer-events-none absolute -bottom-24 -left-12 h-80 w-80 rounded-full bg-gold-400/10 blur-2xl animate-aurora" />
          <div className="relative mx-auto max-w-2xl">
            <p className="text-[11px] font-extrabold uppercase tracking-[0.22em] text-gold-300">{BRAND.tagline}</p>
            <h2 className="mt-4 font-display text-4xl font-medium leading-[1.05] tracking-[-0.03em] sm:text-5xl">
              Your first fresh bowl is <span className="italic text-gold-300">one pin away.</span>
            </h2>
            <p className="mx-auto mt-4 max-w-lg text-sm leading-relaxed text-forest-100/70 sm:text-[15px]">
              Create your account, pick a plan, mark your exact delivery spot and leave the rest to us. Monday to Saturday, every week.
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <Link href="/register" className="btn-gold btn-sheen animate-glow-gold !px-7 !py-3.5 !text-[15px]">Create my account <ArrowRight className="h-4 w-4" /></Link>
              <Link href="/login" className="btn border border-white/20 bg-white/[0.06] px-7 py-3.5 text-[15px] text-white hover:bg-white/[0.12]">Sign in</Link>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-line bg-white">
        <div className="mx-auto grid max-w-[1240px] gap-10 px-5 py-12 sm:px-8 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
          <div>
            <Logo />
            <p className="mt-4 max-w-xs text-xs leading-relaxed text-muted">
              {BRAND.displayName} delivers hand-cut bowls with seasonal fruits, sprouts, dates and dry fruits across {BRAND.city}, Monday to Saturday. Sundays are always a rest day.
            </p>
          </div>
          <div>
            <p className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-forest-900">Explore</p>
            <ul className="mt-3 space-y-2 text-sm text-muted">
              <li><a href="#how" className="hover:text-forest-800">How it works</a></li>
              <li><a href="#menu" className="hover:text-forest-800">Weekly menu</a></li>
              <li><a href="#plans" className="hover:text-forest-800">Plans &amp; pricing</a></li>
              <li><a href="#why" className="hover:text-forest-800">Why Fruit Bowl</a></li>
            </ul>
          </div>
          <div>
            <p className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-forest-900">Panels</p>
            <ul className="mt-3 space-y-2 text-sm text-muted">
              <li><Link href="/login" className="hover:text-forest-800">Customer sign in</Link></li>
              <li><Link href="/register" className="hover:text-forest-800">Create account</Link></li>
            </ul>
          </div>
          <div>
            <p className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-forest-900">Contact</p>
            <ul className="mt-3 space-y-2 text-sm text-muted">
              <li><a href={`mailto:${BRAND.supportEmail}`} className="hover:text-forest-800">{BRAND.supportEmail}</a></li>
              <li>{BRAND.supportPhone}</li>
              <li>{BRAND.city}, India</li>
            </ul>
          </div>
        </div>
        <div className="border-t border-line">
          <div className="mx-auto flex max-w-[1240px] flex-col items-center justify-between gap-2 px-5 py-5 text-[11px] text-muted sm:flex-row sm:px-8">
            <p>© {new Date().getFullYear()} {BRAND.name}. All rights reserved.</p>
            <p className="inline-flex items-center gap-1.5"><Leaf className="h-3.5 w-3.5 text-forest-600" /> {BRAND.tagline}</p>
          </div>
        </div>
      </footer>
    </MotionRoot>
  );
}
