'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  ArrowRight,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  ShieldCheck,
  Smartphone,
  Truck,
  UserRound,
  type LucideIcon,
} from 'lucide-react';
import { cn } from '@/lib/format';

export type RoleKey = 'ADMIN' | 'DELIVERY_BOY' | 'CUSTOMER';

const CARDS: Array<{
  role: RoleKey;
  title: string;
  kicker: string;
  description: string;
  icon: LucideIcon;
  accent: string;
  iconBox: string;
  button: string;
  identifierLabel: string;
  identifierPlaceholder: string;
}> = [
  {
    role: 'ADMIN',
    title: 'Admin Panel',
    kicker: 'Business control',
    description: 'Menus, subscriptions, orders, partners, inventory and reports.',
    icon: ShieldCheck,
    accent: 'from-forest-900 to-forest-800',
    iconBox: 'bg-gold-400/20 text-gold-300 ring-gold-300/25',
    button: 'bg-forest-900 text-white hover:bg-forest-800',
    identifierLabel: 'Admin email',
    identifierPlaceholder: 'admin@fruitbowl.in',
  },
  {
    role: 'DELIVERY_BOY',
    title: 'Delivery Panel',
    kicker: 'On the road',
    description: 'Assigned deliveries, map pins and one-tap status updates.',
    icon: Truck,
    accent: 'from-[#1D4B58] to-[#14353F]',
    iconBox: 'bg-sky-300/15 text-sky-200 ring-sky-200/20',
    button: 'bg-[#14353F] text-white hover:bg-[#1D4B58]',
    identifierLabel: 'Partner email',
    identifierPlaceholder: 'suresh@fruitbowl.in',
  },
  {
    role: 'CUSTOMER',
    title: 'Customer Panel',
    kicker: 'Your fruit ritual',
    description: 'Weekly menu, deliveries, pauses, skips, payments and addresses.',
    icon: UserRound,
    accent: 'from-forest-700 to-forest-600',
    iconBox: 'bg-white/15 text-white ring-white/20',
    button: 'bg-forest-700 text-white hover:bg-forest-800',
    identifierLabel: 'Email or mobile number',
    identifierPlaceholder: 'you@example.com or 98765 43210',
  },
];

async function postJson(url: string, body: unknown) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  let data: { ok?: boolean; error?: string; [key: string]: unknown } = {};
  try {
    data = await response.json();
  } catch {
    data = { error: 'Unexpected server response. Please try again.' };
  }
  if (!response.ok || !data.ok) throw new Error(data.error || 'Something went wrong. Please try again.');
  return data;
}

function LoginCard({ card, highlight, showDemoHints }: { card: (typeof CARDS)[number]; highlight: boolean; showDemoHints: boolean }) {
  const isCustomer = card.role === 'CUSTOMER';
  const [mode, setMode] = useState<'password' | 'otp'>('password');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [otpMobile, setOtpMobile] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpStep, setOtpStep] = useState<'mobile' | 'code'>('mobile');
  const [devCode, setDevCode] = useState<string | null>(null);
  const [devNotice, setDevNotice] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const Icon = card.icon;

  function switchMode(next: 'password' | 'otp') {
    setMode(next);
    setError(null);
    setInfo(null);
  }

  async function onPasswordSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      const data = await postJson('/api/auth/login', { role: card.role, identifier, password });
      window.location.assign(typeof data.redirect === 'string' ? data.redirect : '/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign in failed.');
      setLoading(false);
    }
  }

  async function onRequestOtp(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      const data = await postJson('/api/auth/otp/request', { mobile: otpMobile });
      setInfo(typeof data.message === 'string' ? data.message : 'Code requested.');
      if (typeof data.devCode === 'string') {
        setDevCode(data.devCode);
        setDevNotice(typeof data.devNotice === 'string' ? data.devNotice : null);
      } else {
        setDevCode(null);
        setDevNotice(null);
      }
      setOtpStep('code');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not request a code.');
    } finally {
      setLoading(false);
    }
  }

  async function onVerifyOtp(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const data = await postJson('/api/auth/otp/verify', { mobile: otpMobile, code: otpCode });
      window.location.assign(typeof data.redirect === 'string' ? data.redirect : '/customer');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed.');
      setLoading(false);
    }
  }

  return (
    <div
      className={cn(
        'card flex flex-col overflow-hidden transition duration-300 hover:-translate-y-0.5 hover:shadow-soft',
        highlight && 'ring-2 ring-gold-400 ring-offset-2 ring-offset-cream',
      )}
    >
      <div className={cn('relative bg-gradient-to-br p-4 text-white sm:p-6', card.accent)}>
        <div className="pointer-events-none absolute -right-9 -top-10 h-32 w-32 rounded-full border-[18px] border-white/[0.06]" />
        <div className="pointer-events-none absolute -bottom-12 right-14 h-24 w-24 rounded-full bg-white/[0.04]" />
        <div className="relative flex items-start justify-between gap-3">
          <span className={cn('grid h-11 w-11 place-items-center rounded-2xl ring-1', card.iconBox)}>
            <Icon className="h-5 w-5" strokeWidth={1.9} />
          </span>
          <span className="rounded-full bg-white/10 px-2.5 py-1 text-[9.5px] font-extrabold uppercase tracking-[0.16em] text-white/75 ring-1 ring-white/10">
            {card.kicker}
          </span>
        </div>
        <h2 className="relative mt-3 font-display text-[1.4rem] font-medium leading-none text-white sm:mt-4 sm:text-[1.65rem]">{card.title}</h2>
        <p className="relative mt-1.5 text-[12px] leading-relaxed text-white/70 sm:mt-2 sm:text-[13px]">{card.description}</p>
      </div>

      <div className="flex flex-1 flex-col p-4 sm:p-6">
        {isCustomer && (
          <div className="mb-3 grid grid-cols-2 rounded-xl bg-forest-50 p-1 sm:mb-5">
            <button
              type="button"
              onClick={() => switchMode('password')}
              className={cn('flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-bold transition', mode === 'password' ? 'bg-white text-forest-950 shadow-sm' : 'text-muted hover:text-forest-900')}
            >
              <KeyRound className="h-3.5 w-3.5" /> Password
            </button>
            <button
              type="button"
              onClick={() => switchMode('otp')}
              className={cn('flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-bold transition', mode === 'otp' ? 'bg-white text-forest-950 shadow-sm' : 'text-muted hover:text-forest-900')}
            >
              <Smartphone className="h-3.5 w-3.5" /> Mobile OTP
            </button>
          </div>
        )}

        {error && (
          <div role="alert" className="mb-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold leading-relaxed text-red-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
        {info && !error && (
          <div className="mb-4 rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-2.5 text-xs leading-relaxed text-sky-800">{info}</div>
        )}

        {mode === 'password' || !isCustomer ? (
          <form onSubmit={onPasswordSubmit} className="flex flex-1 flex-col">
            <label className="label" htmlFor={`${card.role}-identifier`}>
              {card.identifierLabel}
            </label>
            <input
              id={`${card.role}-identifier`}
              className="input"
              value={identifier}
              onChange={(event) => setIdentifier(event.target.value)}
              placeholder={card.identifierPlaceholder}
              autoComplete={card.role === 'CUSTOMER' ? 'username' : 'email'}
              required
            />
            <div className="mt-3 sm:mt-4">
              <label className="label" htmlFor={`${card.role}-password`}>
                Password
              </label>
              <div className="relative">
                <input
                  id={`${card.role}-password`}
                  className="input pr-11"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Enter your password"
                  autoComplete="current-password"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((value) => !value)}
                  className="absolute right-2 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-lg text-muted hover:bg-forest-50 hover:text-forest-900"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button type="submit" disabled={loading} className={cn('btn mt-4 w-full sm:mt-6', card.button)}>
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {loading ? 'Signing in…' : `Sign in to ${card.title}`}
              {!loading && <ArrowRight className="h-4 w-4" />}
            </button>

            {isCustomer && (
              <p className="mt-4 text-center text-xs text-muted">
                New to Fruit Bowl?{' '}
                <Link href="/register" className="font-bold text-forest-800 underline decoration-gold-400 decoration-2 underline-offset-4 hover:text-forest-600">
                  Create a customer account
                </Link>
              </p>
            )}
            {!isCustomer && (
              <p className="mt-5 text-center text-[11px] leading-relaxed text-muted/80">
                {card.role === 'ADMIN' ? 'Authorised store administrators only.' : 'Accounts are created by the Fruit Bowl admin team.'}
              </p>
            )}
          </form>
        ) : otpStep === 'mobile' ? (
          <form onSubmit={onRequestOtp} className="flex flex-1 flex-col">
            <label className="label" htmlFor="otp-mobile">
              Registered mobile number
            </label>
            <input
              id="otp-mobile"
              className="input"
              inputMode="numeric"
              value={otpMobile}
              onChange={(event) => setOtpMobile(event.target.value)}
              placeholder="10-digit mobile number"
              autoComplete="tel"
              required
            />
            <p className="mt-3 text-xs leading-relaxed text-muted">We will text you a 6-digit code. It expires in 10 minutes and can be used once.</p>
            <button type="submit" disabled={loading} className={cn('btn mt-4 w-full sm:mt-6', card.button)}>
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Smartphone className="h-4 w-4" />}
              {loading ? 'Sending code…' : 'Send login code'}
            </button>
          </form>
        ) : (
          <form onSubmit={onVerifyOtp} className="flex flex-1 flex-col">
            <div className="mb-4 rounded-xl bg-forest-50 px-3.5 py-3 text-xs text-forest-900">
              Code sent to <span className="font-extrabold">+91 {otpMobile}</span>
              <button type="button" onClick={() => { setOtpStep('mobile'); setOtpCode(''); setDevCode(null); setError(null); }} className="ml-2 font-bold text-forest-700 underline underline-offset-2">
                Change
              </button>
            </div>
            {devCode && (
              <div className="mb-4 rounded-xl border border-gold-200 bg-gold-50 px-3.5 py-3 text-xs leading-relaxed text-gold-700">
                <p className="font-extrabold">Development code: <span className="font-mono text-base tracking-[0.2em] text-forest-950">{devCode}</span></p>
                <p className="mt-1 text-gold-700/80">{devNotice}</p>
              </div>
            )}
            <label className="label" htmlFor="otp-code">
              6-digit code
            </label>
            <input
              id="otp-code"
              className="input text-center text-xl font-extrabold tracking-[0.4em]"
              inputMode="numeric"
              maxLength={6}
              value={otpCode}
              onChange={(event) => setOtpCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="••••••"
              autoComplete="one-time-code"
              required
            />
            <button type="submit" disabled={loading || otpCode.length !== 6} className={cn('btn mt-4 w-full sm:mt-6', card.button)}>
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />}
              {loading ? 'Verifying…' : 'Verify & sign in'}
            </button>
            <button type="button" onClick={onRequestOtp} disabled={loading} className="mt-3 text-center text-xs font-bold text-forest-700 hover:text-forest-900">
              Resend code
            </button>
          </form>
        )}

        {showDemoHints && (
          <div className="mt-3 rounded-xl border border-dashed border-forest-200 bg-forest-50/60 px-3.5 py-2.5 text-[11px] leading-relaxed text-forest-800 sm:mt-5 sm:py-3">
            <p className="font-extrabold uppercase tracking-[0.12em] text-forest-700">Local preview logins</p>
            {card.role === 'ADMIN' && <p className="mt-1 font-mono">admin@fruitbowl.in · Admin@12345</p>}
            {card.role === 'DELIVERY_BOY' && <p className="mt-1 font-mono">suresh@fruitbowl.in · Delivery@12345</p>}
            {card.role === 'CUSTOMER' && <p className="mt-1 font-mono">aarav@fruitbowl.in · Customer@12345</p>}
          </div>
        )}
      </div>
    </div>
  );
}

export function LoginPanels({ highlight, showDemoHints, denied, only }: { highlight?: string; showDemoHints: boolean; denied?: boolean; only?: RoleKey }) {
  const cards = only ? CARDS.filter((card) => card.role === only) : CARDS;
  const single = cards.length === 1;
  return (
    <div>
      {denied && (
        <div className="mx-auto mb-6 max-w-2xl rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-center text-sm font-semibold text-amber-800">
          Please sign in through the panel for your role to open that dashboard.
        </div>
      )}
      <div className={cn(single ? 'mx-auto w-full max-w-md' : 'grid items-stretch gap-5 lg:grid-cols-3 lg:gap-6')}>
        {cards.map((card) => (
          <LoginCard
            key={card.role}
            card={card}
            highlight={highlight === card.role.toLowerCase() || (highlight === 'delivery' && card.role === 'DELIVERY_BOY')}
            showDemoHints={showDemoHints}
          />
        ))}
      </div>
    </div>
  );
}
