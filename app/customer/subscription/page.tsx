import type { Metadata } from 'next';
import Link from 'next/link';
import { CalendarDays, PartyPopper, Sparkles } from 'lucide-react';
import { SubscriptionManager, type SubscriptionView } from '@/components/subscription-manager';
import { PageHeader } from '@/components/ui';
import { formatAddress } from '@/lib/address';
import { BOWL_SIZE_LABEL, DELIVERY_SLOTS } from '@/lib/constants';
import { requireRole } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { canChangePlannedDelivery, formatDisplayDate, nextDeliveryDate, todayInIST } from '@/lib/scheduling';

export const metadata: Metadata = { title: 'My Subscription' };
export const dynamic = 'force-dynamic';

export default async function CustomerSubscriptionPage({ searchParams }: { searchParams: Promise<{ paid?: string }> }) {
  const user = await requireRole('CUSTOMER');
  const params = await searchParams;
  const today = todayInIST();
  const pauseEffectiveFrom = nextDeliveryDate(today, false);

  const subscriptions = await prisma.subscription.findMany({
    where: { userId: user.id },
    include: {
      plan: true,
      address: true,
      deliveries: { orderBy: { deliveryDate: 'asc' } },
    },
    orderBy: { createdAt: 'desc' },
  });

  const priority: Record<string, number> = { ACTIVE: 0, PAUSED: 1, PENDING: 2, EXPIRED: 3, CANCELLED: 4 };
  const sorted = [...subscriptions].sort((a, b) => (priority[a.status] ?? 9) - (priority[b.status] ?? 9));

  const views: SubscriptionView[] = sorted.map((sub) => {
    const remaining = sub.deliveries.filter((d) => d.status === 'PLANNED' || d.status === 'ORDER_GENERATED').length;
    const hasPausable = sub.deliveries.some((d) => d.status === 'PLANNED' && d.deliveryDate >= pauseEffectiveFrom);
    return {
      id: sub.id,
      subscriptionNumber: sub.subscriptionNumber,
      status: sub.status,
      planId: sub.planId,
      planName: sub.plan.name,
      bowlSize: BOWL_SIZE_LABEL[sub.plan.bowlSize] ? sub.plan.bowlSize : sub.plan.bowlSize,
      deliveryDaysTotal: sub.deliveryDaysTotal,
      price: Number(sub.plan.price),
      startDateLabel: formatDisplayDate(sub.startDate),
      endDateLabel: formatDisplayDate(sub.endDate),
      slotLabel: DELIVERY_SLOTS[sub.deliverySlot] ?? sub.deliverySlot,
      addressLine: `${sub.address.label} · ${formatAddress(sub.address)}`,
      deliveriesCompleted: sub.deliveriesCompleted,
      deliveriesSkipped: sub.deliveriesSkipped,
      remaining,
      canPause: sub.status === 'ACTIVE' && hasPausable,
      canResume: sub.status === 'PAUSED',
      canRenew: sub.status !== 'PENDING' && sub.status !== 'CANCELLED',
      isPending: sub.status === 'PENDING',
      pausedFromLabel: sub.pausedFrom ? formatDisplayDate(sub.pausedFrom) : null,
      cancelReason: sub.cancelReason,
      deliveries: sub.deliveries.map((delivery) => ({
        id: delivery.id,
        sequence: delivery.sequence,
        dateLabel: formatDisplayDate(delivery.deliveryDate, { weekday: 'short', day: 'numeric', month: 'short' }),
        status: delivery.status,
        canSkip: sub.status === 'ACTIVE' && delivery.status === 'PLANNED' && canChangePlannedDelivery(delivery.deliveryDate, today),
      })),
    };
  });

  const hasBlocking = subscriptions.some((sub) => sub.status === 'ACTIVE' || sub.status === 'PAUSED');
  const hasPending = subscriptions.some((sub) => sub.status === 'PENDING');

  return (
    <div className="mx-auto max-w-[1180px]">
      <PageHeader
        eyebrow="My subscription"
        title="Your fruit ritual"
        description="See your schedule, pause or resume the plan, and skip an upcoming bowl. Your paid bowls are always honoured."
        actions={
          <>
            {!hasBlocking && !hasPending && (
              <Link href="/customer/plans" className="btn-primary"><Sparkles className="h-4 w-4" /> Choose a plan</Link>
            )}
            <Link href="/customer/menu" className="btn-secondary"><CalendarDays className="h-4 w-4" /> Weekly menu</Link>
          </>
        }
      />

      {params.paid === '1' && (
        <div className="mb-5 flex items-start gap-2.5 rounded-2xl border border-forest-200 bg-forest-50 px-4 py-3.5 text-sm text-forest-800">
          <PartyPopper className="mt-0.5 h-4 w-4 shrink-0 text-gold-600" />
          <div>
            <p className="font-extrabold">Payment verified. Your plan is updated.</p>
            <p className="mt-0.5 text-xs leading-relaxed text-forest-700">Your delivery schedule is shown below. We have also sent a confirmation to your notifications.</p>
          </div>
        </div>
      )}

      {views.length === 0 ? (
        <div className="card flex flex-col items-center px-6 py-14 text-center">
          <span className="grid h-16 w-16 place-items-center rounded-2xl bg-forest-50 text-forest-600"><Sparkles className="h-7 w-7" /></span>
          <h2 className="mt-4 font-display text-2xl font-medium text-forest-950">You don&apos;t have a plan yet</h2>
          <p className="mt-2 max-w-md text-sm leading-relaxed text-muted">Pick a weekly or monthly plan. You will add your delivery pin at checkout and pay securely through Razorpay.</p>
          <Link href="/customer/plans" className="btn-primary mt-6">Explore plans</Link>
        </div>
      ) : (
        <SubscriptionManager subscriptions={views} />
      )}
    </div>
  );
}
