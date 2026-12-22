import type { Metadata } from 'next';
import { DeliveryBoysManager, type PartnerView } from '@/components/delivery-boys-manager';
import { PageHeader } from '@/components/ui';
import { requireRole } from '@/lib/auth';
import { prisma } from '@/lib/db';

export const metadata: Metadata = { title: 'Delivery Partners' };
export const dynamic = 'force-dynamic';

const OPEN_ORDER_STATUSES = ['PENDING', 'ASSIGNED', 'ACCEPTED', 'PICKED_UP', 'OUT_FOR_DELIVERY'] as const;

export default async function AdminDeliveryBoysPage() {
  await requireRole('ADMIN');

  const partners = await prisma.deliveryBoy.findMany({
    include: {
      user: { select: { id: true, name: true, email: true, mobile: true } },
      _count: { select: { assignments: true } },
      assignments: {
        where: { order: { status: { in: [...OPEN_ORDER_STATUSES] } } },
        select: { id: true },
      },
    },
    orderBy: [{ isActive: 'desc' }, { createdAt: 'desc' }],
  });

  const views: PartnerView[] = partners.map((partner) => ({
    id: partner.id,
    userId: partner.userId,
    name: partner.user.name,
    email: partner.user.email,
    mobile: partner.user.mobile,
    areas: partner.areas,
    vehicleType: partner.vehicleType,
    vehicleNumber: partner.vehicleNumber,
    isActive: partner.isActive,
    activeDeliveries: partner.assignments.length,
    totalDeliveries: partner._count.assignments,
  }));

  return (
    <div className="mx-auto max-w-[1240px]">
      <PageHeader
        eyebrow="Delivery partners"
        title="Your delivery team"
        description="Create and manage Delivery Panel logins. Partners only see the orders you assign to them, with the customer's address, map pin and one-tap status updates."
      />
      <DeliveryBoysManager initialPartners={views} />
    </div>
  );
}
