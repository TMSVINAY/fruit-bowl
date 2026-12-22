import type { ReactNode } from 'react';
import { AppShell } from '@/components/app-shell';
import { requireRole } from '@/lib/auth';
import { prisma } from '@/lib/db';

export default async function CustomerLayout({ children }: { children: ReactNode }) {
  const user = await requireRole('CUSTOMER');
  const unreadCount = await prisma.notification.count({
    where: { userId: user.id, channel: 'IN_APP', readAt: null },
  });
  return (
    <AppShell role="CUSTOMER" user={{ name: user.name, email: user.email ?? null, mobile: user.mobile }} unreadCount={unreadCount}>
      {children}
    </AppShell>
  );
}
