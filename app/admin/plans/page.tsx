import type { Metadata } from 'next';
import { Alert, PageHeader } from '@/components/ui';
import { PlansManager } from '@/components/plans-manager';
import { requireRole } from '@/lib/auth';
import { prisma } from '@/lib/db';
import type { PlanRecord } from '@/lib/types';

export const metadata: Metadata = { title: 'Plans & Pricing' };
export const dynamic = 'force-dynamic';

export default async function AdminPlansPage() {
  await requireRole('ADMIN');
  const plans = await prisma.subscriptionPlan.findMany({ orderBy: [{ durationType: 'asc' }, { sortOrder: 'asc' }] });

  const views: PlanRecord[] = plans.map((plan) => ({
    id: plan.id,
    name: plan.name,
    slug: plan.slug,
    description: plan.description,
    durationType: plan.durationType,
    bowlSize: plan.bowlSize,
    deliveryDays: plan.deliveryDays,
    price: Number(plan.price),
    isActive: plan.isActive,
    sortOrder: plan.sortOrder,
  }));

  return (
    <div className="mx-auto max-w-[1300px]">
      <PageHeader
        eyebrow="Plans & pricing"
        title="Subscription plans"
        description="Edit plan names, prices, descriptions and availability. Prices are always read from the server at checkout — the browser never sets the amount."
      />
      <Alert tone="info" className="mb-6">
        New prices apply to new payments and renewals only. Existing paid subscriptions keep the schedule they bought. Every plan is priced per plan (6 bowls weekly or 30 bowls monthly), and Sundays are never counted.
      </Alert>
      <PlansManager plans={views} />
    </div>
  );
}
