'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { AlertCircle, ArrowRight, Eye, EyeOff, Loader2, LockKeyhole, Mail, Phone, UserRound } from 'lucide-react';

export function RegisterForm() {
  const [form, setForm] = useState({ name: '', mobile: '', email: '', password: '', confirm: '' });
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  function update(key: keyof typeof form, value: string) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    if (form.password !== form.confirm) {
      setError('Passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      const response = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: form.name, mobile: form.mobile, email: form.email || undefined, password: form.password }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.ok) throw new Error(data.error || 'Could not create your account. Please try again.');
      window.location.assign(typeof data.redirect === 'string' ? data.redirect : '/customer');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create your account.');
      setLoading(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      {error && (
        <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-xs font-semibold leading-relaxed text-red-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div>
        <label className="label" htmlFor="reg-name">Full name</label>
        <div className="relative">
          <UserRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted/70" />
          <input id="reg-name" className="input pl-10" value={form.name} onChange={(e) => update('name', e.target.value)} placeholder="Aarav Sharma" autoComplete="name" required minLength={2} />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="reg-mobile">Mobile number</label>
          <div className="relative">
            <Phone className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted/70" />
            <input id="reg-mobile" className="input pl-10" value={form.mobile} onChange={(e) => update('mobile', e.target.value)} placeholder="98765 43210" inputMode="tel" autoComplete="tel" required />
          </div>
        </div>
        <div>
          <label className="label" htmlFor="reg-email">Email <span className="normal-case tracking-normal text-muted/70">(optional)</span></label>
          <div className="relative">
            <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted/70" />
            <input id="reg-email" className="input pl-10" type="email" value={form.email} onChange={(e) => update('email', e.target.value)} placeholder="you@example.com" autoComplete="email" />
          </div>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="reg-password">Create password</label>
          <div className="relative">
            <LockKeyhole className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted/70" />
            <input
              id="reg-password"
              className="input pl-10 pr-10"
              type={showPassword ? 'text' : 'password'}
              value={form.password}
              onChange={(e) => update('password', e.target.value)}
              placeholder="8+ chars, letter & number"
              autoComplete="new-password"
              required
              minLength={8}
            />
            <button type="button" onClick={() => setShowPassword((v) => !v)} className="absolute right-2 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-lg text-muted hover:bg-forest-50" aria-label={showPassword ? 'Hide password' : 'Show password'}>
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>
        <div>
          <label className="label" htmlFor="reg-confirm">Confirm password</label>
          <div className="relative">
            <LockKeyhole className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted/70" />
            <input
              id="reg-confirm"
              className="input pl-10"
              type={showPassword ? 'text' : 'password'}
              value={form.confirm}
              onChange={(e) => update('confirm', e.target.value)}
              placeholder="Repeat your password"
              autoComplete="new-password"
              required
            />
          </div>
        </div>
      </div>

      <p className="rounded-xl bg-forest-50 px-3.5 py-3 text-xs leading-relaxed text-forest-800">
        You will add your delivery address and exact map pin at checkout, before your first subscription.
      </p>

      <button type="submit" disabled={loading} className="btn-primary w-full !py-3">
        {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
        {loading ? 'Creating your account…' : 'Create my account'}
        {!loading && <ArrowRight className="h-4 w-4" />}
      </button>

      <p className="text-center text-xs text-muted">
        Already have an account?{' '}
        <Link href="/login" className="font-bold text-forest-800 underline decoration-gold-400 decoration-2 underline-offset-4 hover:text-forest-600">
          Sign in to the Customer Panel
        </Link>
      </p>
      <p className="text-center text-[11px] leading-relaxed text-muted/75">
        By creating an account you agree to receive service messages about your subscriptions and deliveries. Admin and delivery accounts are created only by Fruit Bowl.
      </p>
    </form>
  );
}
