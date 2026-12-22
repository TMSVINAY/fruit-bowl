'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { CheckCircle2, ChevronRight, Loader2, PackageCheck, PackageOpen, ShieldAlert, Truck, XCircle } from 'lucide-react';
import { Alert } from '@/components/ui';
import { postJson } from '@/lib/types';

type NextStatus = 'ACCEPTED' | 'PICKED_UP' | 'OUT_FOR_DELIVERY' | 'DELIVERED' | 'FAILED';

const NEXT_STEP: Record<string, { next: NextStatus; label: string; hint: string } | null> = {
  ASSIGNED: { next: 'ACCEPTED', label: 'Accept delivery', hint: 'Confirm you can deliver this order in the selected window.' },
  ACCEPTED: { next: 'PICKED_UP', label: 'Mark picked up', hint: 'Tap after you collect the packed bowl from the kitchen.' },
  PICKED_UP: { next: 'OUT_FOR_DELIVERY', label: 'Start out for delivery', hint: 'The customer will be notified that the bowl is on its way.' },
  OUT_FOR_DELIVERY: { next: 'DELIVERED', label: 'Mark delivered', hint: 'Tap when the bowl is handed over at the customer’s door.' },
};

export function DeliveryStatusPanel({ orderId, status }: { orderId: string; status: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [showFailForm, setShowFailForm] = useState(false);
  const [reason, setReason] = useState('');

  const step = NEXT_STEP[status] ?? null;

  async function update(next: NextStatus, failureReason?: string) {
    setBusy(next);
    setError(null);
    setMessage(null);
    try {
      if (next === 'FAILED' && reason.trim().length < 3) {
        setError('Add a short reason for the failed delivery (at least 3 characters).');
        setBusy(null);
        return;
      }
      const data = await postJson(`/api/delivery/orders/${orderId}/status`, {
        status: next,
        ...(next === 'FAILED' ? { failureReason: failureReason ?? reason } : {}),
      });
      setMessage(typeof data.message === 'string' ? data.message : 'Status updated.');
      setShowFailForm(false);
      setReason('');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update the status. Please try again.');
    } finally {
      setBusy(null);
    }
  }

  if (status === 'DELIVERED') {
    return (
      <div className="rounded-3xl border border-forest-200 bg-forest-50 p-5 text-center">
        <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-forest-900 text-gold-300"><CheckCircle2 className="h-7 w-7" /></span>
        <h2 className="mt-3 font-display text-2xl font-medium text-forest-950">Delivery completed</h2>
        <p className="mt-1 text-xs leading-relaxed text-forest-700">The customer was notified and stock usage was recorded. Thank you!</p>
      </div>
    );
  }

  if (status === 'FAILED') {
    return (
      <div className="rounded-3xl border border-red-200 bg-red-50 p-5 text-center">
        <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-red-100 text-red-600"><XCircle className="h-7 w-7" /></span>
        <h2 className="mt-3 font-display text-2xl font-medium text-red-800">Delivery marked failed</h2>
        <p className="mt-1 text-xs leading-relaxed text-red-700">The customer and the Fruit Bowl team were notified. No further action is needed on this order.</p>
      </div>
    );
  }

  if (status === 'CANCELLED' || status === 'PENDING') {
    return (
      <div className="rounded-3xl border border-line bg-forest-50/60 p-5 text-center text-sm text-muted">
        This order is not open for delivery updates right now.
      </div>
    );
  }

  return (
    <div className="rounded-3xl border border-line bg-white p-5 shadow-card">
      {error && <Alert tone="error" className="mb-4">{error}</Alert>}
      {message && !error && <Alert tone="success" className="mb-4">{message}</Alert>}

      {step && (
        <>
          <div className="flex items-start gap-3">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-forest-900 text-gold-300">
              {step.next === 'ACCEPTED' ? <Truck className="h-5 w-5" /> : step.next === 'PICKED_UP' ? <PackageOpen className="h-5 w-5" /> : step.next === 'OUT_FOR_DELIVERY' ? <Truck className="h-5 w-5" /> : <PackageCheck className="h-5 w-5" />}
            </span>
            <div>
              <p className="text-sm font-extrabold text-forest-950">Next step</p>
              <p className="mt-0.5 text-xs leading-relaxed text-muted">{step.hint}</p>
            </div>
          </div>
          <button type="button" onClick={() => update(step.next)} disabled={busy !== null} className="btn-primary mt-4 w-full !py-3.5 !text-[15px]">
            {busy === step.next ? <Loader2 className="h-5 w-5 animate-spin" /> : <ChevronRight className="h-5 w-5" />}
            {busy === step.next ? 'Updating…' : step.label}
          </button>
        </>
      )}

      {status === 'OUT_FOR_DELIVERY' && (
        <div className="mt-4 border-t border-line pt-4">
          {!showFailForm ? (
            <button type="button" onClick={() => { setShowFailForm(true); setError(null); setMessage(null); }} disabled={busy !== null} className="btn-danger w-full">
              <ShieldAlert className="h-4 w-4" /> Unable to deliver? Report failure
            </button>
          ) : (
            <div className="space-y-3">
              <label className="label" htmlFor="failure-reason">Reason for failed delivery</label>
              <textarea
                id="failure-reason"
                className="input min-h-[80px]"
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                placeholder="Customer not available, wrong address, gate locked, etc."
                maxLength={300}
              />
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => update('FAILED')} disabled={busy !== null} className="btn-danger">
                  {busy === 'FAILED' ? <Loader2 className="h-4 w-4 animate-spin" /> : <XCircle className="h-4 w-4" />}
                  {busy === 'FAILED' ? 'Saving…' : 'Confirm failed delivery'}
                </button>
                <button type="button" onClick={() => { setShowFailForm(false); setError(null); }} disabled={busy !== null} className="btn-secondary">Cancel</button>
              </div>
              <p className="text-[11px] leading-relaxed text-muted">A failed delivery notifies the customer with the reason. Contact the Fruit Bowl team if you need help.</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
