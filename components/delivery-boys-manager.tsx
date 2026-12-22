'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Bike, Loader2, Pencil, Plus, Power, Save, UserPlus, X } from 'lucide-react';
import { Alert, StatusBadge } from '@/components/ui';
import { deleteJson, patchJson, postJson } from '@/lib/types';

export type PartnerView = {
  id: string;
  userId: string;
  name: string;
  email: string | null;
  mobile: string;
  areas: string[];
  vehicleType: string | null;
  vehicleNumber: string | null;
  isActive: boolean;
  activeDeliveries: number;
  totalDeliveries: number;
};

type FormState = {
  name: string;
  email: string;
  mobile: string;
  password: string;
  areas: string;
  vehicleType: string;
  vehicleNumber: string;
};

const EMPTY: FormState = { name: '', email: '', mobile: '', password: '', areas: '', vehicleType: '', vehicleNumber: '' };

export function DeliveryBoysManager({ initialPartners }: { initialPartners: PartnerView[] }) {
  const router = useRouter();
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<PartnerView | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function openCreate() {
    setEditing(null);
    setForm(EMPTY);
    setError(null);
    setMessage(null);
    setFormOpen(true);
  }

  function openEdit(partner: PartnerView) {
    setEditing(partner);
    setForm({
      name: partner.name,
      email: partner.email ?? '',
      mobile: partner.mobile,
      password: '',
      areas: partner.areas.join(', '),
      vehicleType: partner.vehicleType ?? '',
      vehicleNumber: partner.vehicleNumber ?? '',
    });
    setError(null);
    setMessage(null);
    setFormOpen(true);
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    const areas = form.areas.split(',').map((area) => area.trim()).filter(Boolean);
    if (areas.length === 0) {
      setError('Add at least one delivery area, separated by commas.');
      return;
    }
    setBusy('save');
    try {
      if (editing) {
        const body: Record<string, unknown> = {
          name: form.name,
          mobile: form.mobile,
          areas,
          vehicleType: form.vehicleType.trim() || null,
          vehicleNumber: form.vehicleNumber.trim() || null,
        };
        if (form.password) body.password = form.password;
        const data = await patchJson(`/api/admin/delivery-boys/${editing.id}`, body);
        setMessage({ tone: 'success', text: typeof data.message === 'string' ? data.message : 'Partner updated.' });
      } else {
        const data = await postJson('/api/admin/delivery-boys', {
          name: form.name,
          email: form.email,
          mobile: form.mobile,
          password: form.password,
          areas,
          vehicleType: form.vehicleType.trim() || null,
          vehicleNumber: form.vehicleNumber.trim() || null,
        });
        setMessage({ tone: 'success', text: `${(data.deliveryBoy as { name?: string })?.name ?? 'Partner'} added. They can sign in from the Delivery Panel now.` });
      }
      setFormOpen(false);
      setEditing(null);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the partner.');
    } finally {
      setBusy(null);
    }
  }

  async function toggleActive(partner: PartnerView) {
    const next = !partner.isActive;
    const confirmText = next
      ? `Reactivate ${partner.name}? They can sign in to the Delivery Panel again.`
      : `Deactivate ${partner.name}? They will be signed out immediately and cannot receive new deliveries.`;
    if (!window.confirm(confirmText)) return;
    setBusy(`toggle-${partner.id}`);
    setMessage(null);
    try {
      const data = await patchJson(`/api/admin/delivery-boys/${partner.id}`, { isActive: next });
      setMessage({ tone: 'success', text: typeof data.message === 'string' ? data.message : 'Partner updated.' });
      router.refresh();
    } catch (err) {
      setMessage({ tone: 'error', text: err instanceof Error ? err.message : 'Could not update the partner.' });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-5">
      {message && <Alert tone={message.tone}>{message.text}</Alert>}

      {formOpen && (
        <div className="card p-5 sm:p-6">
          <div className="mb-4 flex items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-2xl font-medium text-forest-950">{editing ? `Edit ${editing.name}` : 'Add a delivery partner'}</h2>
              <p className="mt-1 text-xs text-muted">{editing ? 'Update contact details, areas, vehicle or reset the password.' : 'Create a delivery panel login. The partner can only see orders assigned to them.'}</p>
            </div>
            <button type="button" onClick={() => { setFormOpen(false); setEditing(null); }} className="btn-ghost btn-sm !px-2" aria-label="Close form">
              <X className="h-4 w-4" />
            </button>
          </div>
          {error && <Alert tone="error" className="mb-4">{error}</Alert>}
          <form onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="label" htmlFor="boy-name">Full name</label>
              <input id="boy-name" className="input" value={form.name} onChange={(e) => update('name', e.target.value)} required minLength={2} />
            </div>
            <div>
              <label className="label" htmlFor="boy-email">Email (login)</label>
              <input id="boy-email" className="input" type="email" value={form.email} onChange={(e) => update('email', e.target.value)} required={!editing} disabled={Boolean(editing)} placeholder="partner@fruitbowl.in" />
            </div>
            <div>
              <label className="label" htmlFor="boy-mobile">Mobile</label>
              <input id="boy-mobile" className="input" value={form.mobile} onChange={(e) => update('mobile', e.target.value)} required inputMode="tel" placeholder="10-digit mobile" />
            </div>
            <div>
              <label className="label" htmlFor="boy-password">{editing ? 'New password (optional)' : 'Password'}</label>
              <input
                id="boy-password"
                className="input"
                type="password"
                value={form.password}
                onChange={(e) => update('password', e.target.value)}
                required={!editing}
                minLength={8}
                autoComplete="new-password"
                placeholder={editing ? 'Leave blank to keep current' : '8+ chars, letter & number'}
              />
            </div>
            <div>
              <label className="label" htmlFor="boy-vehicle">Vehicle type</label>
              <input id="boy-vehicle" className="input" value={form.vehicleType} onChange={(e) => update('vehicleType', e.target.value)} placeholder="Bike / Scooter / EV" />
            </div>
            <div>
              <label className="label" htmlFor="boy-number">Vehicle number</label>
              <input id="boy-number" className="input" value={form.vehicleNumber} onChange={(e) => update('vehicleNumber', e.target.value)} placeholder="KA 01 AB 1234" />
            </div>
            <div className="sm:col-span-2 lg:col-span-3">
              <label className="label" htmlFor="boy-areas">Delivery areas <span className="normal-case tracking-normal text-muted/70">(comma separated)</span></label>
              <input id="boy-areas" className="input" value={form.areas} onChange={(e) => update('areas', e.target.value)} required placeholder="Indiranagar, Koramangala, HSR Layout" />
            </div>
            <div className="flex flex-wrap gap-2 sm:col-span-2 lg:col-span-3">
              <button type="submit" disabled={busy !== null} className="btn-primary">
                {busy === 'save' ? <Loader2 className="h-4 w-4 animate-spin" /> : editing ? <Save className="h-4 w-4" /> : <UserPlus className="h-4 w-4" />}
                {busy === 'save' ? 'Saving…' : editing ? 'Save partner' : 'Create partner login'}
              </button>
              <button type="button" onClick={() => { setFormOpen(false); setEditing(null); }} className="btn-secondary" disabled={busy !== null}>Cancel</button>
            </div>
          </form>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">{initialPartners.length} partner{initialPartners.length === 1 ? '' : 's'} · {initialPartners.filter((partner) => partner.isActive).length} active</p>
        {!formOpen && (
          <button type="button" onClick={openCreate} className="btn-primary btn-sm">
            <Plus className="h-4 w-4" /> Add partner
          </button>
        )}
      </div>

      {initialPartners.length === 0 ? (
        <div className="card px-6 py-12 text-center">
          <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-forest-50 text-forest-600"><Bike className="h-6 w-6" /></span>
          <h2 className="mt-4 font-display text-2xl font-medium text-forest-950">No delivery partners yet</h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-muted">Add a partner to create their Delivery Panel login. They will only see orders assigned to them.</p>
          <button type="button" onClick={openCreate} className="btn-primary mt-5"><UserPlus className="h-4 w-4" /> Add first partner</button>
        </div>
      ) : (
        <div className="table-shell overflow-x-auto">
          <table className="w-full min-w-[980px]">
            <thead className="bg-forest-50/60">
              <tr className="border-b border-line">
                <th className="th">Partner</th>
                <th className="th">Areas</th>
                <th className="th">Vehicle</th>
                <th className="th">Deliveries</th>
                <th className="th">Status</th>
                <th className="th text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {initialPartners.map((partner) => (
                <tr key={partner.id} className="border-b border-line last:border-b-0">
                  <td className="td !py-3.5">
                    <p className="text-sm font-extrabold text-forest-950">{partner.name}</p>
                    <p className="mt-0.5 text-[11px] text-muted">{partner.mobile}{partner.email ? ` · ${partner.email}` : ''}</p>
                  </td>
                  <td className="td !py-3.5">
                    <div className="flex max-w-[240px] flex-wrap gap-1">
                      {partner.areas.length === 0 ? <span className="text-xs text-muted">—</span> : partner.areas.map((area) => (
                        <span key={area} className="rounded-full bg-forest-50 px-2.5 py-1 text-[10px] font-bold text-forest-800">{area}</span>
                      ))}
                    </div>
                  </td>
                  <td className="td !py-3.5 text-xs text-muted">
                    {partner.vehicleType || partner.vehicleNumber ? (
                      <>
                        <span className="block font-bold text-forest-900">{partner.vehicleType || 'Vehicle'}</span>
                        {partner.vehicleNumber && <span>{partner.vehicleNumber}</span>}
                      </>
                    ) : '—'}
                  </td>
                  <td className="td !py-3.5 text-xs">
                    <span className="font-extrabold text-forest-950">{partner.activeDeliveries}</span> active
                    <span className="block text-[10px] text-muted">{partner.totalDeliveries} total assigned</span>
                  </td>
                  <td className="td !py-3.5">
                    <StatusBadge status={partner.isActive ? 'ACTIVE' : 'INACTIVE'} />
                  </td>
                  <td className="td !py-3.5 text-right">
                    <div className="flex justify-end gap-1.5">
                      <button type="button" onClick={() => openEdit(partner)} className="btn-secondary btn-sm" disabled={busy !== null}>
                        <Pencil className="h-3.5 w-3.5" /> Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleActive(partner)}
                        disabled={busy !== null}
                        className={partner.isActive ? 'btn-danger btn-sm' : 'btn-primary btn-sm'}
                      >
                        {busy === `toggle-${partner.id}` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Power className="h-3.5 w-3.5" />}
                        {partner.isActive ? 'Deactivate' : 'Activate'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <p className="text-[11px] leading-relaxed text-muted">
        Deactivating a partner signs them out immediately and blocks new sign-ins. Existing delivery history stays intact. Resetting a password also ends their current sessions.
      </p>
    </div>
  );
}
