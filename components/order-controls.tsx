'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Bike, Check, Loader2, RefreshCw, Send } from 'lucide-react';
import { postJson } from '@/lib/types';

export function AssignOrder({
  orderId,
  currentBoyId,
  boys,
  locked,
}: {
  orderId: string;
  currentBoyId: string | null;
  boys: Array<{ id: string; name: string; areas: string[] }>;
  locked: boolean;
}) {
  const router = useRouter();
  const [selected, setSelected] = useState(currentBoyId ?? '');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  if (locked) {
    return <span className="text-[11px] text-muted">{currentBoyId ? 'Completed / closed' : 'Not assignable'}</span>;
  }

  async function assign() {
    if (!selected) {
      setMessage({ tone: 'error', text: 'Choose a partner.' });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const data = await postJson(`/api/admin/orders/${orderId}/assign`, { deliveryBoyId: selected });
      setMessage({ tone: 'success', text: typeof data.message === 'string' ? data.message : 'Assigned.' });
      router.refresh();
    } catch (err) {
      setMessage({ tone: 'error', text: err instanceof Error ? err.message : 'Could not assign the order.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-w-[190px] space-y-1.5">
      <div className="flex items-center gap-1.5">
        <select
          className="input !px-2.5 !py-1.5 !text-xs"
          value={selected}
          onChange={(event) => setSelected(event.target.value)}
          disabled={busy}
          aria-label="Choose delivery partner"
        >
          <option value="">Choose partner…</option>
          {boys.map((boy) => (
            <option key={boy.id} value={boy.id}>
              {boy.name}{boy.areas.length > 0 ? ` · ${boy.areas.slice(0, 2).join(', ')}` : ''}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={assign}
          disabled={busy || !selected || selected === currentBoyId}
          className={`${currentBoyId ? 'btn-secondary' : 'btn-primary'} btn-sm shrink-0 !px-2.5`}
          title={currentBoyId ? 'Reassign' : 'Assign'}
        >
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : currentBoyId ? <RefreshCw className="h-3.5 w-3.5" /> : <Bike className="h-3.5 w-3.5" />}
          {currentBoyId ? 'Reassign' : 'Assign'}
        </button>
      </div>
      {currentBoyId && <p className="text-[10px] text-muted">Reassigning resets the status to Assigned.</p>}
      {message && <p className={`text-[11px] font-semibold leading-snug ${message.tone === 'success' ? 'text-forest-700' : 'text-red-600'}`}>{message.tone === 'success' && <Check className="mr-1 inline h-3 w-3" />}{message.text}</p>}
    </div>
  );
}

export function GenerateOrdersButton({ date, isToday, isSunday }: { date: string; isToday: boolean; isSunday: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  async function generate() {
    setBusy(true);
    setMessage(null);
    try {
      const data = await postJson('/api/admin/orders/generate', { date });
      const result = data.result as { message?: string };
      setMessage({ tone: 'success', text: result?.message ?? 'Order generation finished.' });
      router.refresh();
    } catch (err) {
      setMessage({ tone: 'error', text: err instanceof Error ? err.message : 'Could not generate orders.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col items-end gap-1.5">
      <button type="button" onClick={generate} disabled={busy || !isToday || isSunday} className="btn-primary" title={!isToday ? 'Orders can only be generated for today (IST)' : isSunday ? 'No delivery on Sunday' : 'Generate today’s orders'}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
        {isSunday ? 'Sunday · no orders' : isToday ? 'Generate today’s orders' : 'Generate (today only)'}
      </button>
      {!isToday && !isSunday && <p className="text-[10px] text-muted">Daily generation runs only for today (IST). Use the date picker to view other days.</p>}
      {message && <p className={`max-w-[340px] text-right text-[11px] font-semibold leading-snug ${message.tone === 'success' ? 'text-forest-700' : 'text-red-600'}`}>{message.text}</p>}
    </div>
  );
}
