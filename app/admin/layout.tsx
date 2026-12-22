import type { ReactNode } from 'react';
import { AppShell } from '@/components/app-shell';
import { requireRole } from '@/lib/auth';

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const user = await requireRole('ADMIN');
  return (
    <AppShell role="ADMIN" user={{ name: user.name, email: user.email ?? null, mobile: user.mobile }}>
      {children}
    </AppShell>
  );
}
