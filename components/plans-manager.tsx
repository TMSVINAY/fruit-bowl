'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Check, Loader2, Save, Sparkles } from 'lucide-react';
import { StatusBadge } from '@/components/ui';
import { BOWL_SIZE_LABEL } from '@/lib/constants';
import { formatINR } from '@/lib/format';
import { patchJson, type PlanRecord } from '@/lib/types';

function PlanRow({ plan }: { plan: PlanRecord }) {
  const router = useRouter();
  const [name, setName] = useState(plan.name);
  const [price, setPrice] = useState(String(plan.price));
  const [description, setDescription] = useState(plan.description ?? '');
  const [isActive, setIsActive] = useState(plan.isActive);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const dirty =
    name !== plan.name || Number(price) !== plan.price || (description || null) !== (plan.description ?? null) || isActive !== plan.isActive;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      const data = await patchJson(`/api/admin/plans/${plan.id}`, {
        name,
        price: Number(price),
        description: description.trim() || null,
        isActive,
      });
      setMessage({ tone: 'success', text: typeof data.message === 'string' ? data.message : 'Plan updated.' });
      router.refresh();
    } catch (err) {
      setMessage({ tone: 'error', text: err instanceof Error ? err.message : 'Could not save the plan.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className={`card p-5 ${!plan.isActive ? 'opacity-80' : ''}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={plan.isActive ? 'ACTIVE' : 'INACTIVE'} />
            <span className="text-[10px] font-extrabold uppercase tracking-[0.13em] text-muted">{plan.durationType} · {plan.deliveryDays} bowls · {BOWL_SIZE_LABEL[plan.bowlSize] ?? plan.bowlSize}</span>
          </div>
          <p className="mt-1.5 text-[11px] text-muted">Slug: <span className="font-mono">{plan.slug}</span></p>
        </div>
        <p className="font-display text-2xl font-semibold text-forest-950">{formatINR(plan.price)}</p>
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-[1.2fr_0.5fr]">
        <div>
          <label className="label" htmlFor={`plan-name-${plan.id}`}>Plan name</label>
          <input id={`plan-name-${plan.id}`} className="input" value={name} onChange={(e) => setName(e.target.value)} required minLength={3} maxLength={80} />
        </div>
        <div>
          <label className="label" htmlFor={`plan-price-${plan.id}`}>Price (₹)</label>
          <input id={`plan-price-${plan.id}`} className="input" type="number" min="1" step="1" value={price} onChange={(e) => setPrice(e.target.value)} required />
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor={`plan-desc-${plan.id}`}>Description</label>
          <textarea id={`plan-desc-${plan.id}`} className="input min-h-[70px]" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={300} />
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <label className="inline-flex items-center gap-2 text-sm font-semibold text-forest-900">
          <input type="checkbox" className="h-4 w-4 accent-forest-900" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
          Available for new subscriptions
        </label>
        <button type="submit" disabled={busy || !dirty} className="btn-primary btn-sm">
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />} Save plan
        </button>
      </div>
      {message && (
        <p className={`mt-2.5 text-[11px] font-semibold ${message.tone === 'success' ? 'text-forest-700' : 'text-red-600'}`}>
          {message.tone === 'success' && <Check className="mr-1 inline h-3 w-3" />}{message.text}
        </p>
      )}
    </form>
  );
}

export function PlansManager({ plans }: { plans: PlanRecord[] }) {
  const weekly = plans.filter((plan) => plan.durationType === 'WEEKLY');
  const monthly = plans.filter((plan) => plan.durationType === 'MONTHLY');

  return (
    <div className="space-y-8">
      <div>
        <h2 className="mb-4 flex items-center gap-2 text-sm font-extrabold uppercase tracking-[0.14em] text-forest-800">
          <Sparkles className="h-4 w-4 text-gold-600" /> Weekly plans · 6 bowls
        </h2>
        <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
          {weekly.map((plan) => <PlanRow key={plan.id} plan={plan} />)}
        </div>
      </div>
      <div>
        <h2 className="mb-4 flex items-center gap-2 text-sm font-extrabold uppercase tracking-[0.14em] text-forest-800">
          <Sparkles className="h-4 w-4 text-gold-600" /> Monthly plans · 30 actual bowls
        </h2>
        <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
          {monthly.map((plan) => <PlanRow key={plan.id} plan={plan} />)}
        </div>
      </div>
    </div>
  );
}
