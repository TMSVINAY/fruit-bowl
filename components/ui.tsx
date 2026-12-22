import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { AlertCircle, CheckCircle2, Info, Inbox, TriangleAlert } from 'lucide-react';
import { cn } from '@/lib/format';

const STATUS_STYLES: Record<string, string> = {
  DELIVERED: 'bg-forest-50 text-forest-700 ring-forest-200',
  ACTIVE: 'bg-forest-50 text-forest-700 ring-forest-200',
  SUCCESS: 'bg-forest-50 text-forest-700 ring-forest-200',
  PUBLISHED: 'bg-forest-50 text-forest-700 ring-forest-200',
  SENT: 'bg-forest-50 text-forest-700 ring-forest-200',
  PLANNED: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  ASSIGNED: 'bg-sky-50 text-sky-700 ring-sky-200',
  ACCEPTED: 'bg-sky-50 text-sky-700 ring-sky-200',
  ORDER_GENERATED: 'bg-sky-50 text-sky-700 ring-sky-200',
  PICKED_UP: 'bg-indigo-50 text-indigo-700 ring-indigo-200',
  OUT_FOR_DELIVERY: 'bg-violet-50 text-violet-700 ring-violet-200',
  PENDING: 'bg-amber-50 text-amber-700 ring-amber-200',
  CREATED: 'bg-amber-50 text-amber-700 ring-amber-200',
  PAUSED: 'bg-amber-50 text-amber-700 ring-amber-200',
  DRAFT: 'bg-slate-100 text-slate-600 ring-slate-200',
  SKIPPED: 'bg-slate-100 text-slate-600 ring-slate-200',
  ARCHIVED: 'bg-stone-100 text-stone-600 ring-stone-200',
  EXPIRED: 'bg-stone-100 text-stone-600 ring-stone-200',
  CANCELLED: 'bg-red-50 text-red-700 ring-red-200',
  FAILED: 'bg-red-50 text-red-700 ring-red-200',
  INACTIVE: 'bg-red-50 text-red-700 ring-red-200',
  REFUNDED: 'bg-purple-50 text-purple-700 ring-purple-200',
};

const STATUS_LABELS: Record<string, string> = {
  PENDING: 'Pending',
  ASSIGNED: 'Assigned',
  ACCEPTED: 'Accepted',
  PICKED_UP: 'Picked up',
  OUT_FOR_DELIVERY: 'Out for delivery',
  DELIVERED: 'Delivered',
  FAILED: 'Failed',
  CANCELLED: 'Cancelled',
  ACTIVE: 'Active',
  PAUSED: 'Paused',
  EXPIRED: 'Completed',
  PLANNED: 'Planned',
  ORDER_GENERATED: 'Order generated',
  SKIPPED: 'Skipped',
  DRAFT: 'Draft',
  PUBLISHED: 'Published',
  ARCHIVED: 'Archived',
  SUCCESS: 'Paid',
  CREATED: 'Created',
  REFUNDED: 'Refunded',
  INACTIVE: 'Inactive',
  SENT: 'Sent',
};

export function StatusBadge({ status, label, className }: { status: string; label?: string; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-bold ring-1 ring-inset',
        STATUS_STYLES[status] ?? 'bg-slate-100 text-slate-600 ring-slate-200',
        className,
      )}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current opacity-70" />
      {label ?? STATUS_LABELS[status] ?? status}
    </span>
  );
}

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
  className,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('animate-fade-up mb-6 flex flex-col gap-4 sm:mb-7 sm:flex-row sm:items-end sm:justify-between', className)}>
      <div className="min-w-0">
        {eyebrow && <p className="eyebrow mb-2">{eyebrow}</p>}
        <h1 className="break-words font-display text-[1.75rem] font-medium leading-[1.08] tracking-[-0.03em] text-forest-950 min-[400px]:text-[2rem] sm:text-[2.45rem]">{title}</h1>
        {description && <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

const STAT_TONES: Record<string, { icon: string; bar: string }> = {
  green: { icon: 'bg-forest-50 text-forest-700', bar: 'bg-forest-600' },
  gold: { icon: 'bg-gold-50 text-gold-600', bar: 'bg-gold-400' },
  blue: { icon: 'bg-sky-50 text-sky-700', bar: 'bg-sky-500' },
  violet: { icon: 'bg-violet-50 text-violet-700', bar: 'bg-violet-500' },
  rose: { icon: 'bg-rose-50 text-rose-600', bar: 'bg-rose-400' },
  neutral: { icon: 'bg-stone-100 text-stone-600', bar: 'bg-stone-400' },
};

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  tone = 'green',
  className,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon: LucideIcon;
  tone?: keyof typeof STAT_TONES;
  className?: string;
}) {
  const style = STAT_TONES[tone] ?? STAT_TONES.green;
  return (
    <div className={cn('card lift relative overflow-hidden p-5', className)}>
      <span className={cn('absolute inset-x-0 top-0 h-1 opacity-80', style.bar)} />
      <div className="flex items-start justify-between gap-3">
        <p className="text-[11px] font-extrabold uppercase tracking-[0.13em] text-muted">{label}</p>
        <span className={cn('grid h-9 w-9 shrink-0 place-items-center rounded-xl', style.icon)}>
          <Icon className="h-[18px] w-[18px]" strokeWidth={1.9} />
        </span>
      </div>
      <p className="mt-2.5 break-words font-display text-[1.75rem] font-semibold leading-none tracking-[-0.03em] text-forest-950 min-[400px]:text-[2rem]">{value}</p>
      {hint && <div className="mt-2.5 text-xs leading-relaxed text-muted">{hint}</div>}
    </div>
  );
}

export function EmptyState({
  icon: Icon = Inbox,
  title,
  description,
  action,
  className,
}: {
  icon?: LucideIcon;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-col items-center justify-center px-6 py-12 text-center', className)}>
      <span className="grid h-14 w-14 place-items-center rounded-2xl bg-forest-50 text-forest-600">
        <Icon className="h-6 w-6" strokeWidth={1.7} />
      </span>
      <h3 className="mt-4 font-display text-xl font-medium text-forest-950">{title}</h3>
      {description && <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-muted">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

const ALERT_STYLES = {
  success: { box: 'border-forest-200 bg-forest-50 text-forest-800', Icon: CheckCircle2 },
  error: { box: 'border-red-200 bg-red-50 text-red-700', Icon: AlertCircle },
  warning: { box: 'border-amber-200 bg-amber-50 text-amber-800', Icon: TriangleAlert },
  info: { box: 'border-sky-200 bg-sky-50 text-sky-800', Icon: Info },
};

export function Alert({
  tone = 'info',
  children,
  className,
}: {
  tone?: keyof typeof ALERT_STYLES;
  children: ReactNode;
  className?: string;
}) {
  const style = ALERT_STYLES[tone];
  const Icon = style.Icon;
  return (
    <div className={cn('flex items-start gap-2.5 rounded-2xl border px-4 py-3 text-sm leading-relaxed', style.box, className)}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function Pill({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-full bg-forest-50 px-2.5 py-1 text-[11px] font-bold text-forest-700', className)}>
      {children}
    </span>
  );
}
