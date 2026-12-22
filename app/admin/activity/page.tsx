import type { Metadata } from 'next';
import { History, ShieldCheck } from 'lucide-react';
import { PageHeader } from '@/components/ui';
import { requireRole } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { formatDateTimeIST } from '@/lib/scheduling';

export const metadata: Metadata = { title: 'Activity Log' };
export const dynamic = 'force-dynamic';

function actionLabel(action: string): string {
  return action
    .toLowerCase()
    .split('_')
    .map((word) => (word === 'id' ? 'ID' : word.charAt(0).toUpperCase() + word.slice(1)))
    .join(' ');
}

export default async function AdminActivityPage() {
  await requireRole('ADMIN');
  const logs = await prisma.auditLog.findMany({
    include: { actor: { select: { name: true, email: true, role: true } } },
    orderBy: { createdAt: 'desc' },
    take: 150,
  });

  return (
    <div className="mx-auto max-w-[1100px]">
      <PageHeader
        eyebrow="Activity log"
        title="Audit trail"
        description="Every important action: menus, payments, subscriptions, orders, assignments, deliveries, stock and settings. Newest first."
      />

      <div className="mb-5 flex items-start gap-2.5 rounded-2xl border border-forest-200 bg-forest-50 px-4 py-3 text-xs leading-relaxed text-forest-800">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
        <span>Audit entries are append-only records written inside the same database transaction as the action. Admin actions, payment verification, delivery updates and offline payments are all captured here.</span>
      </div>

      {logs.length === 0 ? (
        <div className="card px-6 py-12 text-center">
          <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-forest-50 text-forest-600"><History className="h-6 w-6" /></span>
          <h2 className="mt-4 font-display text-2xl font-medium text-forest-950">No activity recorded yet</h2>
          <p className="mt-1.5 text-sm text-muted">Actions will appear here as the team works.</p>
        </div>
      ) : (
        <>
          <p className="mb-3 text-xs text-muted">Showing the latest {logs.length} entries.</p>
          <ol className="space-y-3">
            {logs.map((log) => {
              const metadata = log.metadata && typeof log.metadata === 'object' && !Array.isArray(log.metadata) ? (log.metadata as Record<string, unknown>) : null;
              return (
                <li key={log.id} className="card p-4 sm:p-5">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-forest-900 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-[0.1em] text-gold-300">{actionLabel(log.action)}</span>
                        <span className="rounded-full bg-forest-50 px-2.5 py-1 text-[10px] font-bold text-forest-800">{log.entityType}</span>
                        {log.entityId && <span className="font-mono text-[10px] text-muted">{log.entityId.slice(0, 12)}{log.entityId.length > 12 ? '…' : ''}</span>}
                      </div>
                      <p className="mt-2 text-xs font-bold text-forest-900">
                        {log.actor ? <>{log.actor.name} <span className="font-semibold text-muted">· {log.actor.role.replace('_', ' ').toLowerCase()}{log.actor.email ? ` · ${log.actor.email}` : ''}</span></> : 'System / automated job'}
                      </p>
                      {log.ipAddress && <p className="mt-0.5 text-[10px] text-muted">IP: {log.ipAddress}</p>}
                    </div>
                    <p className="shrink-0 text-[11px] font-semibold text-muted">{formatDateTimeIST(log.createdAt)} IST</p>
                  </div>
                  {metadata && Object.keys(metadata).length > 0 && (
                    <details className="mt-3 rounded-xl border border-line bg-forest-50/40 px-3.5 py-2.5">
                      <summary className="cursor-pointer text-[11px] font-extrabold text-forest-800">Details</summary>
                      <dl className="mt-2 grid gap-x-4 gap-y-1.5 text-[11px] sm:grid-cols-2">
                        {Object.entries(metadata).map(([key, value]) => (
                          <div key={key} className="flex min-w-0 gap-2">
                            <dt className="shrink-0 font-bold text-muted">{actionLabel(key)}:</dt>
                            <dd className="min-w-0 break-words font-semibold text-forest-950">
                              {value === null || value === undefined ? '—' : typeof value === 'object' ? JSON.stringify(value) : String(value)}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    </details>
                  )}
                </li>
              );
            })}
          </ol>
        </>
      )}
    </div>
  );
}
