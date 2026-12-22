'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  CalendarDays,
  Check,
  Clock,
  CreditCard,
  Loader2,
  MapPin,
  Plus,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { AddressForm } from '@/components/address-manager';
import { Alert, StatusBadge } from '@/components/ui';
import { BOWL_SIZE_LABEL, DELIVERY_SLOTS, PLAN_INCLUDES } from '@/lib/constants';
import { formatAddress } from '@/lib/address';
import { formatINR } from '@/lib/format';
import { formatDisplayDate, parseDateOnly, weekdayShort } from '@/lib/scheduling';
import { postJson, toAddressRecord, type AddressRecord } from '@/lib/types';

type CheckoutPlan = {
  id: string;
  name: string;
  description: string | null;
  durationType: string;
  bowlSize: string;
  deliveryDays: number;
  price: number;
};

type DemoIntent = { paymentId: string; paymentNumber: string; amount: number; planName: string; renewing: boolean; description: string };

type Phase = 'idle' | 'creating' | 'awaiting' | 'verifying' | 'done';

function previewDates(startDate: string, count: number): Date[] {
  let cursor: Date;
  try {
    cursor = parseDateOnly(startDate);
  } catch {
    cursor = parseDateOnly(new Date().toISOString().slice(0, 10));
  }
  while (cursor.getUTCDay() === 0) {
    cursor = new Date(cursor.getTime() + 86400000);
  }
  const dates: Date[] = [];
  while (dates.length < count) {
    if (cursor.getUTCDay() !== 0) dates.push(cursor);
    cursor = new Date(cursor.getTime() + 86400000);
  }
  return dates;
}

export function CheckoutForm({
  plan,
  addresses: initialAddresses,
  renewal,
  subscriptionId,
  defaultStartDate,
  today,
  customer,
  demoMode,
}: {
  plan: CheckoutPlan;
  addresses: AddressRecord[];
  renewal: boolean;
  subscriptionId: string | null;
  defaultStartDate: string;
  today: string;
  customer: { fullName: string; mobile: string };
  demoMode: boolean;
}) {
  const router = useRouter();
  const [addresses, setAddresses] = useState(initialAddresses);
  const [addressId, setAddressId] = useState<string>(initialAddresses.find((item) => item.isDefault)?.id ?? initialAddresses[0]?.id ?? '');
  const [addingAddress, setAddingAddress] = useState(initialAddresses.length === 0);
  const [slot, setSlot] = useState<'MORNING' | 'EVENING'>('MORNING');
  const [startDate, setStartDate] = useState(defaultStartDate);
  const [phase, setPhase] = useState<Phase>('idle');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [demoIntent, setDemoIntent] = useState<DemoIntent | null>(null);

  const busy = phase !== 'idle';
  const selectedAddress = addresses.find((item) => item.id === addressId) ?? null;

  const schedule = useMemo(() => {
    if (renewal) return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) return null;
    try {
      const dates = previewDates(startDate, plan.deliveryDays);
      return { first: dates[0], last: dates[dates.length - 1] };
    } catch {
      return null;
    }
  }, [renewal, startDate, plan.deliveryDays]);

  const includes = PLAN_INCLUDES[plan.durationType === 'MONTHLY' ? 'monthly' : 'weekly'];

  function handleAddressSaved(saved: AddressRecord) {
    const record = toAddressRecord(saved);
    const next = initialAddresses.length === 0 && addresses.length === 0 ? [record] : [...addresses.filter((item) => item.id !== record.id), record];
    setAddresses(record.isDefault ? next.map((item) => ({ ...item, isDefault: item.id === record.id })) : next);
    setAddressId(record.id);
    setAddingAddress(false);
    setError(null);
    router.refresh();
  }

  async function loadRazorpayScript(): Promise<boolean> {
    if (window.Razorpay) return true;
    return new Promise((resolve) => {
      const existing = document.querySelector<HTMLScriptElement>('script[data-razorpay-checkout]');
      if (existing) {
        existing.addEventListener('load', () => resolve(Boolean(window.Razorpay)));
        existing.addEventListener('error', () => resolve(false));
        return;
      }
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.async = true;
      script.dataset.razorpayCheckout = 'true';
      script.onload = () => resolve(Boolean(window.Razorpay));
      script.onerror = () => resolve(false);
      document.body.appendChild(script);
    });
  }

  async function startPayment() {
    setError(null);
    setInfo(null);
    if (!addressId || !selectedAddress) {
      setError('Choose or add a delivery address before paying.');
      return;
    }
    if (!renewal && !/^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
      setError('Choose a start date for your plan.');
      return;
    }
    setPhase('creating');
    try {
      const body = renewal
        ? { planId: plan.id, addressId, deliverySlot: slot, subscriptionId, renewal: true }
        : { planId: plan.id, addressId, deliverySlot: slot, startDate };
      const data = await postJson('/api/payments/create', body);
      const intent = data.intent as
        | ({ mode: 'demo' } & DemoIntent)
        | {
            mode: 'razorpay';
            paymentId: string;
            keyId: string;
            razorpayOrderId: string;
            amountPaise: number;
            currency: string;
            name: string;
            description: string;
            prefill: { name: string; email?: string; contact: string };
          };

      if (intent.mode === 'demo') {
        setDemoIntent({
          paymentId: intent.paymentId,
          paymentNumber: intent.paymentNumber,
          amount: intent.amount,
          planName: intent.planName,
          renewing: intent.renewing,
          description: intent.description,
        });
        setPhase('idle');
        return;
      }

      const loaded = await loadRazorpayScript();
      if (!loaded || !window.Razorpay) {
        setError('Could not load Razorpay checkout. Check your internet connection and try again.');
        setPhase('idle');
        return;
      }

      const razorpay = new window.Razorpay({
        key: intent.keyId,
        amount: intent.amountPaise,
        currency: intent.currency,
        name: intent.name,
        description: intent.description,
        order_id: intent.razorpayOrderId,
        prefill: intent.prefill,
        theme: { color: '#123526' },
        handler: (response) => {
          setPhase('verifying');
          void (async () => {
            try {
              await postJson('/api/payments/verify', {
                razorpayOrderId: response.razorpay_order_id,
                razorpayPaymentId: response.razorpay_payment_id,
                razorpaySignature: response.razorpay_signature,
              });
              setPhase('done');
              router.push('/customer/subscription?paid=1');
              router.refresh();
            } catch (err) {
              setError(err instanceof Error ? err.message : 'Payment verification failed.');
              setPhase('idle');
            }
          })();
        },
        modal: {
          ondismiss: () => {
            setPhase((current) => (current === 'awaiting' ? 'idle' : current));
            setInfo((current) => current ?? 'Checkout closed. Your plan is not active until payment succeeds.');
          },
        },
      });
      razorpay.on('payment.failed', (response) => {
        setError(response.error?.description || 'The payment failed. No plan was activated.');
        setPhase('idle');
      });
      setPhase('awaiting');
      razorpay.open();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start the payment.');
      setPhase('idle');
    }
  }

  async function submitDemo(outcome: 'SUCCESS' | 'FAILED') {
    if (!demoIntent) return;
    setError(null);
    setPhase('verifying');
    try {
      const data = await postJson('/api/payments/verify', { demoPaymentId: demoIntent.paymentId, outcome });
      if (data.status === 'FAILED') {
        setDemoIntent(null);
        setPhase('idle');
        setError(typeof data.message === 'string' ? data.message : 'Payment failed. No plan was activated.');
        return;
      }
      setDemoIntent(null);
      setPhase('done');
      router.push('/customer/subscription?paid=1');
      router.refresh();
    } catch (err) {
      setDemoIntent(null);
      setPhase('idle');
      setError(err instanceof Error ? err.message : 'Payment verification failed.');
    }
  }

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.15fr_0.85fr]">
      <div className="min-w-0 space-y-6">
        {/* Address */}
        <section className="card p-5 sm:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-forest-50 text-forest-700"><MapPin className="h-[18px] w-[18px]" /></span>
              <div>
                <h2 className="font-display text-xl font-medium text-forest-950">1 · Delivery address</h2>
                <p className="text-xs text-muted">Pick a saved pin or add a new one.</p>
              </div>
            </div>
            {!addingAddress && addresses.length > 0 && (
              <button type="button" onClick={() => setAddingAddress(true)} className="btn-secondary btn-sm" disabled={busy}>
                <Plus className="h-3.5 w-3.5" /> Add new
              </button>
            )}
          </div>

          {addresses.length > 0 && (
            <div className="grid gap-3 sm:grid-cols-2">
              {addresses.map((address) => {
                const selected = address.id === addressId;
                return (
                  <button
                    key={address.id}
                    type="button"
                    onClick={() => setAddressId(address.id)}
                    disabled={busy}
                    className={`rounded-2xl border p-4 text-left transition ${selected ? 'border-forest-700 bg-forest-50/70 ring-2 ring-forest-100' : 'border-line bg-white hover:border-forest-200'}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-2 text-sm font-extrabold text-forest-950">
                        <span className={`grid h-5 w-5 place-items-center rounded-full border ${selected ? 'border-forest-800 bg-forest-800 text-white' : 'border-line bg-white text-transparent'}`}>
                          <Check className="h-3 w-3" />
                        </span>
                        {address.label}
                        {address.isDefault && <StatusBadge status="ACTIVE" label="Default" className="!px-2 !py-0.5 !text-[10px]" />}
                      </span>
                    </div>
                    <p className="mt-2 text-xs font-semibold text-forest-900">{address.fullName} · {address.mobile}</p>
                    <p className="mt-1 text-xs leading-relaxed text-muted">{formatAddress(address)}</p>
                    <p className="mt-1.5 text-[11px] font-semibold text-muted">Pin: {address.latitude.toFixed(5)}, {address.longitude.toFixed(5)}</p>
                  </button>
                );
              })}
            </div>
          )}

          {addingAddress && (
            <div className={addresses.length > 0 ? 'mt-5 rounded-2xl border border-line bg-forest-50/40 p-4 sm:p-5' : ''}>
              {addresses.length > 0 && (
                <div className="mb-4 flex items-center justify-between">
                  <p className="text-sm font-extrabold text-forest-950">New delivery address</p>
                  <button type="button" onClick={() => setAddingAddress(false)} className="btn-ghost btn-sm"><X className="h-3.5 w-3.5" /> Close</button>
                </div>
              )}
              <AddressForm defaults={customer} onSaved={handleAddressSaved} onCancel={addresses.length > 0 ? () => setAddingAddress(false) : undefined} />
            </div>
          )}
        </section>

        {/* Slot and start date */}
        <section className="card p-5 sm:p-6">
          <div className="mb-4 flex items-center gap-2.5">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-forest-50 text-forest-700"><Clock className="h-[18px] w-[18px]" /></span>
            <div>
              <h2 className="font-display text-xl font-medium text-forest-950">2 · {renewal ? 'Delivery preference' : 'Schedule'}</h2>
              <p className="text-xs text-muted">We deliver Monday to Saturday. Sundays are never counted.</p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <span className="label">Delivery window</span>
              <div className="grid gap-2">
                {(['MORNING', 'EVENING'] as const).map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setSlot(key)}
                    disabled={busy}
                    className={`rounded-xl border px-4 py-3 text-left text-sm font-bold transition ${slot === key ? 'border-forest-700 bg-forest-50 text-forest-950 ring-2 ring-forest-100' : 'border-line bg-white text-forest-900 hover:border-forest-200'}`}
                  >
                    {DELIVERY_SLOTS[key]}
                  </button>
                ))}
              </div>
            </div>
            <div>
              {renewal ? (
                <div className="rounded-xl border border-line bg-forest-50/60 px-4 py-3 text-xs leading-relaxed text-forest-900">
                  <p className="font-extrabold">Your renewal continues seamlessly.</p>
                  <p className="mt-1 text-muted">New bowls are added after your current last scheduled delivery date, so you never lose a paid day. Sundays stay excluded.</p>
                </div>
              ) : (
                <>
                  <label className="label" htmlFor="checkout-start">Preferred start date</label>
                  <input
                    id="checkout-start"
                    type="date"
                    className="input"
                    min={today}
                    value={startDate}
                    onChange={(event) => setStartDate(event.target.value)}
                    disabled={busy}
                  />
                  <p className="mt-2 text-[11px] leading-relaxed text-muted">
                    If you pick a Sunday, your first bowl arrives on Monday. Your pin address is used for every delivery in this plan.
                  </p>
                </>
              )}
            </div>
          </div>
        </section>
      </div>

      {/* Summary */}
      <aside className="min-w-0 lg:sticky lg:top-24 lg:self-start">
        <div className="card overflow-hidden">
          <div className="bg-forest-950 p-6 text-white">
            <p className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-gold-300">{renewal ? 'Renewal summary' : 'Order summary'}</p>
            <h2 className="mt-2 font-display text-2xl font-medium text-white">{plan.name}</h2>
            <p className="mt-1 text-xs font-semibold text-forest-100/65">
              {BOWL_SIZE_LABEL[plan.bowlSize] ?? plan.bowlSize} · {plan.deliveryDays} actual bowls
            </p>
            <div className="mt-5 flex items-end justify-between gap-3">
              <span className="font-display text-4xl font-semibold leading-none text-white">{formatINR(plan.price)}</span>
              <span className="pb-1 text-[11px] text-forest-100/60">incl. all taxes</span>
            </div>
          </div>

          <div className="space-y-4 p-6">
            {plan.description && <p className="text-sm leading-relaxed text-muted">{plan.description}</p>}

            <ul className="space-y-2">
              {includes.map((item) => (
                <li key={item} className="flex items-start gap-2 text-[13px] font-semibold text-forest-900">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-forest-600" /> {item}
                </li>
              ))}
            </ul>

            {!renewal && schedule && (
              <div className="rounded-2xl bg-forest-50/70 p-4 text-xs">
                <p className="flex items-center gap-1.5 font-extrabold text-forest-900"><CalendarDays className="h-3.5 w-3.5 text-gold-600" /> Delivery schedule</p>
                <p className="mt-2 text-forest-950">
                  First bowl: <span className="font-extrabold">{formatDisplayDate(schedule.first, { weekday: 'short' })}</span>
                </p>
                <p className="mt-0.5 text-forest-950">
                  Last bowl: <span className="font-extrabold">{formatDisplayDate(schedule.last, { weekday: 'short' })}</span>
                </p>
                <p className="mt-2 text-muted">
                  {plan.deliveryDays} delivery days across {Math.round((schedule.last.getTime() - schedule.first.getTime()) / 86400000) + 1} calendar days. Sundays excluded.
                </p>
              </div>
            )}

            {selectedAddress && (
              <div className="rounded-2xl border border-line p-4 text-xs">
                <p className="font-extrabold text-forest-950">Delivering to {selectedAddress.label}</p>
                <p className="mt-1 leading-relaxed text-muted">{formatAddress(selectedAddress)}</p>
              </div>
            )}

            {error && <Alert tone="error">{error}</Alert>}
            {info && !error && <Alert tone="info">{info}</Alert>}

            {demoMode && (
              <Alert tone="warning">
                Local test mode is on. No real money is charged. After you press pay, a test sheet asks you to simulate success or failure.
              </Alert>
            )}

            <button type="button" onClick={startPayment} disabled={busy || !selectedAddress || addresses.length === 0} className="btn-primary w-full !py-3.5 !text-[15px]">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CreditCard className="h-4 w-4" />}
              {phase === 'creating'
                ? 'Starting secure checkout…'
                : phase === 'awaiting'
                  ? 'Waiting for Razorpay…'
                  : phase === 'verifying'
                    ? 'Verifying payment…'
                    : `${renewal ? 'Pay' : 'Pay'} ${formatINR(plan.price)} securely`}
              {!busy && <ArrowRight className="h-4 w-4" />}
            </button>

            <p className="flex items-start gap-2 text-[11px] leading-relaxed text-muted">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-forest-600" />
              Your plan activates only after our server verifies the payment with Razorpay. If a payment fails, no plan is activated and no money is captured.
            </p>

            <Link href={renewal ? '/customer/subscription' : '/customer/plans'} className="block text-center text-xs font-bold text-forest-700 hover:text-forest-900">
              {renewal ? 'Back to my subscription' : 'Compare plans'}
            </Link>
          </div>
        </div>
      </aside>

      {/* Demo payment sheet */}
      {demoIntent && (
        <div className="fixed inset-0 z-[70] grid place-items-center bg-forest-950/60 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Test payment sheet">
          <div className="w-full max-w-md rounded-3xl border border-line bg-white p-6 shadow-soft">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="inline-flex items-center gap-1.5 rounded-full bg-gold-50 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-[0.14em] text-gold-700">
                  <Sparkles className="h-3 w-3" /> Local test payment
                </p>
                <h3 className="mt-3 font-display text-2xl font-medium text-forest-950">Simulate your payment</h3>
                <p className="mt-1 text-xs leading-relaxed text-muted">
                  This sheet exists only in development test mode. No real money moves. The same server verification runs as for Razorpay.
                </p>
              </div>
              <button type="button" onClick={() => setDemoIntent(null)} className="btn-ghost btn-sm !px-2" aria-label="Close test payment sheet" disabled={phase === 'verifying'}>
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 rounded-2xl bg-forest-50/70 p-4 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-muted">{demoIntent.planName}{demoIntent.renewing ? ' · renewal' : ''}</span>
                <span className="font-display text-xl font-semibold text-forest-950">{formatINR(demoIntent.amount)}</span>
              </div>
              <p className="mt-1 text-[11px] text-muted">Payment ref: {demoIntent.paymentNumber}</p>
            </div>

            <div className="mt-5 grid gap-2.5">
              <button type="button" onClick={() => submitDemo('SUCCESS')} disabled={phase === 'verifying'} className="btn-primary w-full !py-3">
                {phase === 'verifying' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                {phase === 'verifying' ? 'Verifying with server…' : 'Simulate successful payment'}
              </button>
              <button type="button" onClick={() => submitDemo('FAILED')} disabled={phase === 'verifying'} className="btn-secondary w-full !py-3">
                Simulate failed payment
              </button>
            </div>
            <p className="mt-3 text-center text-[11px] text-muted">Success activates the plan immediately. Failure activates nothing.</p>
          </div>
        </div>
      )}
    </div>
  );
}
