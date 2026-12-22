import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, CalendarDays, Check, Repeat, Sparkles } from 'lucide-react';
import { Alert, PageHeader, StatusBadge } from '@/components/ui';
import { requireRole } from '@/lib/auth';
import { BOWL_SIZE_LABEL, PLAN_INCLUDES } from '@/lib/constants';
import { prisma } from '@/lib/db';
import { formatINR } from '@/lib/format';

export const metadata: Metadata = { title: 'Plans' };
export const dynamic = 'force-dynamic';

export default async function CustomerPlansPage() {
  const user = await requireRole('CUSTOMER');
  const [plans, current] = await Promise.all([
    prisma.subscriptionPlan.findMany({ where: { isActive: true }, orderBy: [{ durationType: 'asc' }, { sortOrder: 'asc' }] }),
    prisma.subscription.findFirst({
      where: { userId: user.id, status: { in: ['ACTIVE', 'PAUSED', 'PENDING'] } },
      include: { plan: { select: { name: true } } },
      orderBy: { createdAt: 'desc' },
    }),
  ]);

  const weekly = plans.filter((plan) => plan.durationType === 'WEEKLY');
  const monthly = plans.filter((plan) => plan.durationType === 'MONTHLY');
  const blocking = current && (current.status === 'ACTIVE' || current.status === 'PAUSED');

  function PlanCard({ plan, delay = 0 }: { plan: (typeof plans)[number]; delay?: number }) {
    const isMonthly = plan.durationType === 'MONTHLY';
    const price = Number(plan.price);
    const perBowl = plan.deliveryDays > 0 ? price / plan.deliveryDays : 0;
    const includes = PLAN_INCLUDES[isMonthly ? 'monthly' : 'weekly'];
    return (
      <div className={`lift relative flex animate-fade-up flex-col rounded-3xl border p-6 ${isMonthly ? 'border-forest-900 bg-forest-950 text-white shadow-soft' : 'border-line bg-white shadow-card'}`} style={{ animationDelay: `${delay}ms` }}>
        {isMonthly && (
          <span className="absolute -top-3 left-6 rounded-full bg-gold-400 px-3 py-1 text-[10px] font-extrabold uppercase tracking-[0.14em] text-forest-950">Best value</span>
        )}
        <p className={`text-[10px] font-extrabold uppercase tracking-[0.18em] ${isMonthly ? 'text-gold-300' : 'text-gold-600'}`}>
          {isMonthly ? 'Monthly · 30 actual bowls' : 'Weekly · 6 actual bowls'}
        </p>
        <h2 className={`mt-2 font-display text-[1.7rem] font-medium leading-tight ${isMonthly ? 'text-white' : 'text-forest-950'}`}>{plan.name}</h2>
        <p className={`mt-1 text-xs font-bold ${isMonthly ? 'text-forest-100/60' : 'text-muted'}`}>{BOWL_SIZE_LABEL[plan.bowlSize] ?? plan.bowlSize}</p>
        <div className="mt-5 flex items-end gap-2">
          <span className={`font-display text-[2.7rem] font-semibold leading-none tracking-[-0.03em] ${isMonthly ? 'text-white' : 'text-forest-950'}`}>{formatINR(price)}</span>
          <span className={`pb-1 text-xs ${isMonthly ? 'text-forest-100/60' : 'text-muted'}`}>/ {plan.deliveryDays} bowls</span>
        </div>
        <p className={`mt-1 text-xs ${isMonthly ? 'text-gold-300' : 'text-gold-700'}`}>About {formatINR(perBowl)} per bowl</p>
        {plan.description && <p className={`mt-3 text-sm leading-relaxed ${isMonthly ? 'text-forest-100/70' : 'text-muted'}`}>{plan.description}</p>}
        <ul className="mt-5 flex-1 space-y-2.5">
          {includes.map((item) => (
            <li key={item} className={`flex items-start gap-2 text-[13px] ${isMonthly ? 'text-forest-100/85' : 'text-forest-900'}`}>
              <Check className={`mt-0.5 h-4 w-4 shrink-0 ${isMonthly ? 'text-gold-300' : 'text-forest-600'}`} /> {item}
            </li>
          ))}
        </ul>
        {current ? (
          <Link
            href="/customer/subscription"
            className={`mt-6 inline-flex items-center justify-center gap-2 rounded-full px-5 py-3 text-sm font-bold transition ${isMonthly ? 'bg-gold-400 text-forest-950 hover:bg-gold-300' : 'bg-forest-900 text-white hover:bg-forest-800'}`}
          >
            {current.status === 'PENDING' ? 'Complete pending payment' : 'Manage current plan'} <ArrowRight className="h-4 w-4" />
          </Link>
        ) : (
          <Link
            href={`/customer/checkout?planId=${plan.id}`}
            className={`mt-6 inline-flex items-center justify-center gap-2 rounded-full px-5 py-3 text-sm font-bold transition ${isMonthly ? 'bg-gold-400 text-forest-950 hover:bg-gold-300' : 'bg-forest-900 text-white hover:bg-forest-800'}`}
          >
            Choose {plan.name} <ArrowRight className="h-4 w-4" />
          </Link>
        )}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1180px]">
      <PageHeader
        eyebrow="Plans & pricing"
        title="Pick your bowl rhythm"
        description="Weekly gives you 6 bowls. Monthly gives you 30. Both skip Sundays, include doorstep delivery and let you pause, resume or skip."
      />

      {current && (
        <div className="mb-6">
          {blocking ? (
            <Alert tone="info">
              <span className="font-extrabold">You have an {current.status === 'PAUSED' ? 'paused' : 'active'} {current.plan.name} plan. </span>
              Renew it from My Subscription to add more bowls. <Link href="/customer/subscription" className="font-extrabold underline underline-offset-2">Open My Subscription</Link>
            </Alert>
          ) : (
            <Alert tone="warning">
              <span className="inline-flex flex-wrap items-center gap-2">
                <StatusBadge status="PENDING" /> Your {current.plan.name} payment is not complete.
                <Link href={`/customer/checkout?planId=${current.planId}`} className="font-extrabold underline underline-offset-2">Complete payment</Link>
                to activate your deliveries.
              </span>
            </Alert>
          )}
        </div>
      )}

      <div className="space-y-10">
        <div>
          <h2 className="mb-4 flex items-center gap-2 text-sm font-extrabold uppercase tracking-[0.14em] text-forest-800">
            <CalendarDays className="h-4 w-4 text-gold-600" /> Weekly plans · 6 bowls
          </h2>
          <div className="grid gap-5 md:grid-cols-3">
            {weekly.map((plan, index) => <PlanCard key={plan.id} plan={plan} delay={index * 90} />)}
          </div>
        </div>
        <div>
          <h2 className="mb-4 flex items-center gap-2 text-sm font-extrabold uppercase tracking-[0.14em] text-forest-800">
            <Sparkles className="h-4 w-4 text-gold-600" /> Monthly plans · 30 actual bowls
          </h2>
          <div className="grid gap-5 md:grid-cols-3">
            {monthly.map((plan, index) => <PlanCard key={plan.id} plan={plan} delay={index * 90} />)}
          </div>
        </div>
      </div>

      <div className="card mt-10 grid gap-5 p-6 sm:grid-cols-3 sm:p-7">
        <div>
          <p className="flex items-center gap-2 text-sm font-extrabold text-forest-950"><CalendarDays className="h-4 w-4 text-gold-600" /> Sundays never count</p>
          <p className="mt-1.5 text-xs leading-relaxed text-muted">A weekly plan starting on Monday gives Mon–Sat (6 bowls). A monthly plan gives 30 bowls across five weeks plus Sundays skipped — your end date extends for every Sunday.</p>
        </div>
        <div>
          <p className="flex items-center gap-2 text-sm font-extrabold text-forest-950"><Repeat className="h-4 w-4 text-gold-600" /> Skip or pause anytime</p>
          <p className="mt-1.5 text-xs leading-relaxed text-muted">Skipping a planned bowl or pausing your plan adds the missed bowls to the end. You always receive every bowl you paid for.</p>
        </div>
        <div>
          <p className="flex items-center gap-2 text-sm font-extrabold text-forest-950"><Check className="h-4 w-4 text-gold-600" /> Verified payments</p>
          <p className="mt-1.5 text-xs leading-relaxed text-muted">Pay securely through Razorpay. Your plan activates only after our server verifies the payment, and you get a receipt for every payment.</p>
        </div>
      </div>
    </div>
  );
}
