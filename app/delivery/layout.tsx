import type { ReactNode } from 'react';
import { AppShell } from '@/components/app-shell';
import { requireRole } from '@/lib/auth';

export default async function DeliveryLayout({ children }: { children: ReactNode }) {
  const user = await requireRole('DELIVERY_BOY');
  return (
    <AppShell role="DELIVERY_BOY" user={{ name: user.name, email: user.email ?? null, mobile: user.mobile }}>
      {children}
    </AppShell>
  );
}
