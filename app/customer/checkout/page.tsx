import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowLeft, CalendarDays, Repeat } from 'lucide-react';
import { CheckoutForm } from '@/components/checkout-form';
import { PageHeader } from '@/components/ui';
import { requireRole } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { isDemoPaymentsEnabled } from '@/lib/payments';
import { formatDateOnly, nextDeliveryDate, todayInIST } from '@/lib/scheduling';
import { toAddressRecord } from '@/lib/types';

export const metadata: Metadata = { title: 'Checkout' };
export const dynamic = 'force-dynamic';

export default async function CheckoutPage({ searchParams }: { searchParams: Promise<{ planId?: string; renewal?: string }> }) {
  const user = await requireRole('CUSTOMER');
  const params = await searchParams;

  const [addresses, blocking, pendingCount] = await Promise.all([
    prisma.address.findMany({ where: { userId: user.id }, orderBy: [{ isDefault: 'desc' }, { updatedAt: 'desc' }] }),
    prisma.subscription.findFirst({
      where: { userId: user.id, status: { in: ['ACTIVE', 'PAUSED'] } },
      include: { plan: { select: { name: true } } },
    }),
    prisma.payment.findFirst({
      where: { userId: user.id, status: { in: ['CREATED', 'PENDING'] } },
      orderBy: { createdAt: 'desc' },
      select: { id: true },
    }),
  ]);

  const renewal = Boolean(params.renewal);
  const today = todayInIST();
  const defaultStartDate = formatDateOnly(nextDeliveryDate(today, true));

  if (renewal) {
    const subscription = await prisma.subscription.findFirst({
      where: { id: params.renewal, userId: user.id },
      include: { plan: true },
    });
    if (!subscription || subscription.status === 'PENDING' || subscription.status === 'CANCELLED') {
      redirect('/customer/subscription');
    }
    const plan = subscription.plan;
    if (!plan.isActive) {
      return (
        <div className="mx-auto max-w-2xl">
          <PageHeader eyebrow="Renewal" title="This plan is no longer offered" description="Please choose an available plan or contact support." />
          <Link href="/customer/subscription" className="btn-primary"><ArrowLeft className="h-4 w-4" /> Back to my subscription</Link>
        </div>
      );
    }
    return (
      <div className="mx-auto max-w-[1180px]">
        <PageHeader
          eyebrow="Secure renewal"
          title={`Renew ${plan.name}`}
          description="Pay for another set of delivery days. Your schedule extends from the last day of your current plan."
          actions={<Link href="/customer/subscription" className="btn-secondary"><ArrowLeft className="h-4 w-4" /> My subscription</Link>}
        />
        <CheckoutForm
          plan={{
            id: plan.id,
            name: plan.name,
            description: plan.description,
            durationType: plan.durationType,
            bowlSize: plan.bowlSize,
            deliveryDays: plan.deliveryDays,
            price: Number(plan.price),
          }}
          addresses={addresses.map(toAddressRecord)}
          renewal
          subscriptionId={subscription.id}
          defaultStartDate={defaultStartDate}
          today={formatDateOnly(today)}
          customer={{ fullName: user.name, mobile: user.mobile }}
          demoMode={isDemoPaymentsEnabled()}
        />
      </div>
    );
  }

  if (blocking) {
    return (
      <div className="mx-auto max-w-2xl">
        <PageHeader eyebrow="Checkout" title="You already have a plan running" description={`Your ${blocking.plan.name} plan is ${blocking.status === 'PAUSED' ? 'paused' : 'active'}. Renew it or manage it from My Subscription.`} />
        <div className="card flex flex-col items-start gap-4 p-6">
          <p className="text-sm leading-relaxed text-muted">
            To keep your schedule clean, only one active or paused subscription can exist at a time. You can renew your current plan, resume it, or contact support.
          </p>
          <div className="flex flex-wrap gap-2">
            <Link href="/customer/subscription" className="btn-primary"><Repeat className="h-4 w-4" /> Open My Subscription</Link>
            <Link href="/customer/plans" className="btn-secondary">View plans</Link>
          </div>
        </div>
      </div>
    );
  }

  const plan = params.planId ? await prisma.subscriptionPlan.findUnique({ where: { id: params.planId } }) : null;
  if (!plan || !plan.isActive) redirect('/customer/plans');

  return (
    <div className="mx-auto max-w-[1180px]">
      <PageHeader
        eyebrow="Secure checkout"
        title={`Start ${plan.name}`}
        description="Confirm your address, delivery window and start date. Payment is verified on our server before your plan begins."
        actions={<Link href="/customer/plans" className="btn-secondary"><ArrowLeft className="h-4 w-4" /> Plans</Link>}
      />
      {pendingCount && addresses.length > 0 && (
        <div className="mb-5 flex items-start gap-2.5 rounded-2xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-800">
          <CalendarDays className="mt-0.5 h-4 w-4 shrink-0" />
          <span>Starting this checkout will replace any unpaid checkout you began earlier. Only a verified payment activates a plan.</span>
        </div>
      )}
      <CheckoutForm
        plan={{
          id: plan.id,
          name: plan.name,
          description: plan.description,
          durationType: plan.durationType,
          bowlSize: plan.bowlSize,
          deliveryDays: plan.deliveryDays,
          price: Number(plan.price),
        }}
        addresses={addresses.map(toAddressRecord)}
        renewal={false}
        subscriptionId={null}
        defaultStartDate={defaultStartDate}
        today={formatDateOnly(today)}
        customer={{ fullName: user.name, mobile: user.mobile }}
        demoMode={isDemoPaymentsEnabled()}
      />
    </div>
  );
}
