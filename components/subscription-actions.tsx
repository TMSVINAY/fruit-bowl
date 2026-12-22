'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Ban, CircleCheck, Loader2, PauseCircle, PlayCircle, RefreshCw } from 'lucide-react';
import { postJson } from '@/lib/types';

type Action = 'PAUSE' | 'RESUME' | 'CANCEL' | 'RENEW_OFFLINE' | 'ACTIVATE';

export function SubscriptionActions({ subscriptionId, status, price }: { subscriptionId: string; status: string; price: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState<Action | null>(null);
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  async function run(action: Action, body: { action: Action; note?: string }, confirmText?: string) {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusy(action);
    setMessage(null);
    try {
      const data = await postJson(`/api/admin/subscriptions/${subscriptionId}/action`, body);
      setMessage({ tone: 'success', text: typeof data.message === 'string' ? data.message : 'Done.' });
      router.refresh();
    } catch (err) {
      setMessage({ tone: 'error', text: err instanceof Error ? err.message : 'Action failed.' });
    } finally {
      setBusy(null);
    }
  }

  function cancel() {
    const reason = window.prompt('Reason for cancelling (shown to the customer and saved in the audit log):', 'Cancelled by administrator');
    if (reason === null) return;
    void run('CANCEL', { action: 'CANCEL', note: reason.trim() || undefined });
  }

  function activateOffline() {
    void run(
      'ACTIVATE',
      { action: 'ACTIVATE', note: 'Offline payment collected by Fruit Bowl team' },
      `Record an offline payment of ₹${price.toFixed(0)} and activate this subscription?\n\nThis marks the payment as successful (cash / bank transfer) and starts the delivery schedule from the next eligible day.`,
    );
  }

  function renewOffline() {
    void run(
      'RENEW_OFFLINE',
      { action: 'RENEW_OFFLINE', note: 'Offline renewal payment collected by Fruit Bowl team' },
      `Record an offline renewal payment of ₹${price.toFixed(0)}?\n\nThis appends the plan's delivery days to the end of the schedule and creates a payment record.`,
    );
  }

  return (
    <div className="flex flex-col items-end gap-1.5">
      <div className="flex flex-wrap justify-end gap-1.5">
        {status === 'PENDING' && (
          <button type="button" onClick={activateOffline} disabled={busy !== null} className="btn-primary btn-sm" title="Record an offline payment and activate">
            {busy === 'ACTIVATE' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CircleCheck className="h-3.5 w-3.5" />} Activate offline
          </button>
        )}
        {status === 'ACTIVE' && (
          <button
            type="button"
            onClick={() => run('PAUSE', { action: 'PAUSE' }, 'Pause all upcoming deliveries? Today’s delivery still goes out; future planned bowls move to the end on resume.')}
            disabled={busy !== null}
            className="btn-secondary btn-sm"
          >
            {busy === 'PAUSE' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <PauseCircle className="h-3.5 w-3.5" />} Pause
          </button>
        )}
        {status === 'PAUSED' && (
          <button type="button" onClick={() => run('RESUME', { action: 'RESUME' })} disabled={busy !== null} className="btn-primary btn-sm">
            {busy === 'RESUME' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <PlayCircle className="h-3.5 w-3.5" />} Resume
          </button>
        )}
        {(status === 'ACTIVE' || status === 'PAUSED' || status === 'EXPIRED') && (
          <button type="button" onClick={renewOffline} disabled={busy !== null} className="btn-secondary btn-sm">
            {busy === 'RENEW_OFFLINE' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />} Renew offline
          </button>
        )}
        {(status === 'ACTIVE' || status === 'PAUSED' || status === 'PENDING') && (
          <button type="button" onClick={cancel} disabled={busy !== null} className="btn-danger btn-sm">
            {busy === 'CANCEL' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Ban className="h-3.5 w-3.5" />} Cancel
          </button>
        )}
      </div>
      {message && (
        <p className={`max-w-[260px] text-right text-[11px] font-semibold leading-snug ${message.tone === 'success' ? 'text-forest-700' : 'text-red-600'}`}>
          {message.text}
        </p>
      )}
    </div>
  );
}
