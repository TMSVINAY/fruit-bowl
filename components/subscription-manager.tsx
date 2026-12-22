'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  CalendarDays,
  CheckCircle2,
  Clock,
  CreditCard,
  Loader2,
  MapPin,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  SkipForward,
  Snowflake,
} from 'lucide-react';
import { Alert, StatusBadge } from '@/components/ui';
import { BOWL_SIZE_LABEL } from '@/lib/constants';
import { formatINR, percent } from '@/lib/format';
import { postJson, type ApiSuccess } from '@/lib/types';

export type DeliveryView = {
  id: string;
  sequence: number;
  dateLabel: string;
  status: string;
  canSkip: boolean;
};

export type SubscriptionView = {
  id: string;
  subscriptionNumber: string;
  status: string;
  planId: string;
  planName: string;
  bowlSize: string;
  deliveryDaysTotal: number;
  price: number;
  startDateLabel: string;
  endDateLabel: string;
  slotLabel: string;
  addressLine: string;
  deliveriesCompleted: number;
  deliveriesSkipped: number;
  remaining: number;
  canPause: boolean;
  canResume: boolean;
  canRenew: boolean;
  isPending: boolean;
  pausedFromLabel: string | null;
  cancelReason: string | null;
  deliveries: DeliveryView[];
};

export function SubscriptionManager({ subscriptions }: { subscriptions: SubscriptionView[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  async function run(key: string, action: () => Promise<ApiSuccess>, fallback: string) {
    setBusy(key);
    setMessage(null);
    try {
      const data = await action();
      setMessage({ tone: 'success', text: typeof data.message === 'string' ? data.message : fallback });
      router.refresh();
    } catch (err) {
      setMessage({ tone: 'error', text: err instanceof Error ? err.message : 'Something went wrong. Please try again.' });
    } finally {
      setBusy(null);
    }
  }

  function pause(sub: SubscriptionView) {
    if (!window.confirm('Pause all upcoming deliveries? Paused bowls move to the end of your plan when you resume. Today\'s bowl still arrives.')) return;
    void run(`pause-${sub.id}`, () => postJson(`/api/customer/subscriptions/${sub.id}/pause`, {}), 'Subscription paused.');
  }

  function resume(sub: SubscriptionView) {
    void run(`resume-${sub.id}`, () => postJson(`/api/customer/subscriptions/${sub.id}/resume`, {}), 'Subscription resumed.');
  }

  function skip(sub: SubscriptionView, delivery: DeliveryView) {
    if (!window.confirm(`Skip the bowl on ${delivery.dateLabel}? A replacement bowl will be added to the end of your plan.`)) return;
    void run(`skip-${delivery.id}`, () => postJson(`/api/customer/subscriptions/${sub.id}/skip`, { scheduleId: delivery.id }), 'Delivery skipped.');
  }

  return (
    <div className="space-y-5">
      {message && <Alert tone={message.tone}>{message.text}</Alert>}

      {subscriptions.map((sub) => {
        const status = sub.status;
        const isActive = status === 'ACTIVE';
        const isPaused = status === 'PAUSED';
        const isPending = status === 'PENDING';
        const progress = percent(sub.deliveriesCompleted, sub.deliveryDaysTotal);
        return (
          <section key={sub.id} className="card overflow-hidden">
            <div className="flex flex-col gap-4 border-b border-line p-5 sm:flex-row sm:items-start sm:justify-between sm:p-6">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h2 className="font-display text-2xl font-medium text-forest-950">{sub.planName}</h2>
                  <StatusBadge status={status} />
                </div>
                <p className="mt-1 text-xs font-semibold text-muted">
                  {sub.subscriptionNumber} · {BOWL_SIZE_LABEL[sub.bowlSize] ?? sub.bowlSize} · {formatINR(sub.price)}
                </p>
                <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-forest-900">
                  <span className="inline-flex items-center gap-1.5"><CalendarDays className="h-3.5 w-3.5 text-gold-600" /> {sub.startDateLabel} → {sub.endDateLabel}</span>
                  <span className="inline-flex items-center gap-1.5"><Clock className="h-3.5 w-3.5 text-gold-600" /> {sub.slotLabel}</span>
                  <span className="inline-flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5 text-gold-600" /> {sub.addressLine}</span>
                </div>
                {isPaused && sub.pausedFromLabel && (
                  <p className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800">
                    <Snowflake className="h-3.5 w-3.5" /> Paused from {sub.pausedFromLabel}. Resume to move paused bowls to the end.
                  </p>
                )}
                {status === 'CANCELLED' && sub.cancelReason && (
                  <p className="mt-2 text-[11px] text-muted">Reason: {sub.cancelReason}</p>
                )}
                {isPending && (
                  <p className="mt-2 rounded-lg bg-amber-50 px-2.5 py-2 text-[11px] font-semibold leading-relaxed text-amber-800">
                    Payment is not complete, so this plan is not active yet. Complete payment to generate your delivery schedule.
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {isPending && (
                  <Link href={`/customer/checkout?planId=${sub.planId}`} className="btn-primary btn-sm">
                    <CreditCard className="h-3.5 w-3.5" /> Complete payment
                  </Link>
                )}
                {isActive && sub.canPause && (
                  <button type="button" onClick={() => pause(sub)} disabled={busy !== null} className="btn-secondary btn-sm">
                    {busy === `pause-${sub.id}` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <PauseCircle className="h-3.5 w-3.5" />} Pause plan
                  </button>
                )}
                {isPaused && sub.canResume && (
                  <button type="button" onClick={() => resume(sub)} disabled={busy !== null} className="btn-primary btn-sm">
                    {busy === `resume-${sub.id}` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <PlayCircle className="h-3.5 w-3.5" />} Resume plan
                  </button>
                )}
                {sub.canRenew && (
                  <Link href={`/customer/checkout?renewal=${sub.id}`} className="btn-gold btn-sm">
                    <RefreshCw className="h-3.5 w-3.5" /> Renew plan
                  </Link>
                )}
              </div>
            </div>

            <div className="grid gap-5 p-5 sm:p-6 lg:grid-cols-[0.9fr_1.1fr]">
              <div>
                <div className="grid grid-cols-3 gap-3">
                  <div className="rounded-2xl bg-forest-50/70 p-3.5">
                    <p className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-muted">Delivered</p>
                    <p className="mt-1 font-display text-2xl font-semibold text-forest-950">{sub.deliveriesCompleted}</p>
                  </div>
                  <div className="rounded-2xl bg-forest-50/70 p-3.5">
                    <p className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-muted">Remaining</p>
                    <p className="mt-1 font-display text-2xl font-semibold text-forest-950">{sub.remaining}</p>
                  </div>
                  <div className="rounded-2xl bg-forest-50/70 p-3.5">
                    <p className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-muted">Skipped</p>
                    <p className="mt-1 font-display text-2xl font-semibold text-forest-950">{sub.deliveriesSkipped}</p>
                  </div>
                </div>
                <div className="mt-4">
                  <div className="flex items-center justify-between text-[11px] font-bold text-muted">
                    <span>Plan progress</span>
                    <span>{sub.deliveriesCompleted} / {sub.deliveryDaysTotal} bowls</span>
                  </div>
                  <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-forest-50">
                    <div className="h-full rounded-full bg-forest-700 transition-all" style={{ width: `${progress}%` }} />
                  </div>
                </div>
                <p className="mt-4 rounded-xl bg-gold-50 px-3.5 py-3 text-[11px] leading-relaxed text-gold-700">
                  <span className="font-extrabold">Sunday rule:</span> no deliveries on Sundays. Skips and pauses add the missed bowls to the end of the plan, so you always receive every paid bowl.
                </p>
                {status === 'EXPIRED' && (
                  <p className="mt-3 inline-flex items-center gap-1.5 text-xs font-bold text-forest-700">
                    <CheckCircle2 className="h-4 w-4" /> Plan complete. Renew to keep your bowls coming.
                  </p>
                )}
              </div>

              <div>
                <p className="mb-2 text-[11px] font-extrabold uppercase tracking-[0.13em] text-muted">Delivery schedule</p>
                {sub.deliveries.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-line px-4 py-5 text-sm text-muted">
                    No delivery days are scheduled yet. Complete payment to generate the schedule.
                  </p>
                ) : (
                  <div className="max-h-80 overflow-y-auto rounded-2xl border border-line">
                    {sub.deliveries.map((delivery) => (
                      <div key={delivery.id} className="flex items-center justify-between gap-3 border-b border-line px-3.5 py-2.5 text-sm last:border-b-0">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-forest-50 text-[10px] font-extrabold text-forest-700">{delivery.sequence}</span>
                          <span className="truncate font-bold text-forest-950">{delivery.dateLabel}</span>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <StatusBadge status={delivery.status} className="!px-2 !py-0.5 !text-[10px]" />
                          {delivery.canSkip && (
                            <button
                              type="button"
                              onClick={() => skip(sub, delivery)}
                              disabled={busy !== null}
                              className="btn-secondary btn-sm !px-2.5 !py-1 !text-[11px]"
                              title={`Skip ${delivery.dateLabel}`}
                            >
                              {busy === `skip-${delivery.id}` ? <Loader2 className="h-3 w-3 animate-spin" /> : <SkipForward className="h-3 w-3" />} Skip
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                <p className="mt-2 text-[11px] leading-relaxed text-muted">
                  You can skip a planned bowl up to the day before. Today&apos;s bowl is already in preparation.
                </p>
              </div>
            </div>
          </section>
        );
      })}
    </div>
  );
}
