'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Check, Home, Loader2, MapPin, Pencil, Plus, Star, Trash2, X } from 'lucide-react';
import { MapPinPicker } from '@/components/map-pin-picker';
import { Alert, StatusBadge } from '@/components/ui';
import { formatAddress } from '@/lib/address';
import { deleteJson, patchJson, postJson, type AddressRecord, type GeocodeAddress } from '@/lib/types';

const EMPTY_FORM = {
  label: 'Home',
  fullName: '',
  mobile: '',
  houseFlat: '',
  building: '',
  street: '',
  area: '',
  city: 'Bengaluru',
  state: 'Karnataka',
  pincode: '',
  landmark: '',
  isDefault: false,
};

type FormState = typeof EMPTY_FORM;

function toForm(address: AddressRecord): FormState {
  return {
    label: address.label,
    fullName: address.fullName,
    mobile: address.mobile,
    houseFlat: address.houseFlat,
    building: address.building ?? '',
    street: address.street,
    area: address.area,
    city: address.city,
    state: address.state ?? '',
    pincode: address.pincode,
    landmark: address.landmark ?? '',
    isDefault: address.isDefault,
  };
}

export function AddressForm({
  initial,
  defaults,
  onSaved,
  onCancel,
}: {
  initial?: AddressRecord | null;
  defaults?: { fullName?: string; mobile?: string };
  onSaved: (address: AddressRecord) => void;
  onCancel?: () => void;
}) {
  const [form, setForm] = useState<FormState>(() =>
    initial
      ? toForm(initial)
      : { ...EMPTY_FORM, fullName: defaults?.fullName ?? '', mobile: defaults?.mobile ?? '', isDefault: !initial },
  );
  const [pin, setPin] = useState<{ latitude: number; longitude: number } | null>(
    initial ? { latitude: initial.latitude, longitude: initial.longitude } : null,
  );
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function applyResolved(address: GeocodeAddress) {
    setForm((prev) => ({
      ...prev,
      street: prev.street || address.street || '',
      area: prev.area || address.area || '',
      city: address.city || prev.city,
      state: address.state || prev.state,
      pincode: /^\d{6}$/.test(address.pincode ?? '') ? (prev.pincode || (address.pincode as string)) : prev.pincode,
    }));
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    if (!pin) {
      setError('Place your delivery pin on the map. Tap the map, search, or use your location.');
      return;
    }
    setSaving(true);
    try {
      const body = {
        label: form.label || 'Home',
        fullName: form.fullName,
        mobile: form.mobile,
        houseFlat: form.houseFlat,
        building: form.building || null,
        street: form.street,
        area: form.area,
        city: form.city,
        state: form.state || null,
        pincode: form.pincode,
        landmark: form.landmark || null,
        latitude: pin.latitude,
        longitude: pin.longitude,
        isDefault: form.isDefault,
      };
      const data = initial ? await patchJson(`/api/customer/addresses/${initial.id}`, body) : await postJson('/api/customer/addresses', body);
      onSaved(data.address as AddressRecord);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the address.');
      setSaving(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      {error && <Alert tone="error">{error}</Alert>}

      <div>
        <p className="label">Delivery pin (required)</p>
        <MapPinPicker value={pin} onChange={(latitude, longitude) => setPin({ latitude, longitude })} onResolved={applyResolved} />
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div>
          <label className="label" htmlFor="addr-label">Save as</label>
          <select id="addr-label" className="input" value={form.label} onChange={(e) => update('label', e.target.value)}>
            <option value="Home">Home</option>
            <option value="Work">Work</option>
            <option value="Parents">Parents</option>
            <option value="Other">Other</option>
          </select>
        </div>
        <div>
          <label className="label" htmlFor="addr-name">Recipient name</label>
          <input id="addr-name" className="input" value={form.fullName} onChange={(e) => update('fullName', e.target.value)} required minLength={2} />
        </div>
        <div>
          <label className="label" htmlFor="addr-mobile">Recipient mobile</label>
          <input id="addr-mobile" className="input" value={form.mobile} onChange={(e) => update('mobile', e.target.value)} inputMode="tel" required placeholder="10-digit mobile" />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div>
          <label className="label" htmlFor="addr-house">House / flat no.</label>
          <input id="addr-house" className="input" value={form.houseFlat} onChange={(e) => update('houseFlat', e.target.value)} required placeholder="Flat 302, Tower B" />
        </div>
        <div>
          <label className="label" htmlFor="addr-building">Building / society</label>
          <input id="addr-building" className="input" value={form.building} onChange={(e) => update('building', e.target.value)} placeholder="Green Meadows" />
        </div>
        <div>
          <label className="label" htmlFor="addr-street">Street</label>
          <input id="addr-street" className="input" value={form.street} onChange={(e) => update('street', e.target.value)} required placeholder="12th Main Road" />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label className="label" htmlFor="addr-area">Area</label>
          <input id="addr-area" className="input" value={form.area} onChange={(e) => update('area', e.target.value)} required placeholder="Indiranagar" />
        </div>
        <div>
          <label className="label" htmlFor="addr-city">City</label>
          <input id="addr-city" className="input" value={form.city} onChange={(e) => update('city', e.target.value)} required />
        </div>
        <div>
          <label className="label" htmlFor="addr-state">State</label>
          <input id="addr-state" className="input" value={form.state} onChange={(e) => update('state', e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="addr-pin">PIN code</label>
          <input id="addr-pin" className="input" value={form.pincode} onChange={(e) => update('pincode', e.target.value)} required inputMode="numeric" maxLength={6} placeholder="560038" />
        </div>
      </div>

      <div>
        <label className="label" htmlFor="addr-landmark">Landmark / delivery note <span className="normal-case tracking-normal text-muted/70">(optional)</span></label>
        <input id="addr-landmark" className="input" value={form.landmark} onChange={(e) => update('landmark', e.target.value)} placeholder="Near the park gate, call on arrival" />
      </div>

      <label className="flex items-center gap-2.5 text-sm font-semibold text-forest-900">
        <input type="checkbox" className="h-4 w-4 rounded border-line accent-forest-900" checked={form.isDefault} onChange={(e) => update('isDefault', e.target.checked)} />
        Use this as my default delivery address
      </label>

      <div className="flex flex-wrap items-center gap-2">
        <button type="submit" disabled={saving} className="btn-primary">
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
          {saving ? 'Saving…' : initial ? 'Save changes' : 'Save address'}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} className="btn-secondary" disabled={saving}>
            <X className="h-4 w-4" /> Cancel
          </button>
        )}
      </div>
    </form>
  );
}

export function AddressManager({ initialAddresses }: { initialAddresses: AddressRecord[] }) {
  const router = useRouter();
  const [addresses, setAddresses] = useState(initialAddresses);
  const [mode, setMode] = useState<'list' | 'new' | string>('list');
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  function refresh(next: AddressRecord[]) {
    setAddresses(next);
    router.refresh();
  }

  async function makeDefault(address: AddressRecord) {
    setBusyId(address.id);
    setMessage(null);
    try {
      await patchJson(`/api/customer/addresses/${address.id}`, { ...address, isDefault: true });
      refresh(addresses.map((item) => ({ ...item, isDefault: item.id === address.id })));
      setMessage({ tone: 'success', text: `${address.label} is now your default address.` });
    } catch (err) {
      setMessage({ tone: 'error', text: err instanceof Error ? err.message : 'Could not update the address.' });
    } finally {
      setBusyId(null);
    }
  }

  async function remove(address: AddressRecord) {
    if (!window.confirm(`Delete the address "${address.label}"?`)) return;
    setBusyId(address.id);
    setMessage(null);
    try {
      await deleteJson(`/api/customer/addresses/${address.id}`);
      const remaining = addresses.filter((item) => item.id !== address.id);
      if (address.isDefault && remaining.length > 0) remaining[0] = { ...remaining[0], isDefault: true };
      refresh(remaining);
      setMessage({ tone: 'success', text: 'Address deleted.' });
    } catch (err) {
      setMessage({ tone: 'error', text: err instanceof Error ? err.message : 'Could not delete the address.' });
    } finally {
      setBusyId(null);
    }
  }

  if (mode !== 'list') {
    const editing = mode === 'new' ? null : addresses.find((item) => item.id === mode) ?? null;
    return (
      <div className="card p-5 sm:p-6">
        <div className="mb-5 flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl font-medium text-forest-950">{editing ? `Edit ${editing.label} address` : 'Add a new address'}</h2>
            <p className="mt-1 text-xs text-muted">Place your exact pin so our delivery partner finds your door.</p>
          </div>
          <button type="button" onClick={() => setMode('list')} className="btn-ghost btn-sm">
            <X className="h-4 w-4" /> Close
          </button>
        </div>
        <AddressForm
          initial={editing}
          onCancel={() => setMode('list')}
          onSaved={(address) => {
            const next = editing ? addresses.map((item) => (item.id === address.id ? address : item)) : [...addresses, address];
            const normalised = address.isDefault ? next.map((item) => ({ ...item, isDefault: item.id === address.id })) : next;
            refresh(normalised);
            setMode('list');
            setMessage({ tone: 'success', text: editing ? 'Address updated.' : 'Address saved. You can use it at checkout now.' });
          }}
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {message && <Alert tone={message.tone}>{message.text}</Alert>}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">{addresses.length === 0 ? 'No saved addresses yet.' : `${addresses.length} saved address${addresses.length === 1 ? '' : 'es'} · up to 10 allowed.`}</p>
        <button type="button" onClick={() => { setMessage(null); setMode('new'); }} className="btn-primary btn-sm">
          <Plus className="h-4 w-4" /> Add new address
        </button>
      </div>

      {addresses.length === 0 ? (
        <div className="card p-8 text-center">
          <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-forest-50 text-forest-600"><MapPin className="h-6 w-6" /></span>
          <h3 className="mt-4 font-display text-xl font-medium text-forest-950">Add your first delivery address</h3>
          <p className="mx-auto mt-1.5 max-w-sm text-sm text-muted">Drop a pin on your door, fill in the flat and street, and save it for checkout.</p>
          <button type="button" onClick={() => { setMessage(null); setMode('new'); }} className="btn-primary mt-5">
            <Plus className="h-4 w-4" /> Add address
          </button>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {addresses.map((address) => (
            <div key={address.id} className={`card flex flex-col p-5 ${address.isDefault ? 'ring-1 ring-forest-300' : ''}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span className="grid h-10 w-10 place-items-center rounded-xl bg-forest-50 text-forest-700"><Home className="h-[18px] w-[18px]" /></span>
                  <div>
                    <p className="text-sm font-extrabold text-forest-950">{address.label}</p>
                    <p className="text-xs text-muted">{address.fullName} · {address.mobile}</p>
                  </div>
                </div>
                {address.isDefault && <StatusBadge status="ACTIVE" label="Default" />}
              </div>
              <p className="mt-3 flex-1 text-sm leading-relaxed text-forest-900">{formatAddress(address)}</p>
              {address.landmark && <p className="mt-1 text-xs text-muted">Landmark: {address.landmark}</p>}
              <p className="mt-2 inline-flex items-center gap-1.5 text-[11px] font-semibold text-muted">
                <MapPin className="h-3.5 w-3.5 text-gold-600" /> Pin: {address.latitude.toFixed(5)}, {address.longitude.toFixed(5)}
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-4">
                <button type="button" onClick={() => { setMessage(null); setMode(address.id); }} className="btn-secondary btn-sm">
                  <Pencil className="h-3.5 w-3.5" /> Edit
                </button>
                {!address.isDefault && (
                  <button type="button" onClick={() => makeDefault(address)} disabled={busyId === address.id} className="btn-secondary btn-sm">
                    {busyId === address.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Star className="h-3.5 w-3.5" />} Make default
                  </button>
                )}
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${address.latitude},${address.longitude}`}
                  target="_blank"
                  rel="noreferrer"
                  className="btn-ghost btn-sm"
                >
                  <MapPin className="h-3.5 w-3.5" /> View pin
                </a>
                <button type="button" onClick={() => remove(address)} disabled={busyId === address.id} className="btn-danger btn-sm ml-auto">
                  {busyId === address.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />} Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
