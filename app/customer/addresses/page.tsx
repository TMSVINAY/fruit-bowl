import type { Metadata } from 'next';
import { AddressManager } from '@/components/address-manager';
import { PageHeader } from '@/components/ui';
import { requireRole } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { toAddressRecord } from '@/lib/types';

export const metadata: Metadata = { title: 'Addresses' };
export const dynamic = 'force-dynamic';

export default async function CustomerAddressesPage() {
  const user = await requireRole('CUSTOMER');
  const addresses = await prisma.address.findMany({
    where: { userId: user.id },
    orderBy: [{ isDefault: 'desc' }, { updatedAt: 'desc' }],
  });

  return (
    <div className="mx-auto max-w-[1100px]">
      <PageHeader
        eyebrow="Addresses"
        title="Delivery addresses & map pins"
        description="Save multiple addresses with an exact map pin. The default address is pre-selected at checkout, and our delivery partners use the pin for navigation."
      />
      <AddressManager initialAddresses={addresses.map(toAddressRecord)} />
    </div>
  );
}
