'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import {
  Archive,
  CheckCircle2,
  EyeOff,
  Loader2,
  Pencil,
  Plus,
  Save,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { Alert, StatusBadge } from '@/components/ui';
import { PRODUCT_CATEGORIES, PRODUCT_CATEGORY_KEYS, STOCK_UNIT_LABEL, categoryLabel } from '@/lib/constants';
import { fruitEmoji } from '@/lib/format';
import { weekdayName } from '@/lib/scheduling';
import { deleteJson, patchJson, postJson } from '@/lib/types';

export type BuilderItem = {
  id: string;
  dayOfWeek: number;
  fruitId: string;
  fruitName: string;
  quantity: number;
  unit: string;
  description: string | null;
  imageUrl: string | null;
};

export type BuilderMenu = {
  id: string;
  title: string;
  status: string;
  weekStart: string;
  validFrom: string;
  validTo: string;
  notes: string | null;
  itemCount: number;
  orderCount: number;
  items: BuilderItem[];
};

export type BuilderFruit = { id: string; name: string; category: string; unit: string; description: string | null };

const DAYS = [1, 2, 3, 4, 5, 6] as const;
const UNITS = ['G', 'KG', 'ML', 'L', 'PCS'] as const;

function groupedFruits(fruits: BuilderFruit[]) {
  return PRODUCT_CATEGORY_KEYS.map((key) => ({
    key,
    ...PRODUCT_CATEGORIES[key],
    items: fruits.filter((fruit) => (fruit.category ?? 'FRUITS') === key),
  })).filter((group) => group.items.length > 0);
}

function ItemForm({
  menuId,
  dayOfWeek,
  fruits,
  editing,
  onDone,
  onCancel,
}: {
  menuId: string;
  dayOfWeek: number;
  fruits: BuilderFruit[];
  editing?: BuilderItem | null;
  onDone: (message: string) => void;
  onCancel: () => void;
}) {
  const [fruitId, setFruitId] = useState(editing?.fruitId ?? fruits[0]?.id ?? '');
  const [quantity, setQuantity] = useState(editing ? String(editing.quantity) : '100');
  const [unit, setUnit] = useState(editing?.unit ?? fruits[0]?.unit ?? 'G');
  const [description, setDescription] = useState(editing?.description ?? '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    if (!fruitId) {
      setError('Choose an item.');
      return;
    }
    setSaving(true);
    try {
      const body = {
        dayOfWeek,
        fruitId,
        quantity: Number(quantity),
        unit,
        description: description.trim() || null,
      };
      if (editing) {
        await patchJson(`/api/admin/menus/${menuId}/items/${editing.id}`, body);
        onDone(`${weekdayName(dayOfWeek)} updated.`);
      } else {
        await postJson(`/api/admin/menus/${menuId}/items`, body);
        onDone(`Added to ${weekdayName(dayOfWeek)}.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the item.');
      setSaving(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="mt-3 space-y-3 rounded-2xl border border-forest-200 bg-forest-50/50 p-3.5">
      {error && <Alert tone="error">{error}</Alert>}
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label">Item</label>
          <select
            className="input"
            value={fruitId}
            onChange={(event) => {
              setFruitId(event.target.value);
              const fruit = fruits.find((item) => item.id === event.target.value);
              if (fruit) setUnit(fruit.unit);
            }}
          >
            {groupedFruits(fruits).map((group) => (
              <optgroup key={group.key} label={`${group.emoji} ${group.label}`}>
                {group.items.map((fruit) => (
                  <option key={fruit.id} value={fruit.id}>{fruit.name}</option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="label">Quantity</label>
            <input className="input" type="number" min="0.01" step="0.01" value={quantity} onChange={(event) => setQuantity(event.target.value)} required />
          </div>
          <div>
            <label className="label">Unit</label>
            <select className="input" value={unit} onChange={(event) => setUnit(event.target.value)}>
              {UNITS.map((value) => (
                <option key={value} value={value}>{STOCK_UNIT_LABEL[value] ?? value}</option>
              ))}
            </select>
          </div>
        </div>
        <div className="sm:col-span-2">
          <label className="label">Serving note <span className="normal-case tracking-normal text-muted/70">(optional)</span></label>
          <input className="input" value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Chilled cubes, skin on, etc." maxLength={240} />
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={saving || fruits.length === 0} className="btn-primary btn-sm">
          {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : editing ? <Save className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
          {saving ? 'Saving…' : editing ? 'Save item' : 'Add item'}
        </button>
        <button type="button" onClick={onCancel} disabled={saving} className="btn-secondary btn-sm">
          <X className="h-3.5 w-3.5" /> Cancel
        </button>
      </div>
    </form>
  );
}

export function MenuBuilder({ menu, fruits }: { menu: BuilderMenu; fruits: BuilderFruit[] }) {
  const router = useRouter();
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [addingDay, setAddingDay] = useState<number | null>(null);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);

  const [title, setTitle] = useState(menu.title);
  const [validFrom, setValidFrom] = useState(menu.validFrom);
  const [validTo, setValidTo] = useState(menu.validTo);
  const [notes, setNotes] = useState(menu.notes ?? '');

  const editable = menu.status !== 'ARCHIVED';

  async function saveDetails(event: FormEvent) {
    event.preventDefault();
    setBusy('details');
    setMessage(null);
    try {
      await patchJson(`/api/admin/menus/${menu.id}`, { title, validFrom, validTo, notes: notes.trim() || null });
      setMessage({ tone: 'success', text: 'Menu details saved.' });
      router.refresh();
    } catch (err) {
      setMessage({ tone: 'error', text: err instanceof Error ? err.message : 'Could not save details.' });
    } finally {
      setBusy(null);
    }
  }

  async function publish() {
    setBusy('publish');
    setMessage(null);
    try {
      const data = await postJson(`/api/admin/menus/${menu.id}/publish`, {});
      setMessage({ tone: 'success', text: typeof data.message === 'string' ? data.message : 'Menu published.' });
      router.refresh();
    } catch (err) {
      setMessage({ tone: 'error', text: err instanceof Error ? err.message : 'Could not publish the menu.' });
    } finally {
      setBusy(null);
    }
  }

  async function unpublish() {
    if (!window.confirm('Unpublish this menu? It moves back to drafts and customers will not see a published menu until you publish again. Existing orders keep their snapshot.')) return;
    setBusy('unpublish');
    setMessage(null);
    try {
      const data = await postJson(`/api/admin/menus/${menu.id}/unpublish`, {});
      setMessage({ tone: 'success', text: typeof data.message === 'string' ? data.message : 'Menu unpublished.' });
      router.refresh();
    } catch (err) {
      setMessage({ tone: 'error', text: err instanceof Error ? err.message : 'Could not unpublish the menu.' });
    } finally {
      setBusy(null);
    }
  }

  async function removeMenu() {
    if (!window.confirm('Delete this draft menu permanently?')) return;
    setBusy('delete');
    setMessage(null);
    try {
      await deleteJson(`/api/admin/menus/${menu.id}`);
      router.push('/admin/menu');
      router.refresh();
    } catch (err) {
      setMessage({ tone: 'error', text: err instanceof Error ? err.message : 'Could not delete the menu.' });
      setBusy(null);
    }
  }

  async function removeItem(item: BuilderItem) {
    if (!window.confirm(`Remove ${item.fruitName} from ${weekdayName(item.dayOfWeek)}?`)) return;
    setBusy(`delete-${item.id}`);
    setMessage(null);
    try {
      await deleteJson(`/api/admin/menus/${menu.id}/items/${item.id}`);
      setMessage({ tone: 'success', text: `${item.fruitName} removed.` });
      router.refresh();
    } catch (err) {
      setMessage({ tone: 'error', text: err instanceof Error ? err.message : 'Could not remove the item.' });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Status and actions */}
      <section className="card overflow-hidden">
        <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <StatusBadge status={menu.status} />
              <span className="text-xs font-semibold text-muted">{menu.itemCount} items · week of {menu.weekStart} · {menu.orderCount} orders snapshot</span>
            </div>
            <h2 className="mt-2 font-display text-2xl font-medium text-forest-950">{menu.title}</h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {menu.status === 'DRAFT' && (
              <button type="button" onClick={publish} disabled={busy !== null} className="btn-primary">
                {busy === 'publish' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Publish menu
              </button>
            )}
            {menu.status === 'PUBLISHED' && (
              <button type="button" onClick={unpublish} disabled={busy !== null} className="btn-secondary">
                {busy === 'unpublish' ? <Loader2 className="h-4 w-4 animate-spin" /> : <EyeOff className="h-4 w-4" />} Unpublish
              </button>
            )}
            {menu.status === 'DRAFT' && (
              <button type="button" onClick={removeMenu} disabled={busy !== null} className="btn-danger">
                {busy === 'delete' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />} Delete
              </button>
            )}
            {menu.status === 'ARCHIVED' && (
              <span className="inline-flex items-center gap-1.5 rounded-xl bg-stone-100 px-3 py-2 text-xs font-bold text-stone-600"><Archive className="h-3.5 w-3.5" /> Archived history — read only</span>
            )}
          </div>
        </div>
        {message && <div className="px-5 pb-5 sm:px-6"><Alert tone={message.tone}>{message.text}</Alert></div>}
        {menu.status === 'DRAFT' && (
          <div className="border-t border-line bg-forest-50/40 px-5 py-3 text-[11px] leading-relaxed text-forest-800 sm:px-6">
            Publishing archives any previously published menu. If this menu covers today (and today is not Sunday), today&apos;s orders are generated immediately with a frozen snapshot of today&apos;s items.
          </div>
        )}
      </section>

      {/* Details */}
      {editable && (
        <section className="card p-5 sm:p-6">
          <h3 className="font-display text-xl font-medium text-forest-950">Menu details</h3>
          <form onSubmit={saveDetails} className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="sm:col-span-2">
              <label className="label" htmlFor="builder-title">Title</label>
              <input id="builder-title" className="input" value={title} onChange={(e) => setTitle(e.target.value)} required minLength={3} maxLength={100} />
            </div>
            <div>
              <label className="label" htmlFor="builder-from">Valid from</label>
              <input id="builder-from" type="date" className="input" value={validFrom} onChange={(e) => setValidFrom(e.target.value)} required />
            </div>
            <div>
              <label className="label" htmlFor="builder-to">Valid to</label>
              <input id="builder-to" type="date" className="input" value={validTo} onChange={(e) => setValidTo(e.target.value)} required />
            </div>
            <div className="sm:col-span-2 lg:col-span-3">
              <label className="label" htmlFor="builder-notes">Kitchen note</label>
              <input id="builder-notes" className="input" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} placeholder="Shown to customers on the menu page" />
            </div>
            <div className="flex items-end">
              <button type="submit" disabled={busy !== null} className="btn-primary w-full">
                {busy === 'details' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save details
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Days */}
      <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
        {DAYS.map((day) => {
          const items = menu.items.filter((item) => item.dayOfWeek === day);
          return (
            <section key={day} className="card flex flex-col p-5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-gold-600">{weekdayName(day)}</p>
                  <h3 className="mt-0.5 font-display text-xl font-medium text-forest-950">{items.length === 0 ? 'No items yet' : `${items.length} ${items.length === 1 ? 'item' : 'items'}`}</h3>
                </div>
                {editable && addingDay !== day && (
                  <button type="button" onClick={() => { setAddingDay(day); setEditingItemId(null); setMessage(null); }} className="btn-secondary btn-sm" disabled={fruits.length === 0}>
                    <Plus className="h-3.5 w-3.5" /> Add
                  </button>
                )}
              </div>

              {items.length === 0 && addingDay !== day && (
                <p className="mt-3 rounded-xl border border-dashed border-line px-3.5 py-4 text-xs leading-relaxed text-muted">
                  {editable ? 'No items for this day. Add at least one item so this day can be delivered.' : 'No items were set for this day.'}
                </p>
              )}

              <ul className="mt-3 space-y-2.5">
                {items.map((item) => (
                  <li key={item.id} className="rounded-xl border border-line p-3">
                    {editingItemId === item.id ? (
                      <ItemForm
                        menuId={menu.id}
                        dayOfWeek={item.dayOfWeek}
                        fruits={fruits}
                        editing={item}
                        onDone={(text) => { setEditingItemId(null); setMessage({ tone: 'success', text }); router.refresh(); }}
                        onCancel={() => setEditingItemId(null)}
                      />
                    ) : (
                      <div className="flex items-start gap-3">
                        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-forest-50 text-base">{fruitEmoji(item.fruitName)}</span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-baseline justify-between gap-2">
                            <p className="truncate text-sm font-extrabold text-forest-950">{item.fruitName}</p>
                            <p className="shrink-0 text-[11px] font-extrabold text-forest-700">{item.quantity} {STOCK_UNIT_LABEL[item.unit] ?? item.unit}</p>
                          </div>
                          <span className="mt-1 inline-block rounded-full bg-forest-50 px-2 py-0.5 text-[9.5px] font-extrabold uppercase tracking-[0.06em] text-forest-700">{categoryLabel(fruits.find((fruit) => fruit.id === item.fruitId)?.category)}</span>
                          {item.description && <p className="mt-0.5 text-[11px] leading-relaxed text-muted">{item.description}</p>}
                          {editable && (
                            <div className="mt-2 flex gap-1.5">
                              <button
                                type="button"
                                onClick={() => { setEditingItemId(item.id); setAddingDay(null); setMessage(null); }}
                                className="btn-secondary !px-2.5 !py-1 !text-[11px]"
                              >
                                <Pencil className="h-3 w-3" /> Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => removeItem(item)}
                                disabled={busy !== null}
                                className="btn-danger !px-2.5 !py-1 !text-[11px]"
                              >
                                {busy === `delete-${item.id}` ? <Loader2 className="h-3 w-3 animate-spin" /> : <Trash2 className="h-3 w-3" />} Remove
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </li>
                ))}
              </ul>

              {editable && addingDay === day && (
                <ItemForm
                  menuId={menu.id}
                  dayOfWeek={day}
                  fruits={fruits}
                  onDone={(text) => { setAddingDay(null); setMessage({ tone: 'success', text }); router.refresh(); }}
                  onCancel={() => setAddingDay(null)}
                />
              )}
            </section>
          );
        })}

        <section className="flex flex-col justify-center rounded-3xl border border-dashed border-gold-300 bg-gold-50/60 p-5">
          <p className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-gold-700">Sunday</p>
          <h3 className="mt-1 font-display text-2xl font-medium text-forest-950">No menu. No delivery.</h3>
          <p className="mt-2 text-xs leading-relaxed text-muted">
            Sunday is excluded from menus, order generation and subscription counts. Weekly plans always include 6 bowls and monthly plans 30 bowls across Monday–Saturday.
          </p>
          {fruits.length === 0 && (
            <p className="mt-3 inline-flex items-start gap-1.5 text-[11px] font-semibold text-gold-700">
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" /> No active items found. Add fruits, sprouts, dates or dry fruits in Inventory before building the menu.
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
