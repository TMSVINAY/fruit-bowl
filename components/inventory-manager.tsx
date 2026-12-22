'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowUpFromLine,
  Check,
  Factory,
  Loader2,
  Package,
  Plus,
  Save,
  Settings2,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import { Alert, StatusBadge } from '@/components/ui';
import { PRODUCT_CATEGORIES, PRODUCT_CATEGORY_KEYS, STOCK_TRANSACTION_LABEL, STOCK_UNIT_LABEL, categoryLabel } from '@/lib/constants';
import { cn, formatINR, fruitEmoji } from '@/lib/format';
import { patchJson, postJson } from '@/lib/types';

export type InventoryFruit = {
  id: string;
  name: string;
  category: string;
  unit: string;
  description: string | null;
  isActive: boolean;
  currentStock: number;
  lowStockThreshold: number;
};

export type SupplierView = {
  id: string;
  name: string;
  contactName: string | null;
  phone: string;
  email: string | null;
  isActive: boolean;
};

export type StockTxView = {
  id: string;
  fruitName: string;
  type: string;
  quantity: number;
  unit: string;
  unitCost: number | null;
  totalCost: number | null;
  supplierName: string | null;
  note: string | null;
  reference: string | null;
  createdByName: string;
  createdAtLabel: string;
};

const UNITS = ['G', 'KG', 'ML', 'L', 'PCS'] as const;

function unitLabel(unit: string): string {
  return STOCK_UNIT_LABEL[unit] ?? unit;
}

export function InventoryManager({
  fruits: initialFruits,
  suppliers: initialSuppliers,
  transactions,
}: {
  fruits: InventoryFruit[];
  suppliers: SupplierView[];
  transactions: StockTxView[];
}) {
  const router = useRouter();
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  // Add item
  const [fruitOpen, setFruitOpen] = useState(false);
  const [fruitForm, setFruitForm] = useState({ name: '', category: 'FRUITS', unit: 'KG', currentStock: '0', lowStockThreshold: '0', description: '' });
  const [fruitError, setFruitError] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');

  // Stock transaction
  const [txForm, setTxForm] = useState({
    fruitId: initialFruits[0]?.id ?? '',
    type: 'PURCHASE',
    quantity: '',
    unitCost: '',
    supplierId: '',
    note: '',
    reference: '',
  });
  const [txError, setTxError] = useState<string | null>(null);
  const selectedFruit = initialFruits.find((fruit) => fruit.id === txForm.fruitId) ?? null;

  // Supplier
  const [supplierOpen, setSupplierOpen] = useState(false);
  const [supplierForm, setSupplierForm] = useState({ name: '', contactName: '', phone: '', email: '', address: '' });
  const [supplierError, setSupplierError] = useState<string | null>(null);

  const lowStock = initialFruits.filter((fruit) => fruit.isActive && fruit.currentStock <= fruit.lowStockThreshold);
  const visibleFruits = categoryFilter === 'ALL' ? initialFruits : initialFruits.filter((fruit) => fruit.category === categoryFilter);

  async function addFruit(event: FormEvent) {
    event.preventDefault();
    setFruitError(null);
    setMessage(null);
    setBusy('fruit');
    try {
      await postJson('/api/admin/inventory/fruits', {
        name: fruitForm.name,
        category: fruitForm.category,
        unit: fruitForm.unit,
        currentStock: Number(fruitForm.currentStock || 0),
        lowStockThreshold: Number(fruitForm.lowStockThreshold || 0),
        description: fruitForm.description.trim() || null,
      });
      setMessage({ tone: 'success', text: `${fruitForm.name} added to the item master with opening stock.` });
      setFruitForm({ name: '', category: 'FRUITS', unit: 'KG', currentStock: '0', lowStockThreshold: '0', description: '' });
      setFruitOpen(false);
      router.refresh();
    } catch (err) {
      setFruitError(err instanceof Error ? err.message : 'Could not add the item.');
    } finally {
      setBusy(null);
    }
  }

  async function updateThreshold(fruit: InventoryFruit) {
    const raw = window.prompt(`Low-stock threshold for ${fruit.name} (in ${unitLabel(fruit.unit)}):`, String(fruit.lowStockThreshold));
    if (raw === null) return;
    const threshold = Number(raw);
    if (!Number.isFinite(threshold) || threshold < 0) {
      setMessage({ tone: 'error', text: 'Threshold must be a number of zero or more.' });
      return;
    }
    setBusy(`threshold-${fruit.id}`);
    setMessage(null);
    try {
      await patchJson(`/api/admin/inventory/fruits/${fruit.id}`, { lowStockThreshold: threshold });
      setMessage({ tone: 'success', text: `${fruit.name} low-stock threshold set to ${threshold} ${unitLabel(fruit.unit)}.` });
      router.refresh();
    } catch (err) {
      setMessage({ tone: 'error', text: err instanceof Error ? err.message : 'Could not update the threshold.' });
    } finally {
      setBusy(null);
    }
  }

  async function recordTransaction(event: FormEvent) {
    event.preventDefault();
    setTxError(null);
    setMessage(null);
    if (!txForm.fruitId) {
      setTxError('Choose an item first.');
      return;
    }
    setBusy('tx');
    try {
      const isPurchase = txForm.type === 'PURCHASE';
      const data = await postJson('/api/admin/inventory/transactions', {
        fruitId: txForm.fruitId,
        type: txForm.type,
        quantity: Number(txForm.quantity),
        unitCost: isPurchase && txForm.unitCost !== '' ? Number(txForm.unitCost) : null,
        supplierId: isPurchase && txForm.supplierId ? txForm.supplierId : null,
        note: txForm.note.trim() || null,
        reference: txForm.reference.trim() || null,
      });
      setMessage({ tone: 'success', text: typeof data.message === 'string' ? data.message : 'Stock movement recorded.' });
      setTxForm((prev) => ({ ...prev, quantity: '', unitCost: '', note: '', reference: '' }));
      router.refresh();
    } catch (err) {
      setTxError(err instanceof Error ? err.message : 'Could not record the stock movement.');
    } finally {
      setBusy(null);
    }
  }

  async function addSupplier(event: FormEvent) {
    event.preventDefault();
    setSupplierError(null);
    setMessage(null);
    setBusy('supplier');
    try {
      await postJson('/api/admin/inventory/suppliers', {
        name: supplierForm.name,
        contactName: supplierForm.contactName.trim() || null,
        phone: supplierForm.phone,
        email: supplierForm.email.trim() || undefined,
        address: supplierForm.address.trim() || null,
      });
      setMessage({ tone: 'success', text: `Supplier ${supplierForm.name} added.` });
      setSupplierForm({ name: '', contactName: '', phone: '', email: '', address: '' });
      setSupplierOpen(false);
      router.refresh();
    } catch (err) {
      setSupplierError(err instanceof Error ? err.message : 'Could not add the supplier.');
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-6">
      {message && <Alert tone={message.tone}>{message.text}</Alert>}

      {/* Stock table */}
      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
          <div>
            <h2 className="inline-flex items-center gap-2 font-display text-xl font-medium text-forest-950"><Package className="h-[18px] w-[18px] text-gold-600" /> Item stock</h2>
            <p className="mt-0.5 text-xs text-muted">{initialFruits.length} items · {lowStock.length} at or below threshold · stock is deducted automatically when an order is delivered.</p>
          </div>
          {!fruitOpen && (
            <button type="button" onClick={() => { setFruitOpen(true); setFruitError(null); setMessage(null); }} className="btn-primary btn-sm">
              <Plus className="h-4 w-4" /> Add item
            </button>
          )}
        </div>

        {fruitOpen && (
          <div className="border-b border-line bg-forest-50/40 px-5 py-5 sm:px-6">
            <div className="mb-3 flex items-center justify-between">
              <p className="text-sm font-extrabold text-forest-950">Add an item to the master &amp; inventory</p>
              <button type="button" onClick={() => setFruitOpen(false)} className="btn-ghost btn-sm !px-2" aria-label="Close add item form"><X className="h-4 w-4" /></button>
            </div>
            {fruitError && <Alert tone="error" className="mb-3">{fruitError}</Alert>}
            <form onSubmit={addFruit} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label className="label" htmlFor="fruit-name">Item name</label>
                <input id="fruit-name" className="input" value={fruitForm.name} onChange={(e) => setFruitForm((p) => ({ ...p, name: e.target.value }))} required minLength={2} placeholder="Moong sprouts" />
              </div>
              <div>
                <label className="label" htmlFor="fruit-category">Category</label>
                <select id="fruit-category" className="input" value={fruitForm.category} onChange={(e) => setFruitForm((p) => ({ ...p, category: e.target.value }))}>
                  {PRODUCT_CATEGORY_KEYS.map((key) => <option key={key} value={key}>{PRODUCT_CATEGORIES[key].emoji} {PRODUCT_CATEGORIES[key].label}</option>)}
                </select>
              </div>
              <div>
                <label className="label" htmlFor="fruit-unit">Stock unit</label>
                <select id="fruit-unit" className="input" value={fruitForm.unit} onChange={(e) => setFruitForm((p) => ({ ...p, unit: e.target.value }))}>
                  {UNITS.map((unit) => <option key={unit} value={unit}>{unitLabel(unit)}</option>)}
                </select>
              </div>
              <div>
                <label className="label" htmlFor="fruit-stock">Opening stock</label>
                <input id="fruit-stock" className="input" type="number" min="0" step="0.01" value={fruitForm.currentStock} onChange={(e) => setFruitForm((p) => ({ ...p, currentStock: e.target.value }))} />
              </div>
              <div>
                <label className="label" htmlFor="fruit-threshold">Low-stock threshold</label>
                <input id="fruit-threshold" className="input" type="number" min="0" step="0.01" value={fruitForm.lowStockThreshold} onChange={(e) => setFruitForm((p) => ({ ...p, lowStockThreshold: e.target.value }))} />
              </div>
              <div>
                <label className="label" htmlFor="fruit-desc">Description</label>
                <input id="fruit-desc" className="input" value={fruitForm.description} onChange={(e) => setFruitForm((p) => ({ ...p, description: e.target.value }))} placeholder="Optional" maxLength={240} />
              </div>
              <div className="flex flex-wrap gap-2 sm:col-span-2 lg:col-span-3">
                <button type="submit" disabled={busy !== null} className="btn-primary btn-sm">
                  {busy === 'fruit' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />} Save item
                </button>
                <button type="button" onClick={() => setFruitOpen(false)} className="btn-secondary btn-sm" disabled={busy !== null}>Cancel</button>
              </div>
            </form>
          </div>
        )}

        {initialFruits.length === 0 ? (
          <p className="px-6 py-10 text-center text-sm text-muted">No items yet. Add an item to start tracking stock and building menus.</p>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2 border-b border-line px-5 py-3 sm:px-6">
              <button
                type="button"
                onClick={() => setCategoryFilter('ALL')}
                className={cn('rounded-full px-3 py-1.5 text-[11px] font-extrabold transition', categoryFilter === 'ALL' ? 'bg-forest-900 text-white' : 'bg-forest-50 text-forest-800 hover:bg-forest-100')}
              >
                All items ({initialFruits.length})
              </button>
              {PRODUCT_CATEGORY_KEYS.map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setCategoryFilter(key)}
                  className={cn('rounded-full px-3 py-1.5 text-[11px] font-extrabold transition', categoryFilter === key ? 'bg-forest-900 text-white' : 'bg-forest-50 text-forest-800 hover:bg-forest-100')}
                >
                  {PRODUCT_CATEGORIES[key].emoji} {PRODUCT_CATEGORIES[key].label} ({initialFruits.filter((fruit) => fruit.category === key).length})
                </button>
              ))}
            </div>
            <div className="overflow-x-auto">
            <table className="w-full min-w-[940px]">
              <thead className="bg-forest-50/50">
                <tr className="border-b border-line">
                  <th className="th">Item</th>
                  <th className="th">Category</th>
                  <th className="th">Current stock</th>
                  <th className="th">Low-stock threshold</th>
                  <th className="th">Status</th>
                  <th className="th text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {visibleFruits.length === 0 && (
                  <tr><td colSpan={6} className="px-6 py-8 text-center text-sm text-muted">No items in this category yet.</td></tr>
                )}
                {visibleFruits.map((fruit) => {
                  const low = fruit.currentStock <= fruit.lowStockThreshold;
                  const out = fruit.currentStock <= 0;
                  return (
                    <tr key={fruit.id} className={`border-b border-line last:border-b-0 ${low ? 'bg-rose-50/30' : ''}`}>
                      <td className="td !py-3.5">
                        <p className="text-sm font-extrabold text-forest-950">{fruitEmoji(fruit.name)} {fruit.name}</p>
                        {fruit.description && <p className="mt-0.5 max-w-[260px] truncate text-[11px] text-muted">{fruit.description}</p>}
                      </td>
                      <td className="td !py-3.5">
                        <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-forest-50 px-2.5 py-1 text-[10.5px] font-bold text-forest-800">
                          {categoryLabel(fruit.category)}
                        </span>
                      </td>
                      <td className="td !py-3.5">
                        <span className={`text-sm font-extrabold ${out ? 'text-red-600' : low ? 'text-amber-700' : 'text-forest-950'}`}>
                          {fruit.currentStock} {unitLabel(fruit.unit)}
                        </span>
                      </td>
                      <td className="td !py-3.5 text-xs text-muted">{fruit.lowStockThreshold} {unitLabel(fruit.unit)}</td>
                      <td className="td !py-3.5">
                        {!fruit.isActive ? (
                          <StatusBadge status="INACTIVE" label="Inactive" />
                        ) : out ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2.5 py-1 text-[11px] font-bold text-red-700 ring-1 ring-inset ring-red-200"><AlertTriangle className="h-3 w-3" /> Out of stock</span>
                        ) : low ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-700 ring-1 ring-inset ring-amber-200"><AlertTriangle className="h-3 w-3" /> Low stock</span>
                        ) : (
                          <StatusBadge status="ACTIVE" label="Healthy" />
                        )}
                      </td>
                      <td className="td !py-3.5 text-right">
                        <button type="button" onClick={() => updateThreshold(fruit)} disabled={busy !== null} className="btn-secondary btn-sm">
                          {busy === `threshold-${fruit.id}` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Settings2 className="h-3.5 w-3.5" />} Set threshold
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            </div>
          </>
        )}
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Stock movement */}
        <section className="card min-w-0 p-5 sm:p-6">
          <h2 className="inline-flex items-center gap-2 font-display text-xl font-medium text-forest-950"><ArrowUpFromLine className="h-[18px] w-[18px] text-gold-600" /> Record stock movement</h2>
          <p className="mt-1 text-xs leading-relaxed text-muted">Purchases and positive adjustments add stock. Usage, wastage and negative adjustments subtract stock. Usage is also recorded automatically when a delivery is completed.</p>
          {txError && <Alert tone="error" className="mt-4">{txError}</Alert>}
          <form onSubmit={recordTransaction} className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="tx-fruit">Item</label>
              <select id="tx-fruit" className="input" value={txForm.fruitId} onChange={(e) => setTxForm((p) => ({ ...p, fruitId: e.target.value }))} required>
                <option value="">Choose item…</option>
                {initialFruits.filter((fruit) => fruit.isActive).map((fruit) => (
                  <option key={fruit.id} value={fruit.id}>{fruit.name} · {categoryLabel(fruit.category)} ({fruit.currentStock} {unitLabel(fruit.unit)})</option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="tx-type">Movement type</label>
              <select id="tx-type" className="input" value={txForm.type} onChange={(e) => setTxForm((p) => ({ ...p, type: e.target.value }))}>
                <option value="PURCHASE">Supplier purchase (add)</option>
                <option value="USAGE">Kitchen usage (subtract)</option>
                <option value="WASTAGE">Wastage / spoilage (subtract)</option>
                <option value="ADJUSTMENT">Stock adjustment (add)</option>
              </select>
            </div>
            <div>
              <label className="label" htmlFor="tx-qty">Quantity {selectedFruit ? `(${unitLabel(selectedFruit.unit)})` : ''}</label>
              <input id="tx-qty" className="input" type="number" min="0.01" step="0.01" value={txForm.quantity} onChange={(e) => setTxForm((p) => ({ ...p, quantity: e.target.value }))} required placeholder="e.g. 25" />
            </div>
            <div>
              <label className="label" htmlFor="tx-ref">Reference <span className="normal-case tracking-normal text-muted/70">(optional)</span></label>
              <input id="tx-ref" className="input" value={txForm.reference} onChange={(e) => setTxForm((p) => ({ ...p, reference: e.target.value }))} placeholder="Invoice / bill no." maxLength={80} />
            </div>
            {txForm.type === 'PURCHASE' && (
              <>
                <div>
                  <label className="label" htmlFor="tx-supplier">Supplier</label>
                  <select id="tx-supplier" className="input" value={txForm.supplierId} onChange={(e) => setTxForm((p) => ({ ...p, supplierId: e.target.value }))}>
                    <option value="">No supplier selected</option>
                    {initialSuppliers.filter((supplier) => supplier.isActive).map((supplier) => (
                      <option key={supplier.id} value={supplier.id}>{supplier.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label" htmlFor="tx-cost">Unit cost (₹) <span className="normal-case tracking-normal text-muted/70">(optional)</span></label>
                  <input id="tx-cost" className="input" type="number" min="0" step="0.01" value={txForm.unitCost} onChange={(e) => setTxForm((p) => ({ ...p, unitCost: e.target.value }))} placeholder="per unit" />
                </div>
              </>
            )}
            <div className="sm:col-span-2">
              <label className="label" htmlFor="tx-note">Note <span className="normal-case tracking-normal text-muted/70">(optional)</span></label>
              <input id="tx-note" className="input" value={txForm.note} onChange={(e) => setTxForm((p) => ({ ...p, note: e.target.value }))} placeholder="Morning market purchase, damaged crate, etc." maxLength={240} />
            </div>
            <div className="sm:col-span-2">
              <button type="submit" disabled={busy !== null} className="btn-primary">
                {busy === 'tx' ? <Loader2 className="h-4 w-4 animate-spin" /> : txForm.type === 'PURCHASE' || txForm.type === 'ADJUSTMENT' ? <ArrowDownToLine className="h-4 w-4" /> : <ArrowUpFromLine className="h-4 w-4" />}
                {busy === 'tx' ? 'Recording…' : `Record ${STOCK_TRANSACTION_LABEL[txForm.type]?.toLowerCase() ?? 'movement'}`}
              </button>
            </div>
          </form>
        </section>

        {/* Suppliers */}
        <section className="card min-w-0 p-5 sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="inline-flex items-center gap-2 font-display text-xl font-medium text-forest-950"><Factory className="h-[18px] w-[18px] text-gold-600" /> Suppliers</h2>
              <p className="mt-1 text-xs text-muted">Vendors linked to purchase entries.</p>
            </div>
            {!supplierOpen && (
              <button type="button" onClick={() => { setSupplierOpen(true); setSupplierError(null); setMessage(null); }} className="btn-secondary btn-sm">
                <Plus className="h-3.5 w-3.5" /> Add supplier
              </button>
            )}
          </div>

          {supplierOpen && (
            <div className="mt-4 rounded-2xl border border-forest-200 bg-forest-50/50 p-4">
              <div className="mb-3 flex items-center justify-between">
                <p className="text-sm font-extrabold text-forest-950">New supplier</p>
                <button type="button" onClick={() => setSupplierOpen(false)} className="btn-ghost btn-sm !px-2" aria-label="Close supplier form"><X className="h-4 w-4" /></button>
              </div>
              {supplierError && <Alert tone="error" className="mb-3">{supplierError}</Alert>}
              <form onSubmit={addSupplier} className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="label" htmlFor="sup-name">Supplier name</label>
                  <input id="sup-name" className="input" value={supplierForm.name} onChange={(e) => setSupplierForm((p) => ({ ...p, name: e.target.value }))} required minLength={2} placeholder="FreshFarms Wholesale" />
                </div>
                <div>
                  <label className="label" htmlFor="sup-contact">Contact person</label>
                  <input id="sup-contact" className="input" value={supplierForm.contactName} onChange={(e) => setSupplierForm((p) => ({ ...p, contactName: e.target.value }))} placeholder="Optional" />
                </div>
                <div>
                  <label className="label" htmlFor="sup-phone">Phone</label>
                  <input id="sup-phone" className="input" value={supplierForm.phone} onChange={(e) => setSupplierForm((p) => ({ ...p, phone: e.target.value }))} required inputMode="tel" placeholder="10-digit mobile" />
                </div>
                <div>
                  <label className="label" htmlFor="sup-email">Email</label>
                  <input id="sup-email" className="input" type="email" value={supplierForm.email} onChange={(e) => setSupplierForm((p) => ({ ...p, email: e.target.value }))} placeholder="Optional" />
                </div>
                <div className="sm:col-span-2">
                  <label className="label" htmlFor="sup-address">Address</label>
                  <input id="sup-address" className="input" value={supplierForm.address} onChange={(e) => setSupplierForm((p) => ({ ...p, address: e.target.value }))} placeholder="Market yard, etc." />
                </div>
                <div className="flex flex-wrap gap-2 sm:col-span-2">
                  <button type="submit" disabled={busy !== null} className="btn-primary btn-sm">
                    {busy === 'supplier' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />} Save supplier
                  </button>
                  <button type="button" onClick={() => setSupplierOpen(false)} className="btn-secondary btn-sm" disabled={busy !== null}>Cancel</button>
                </div>
              </form>
            </div>
          )}

          {initialSuppliers.length === 0 ? (
            <p className="mt-4 rounded-2xl border border-dashed border-line px-4 py-6 text-center text-sm text-muted">No suppliers yet. Add a supplier to link purchases to a vendor.</p>
          ) : (
            <ul className="mt-4 space-y-2.5">
              {initialSuppliers.map((supplier) => (
                <li key={supplier.id} className="flex min-w-0 items-start justify-between gap-3 rounded-2xl border border-line p-3.5">
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-forest-50 text-forest-700"><Truck className="h-4 w-4" /></span>
                    <div className="min-w-0">
                      <p className="break-words text-sm font-extrabold text-forest-950">{supplier.name}</p>
                      <p className="mt-0.5 break-words text-[11px] text-muted">{supplier.contactName ? `${supplier.contactName} · ` : ''}{supplier.phone}{supplier.email ? ` · ${supplier.email}` : ''}</p>
                    </div>
                  </div>
                  <StatusBadge status={supplier.isActive ? 'ACTIVE' : 'INACTIVE'} className="shrink-0 !px-2 !py-0.5 !text-[10px]" />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Recent transactions */}
      <section className="card overflow-hidden">
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
          <div>
            <h2 className="inline-flex items-center gap-2 font-display text-xl font-medium text-forest-950"><Trash2 className="h-[18px] w-[18px] text-gold-600" /> Recent stock movements</h2>
            <p className="mt-0.5 text-xs text-muted">Latest {transactions.length} purchase, usage, wastage and adjustment entries.</p>
          </div>
        </div>
        {transactions.length === 0 ? (
          <p className="px-6 py-8 text-center text-sm text-muted">No stock movements recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px]">
              <thead className="bg-forest-50/50">
                <tr className="border-b border-line">
                  <th className="th">Date (IST)</th>
                  <th className="th">Item</th>
                  <th className="th">Type</th>
                  <th className="th">Quantity</th>
                  <th className="th">Cost</th>
                  <th className="th">Supplier / note</th>
                  <th className="th">Recorded by</th>
                </tr>
              </thead>
              <tbody>
                {transactions.map((tx) => {
                  const isIn = tx.type === 'PURCHASE' || tx.type === 'ADJUSTMENT';
                  return (
                    <tr key={tx.id} className="border-b border-line last:border-b-0">
                      <td className="td !py-3 text-[11px] text-muted">{tx.createdAtLabel}</td>
                      <td className="td !py-3 text-xs font-extrabold text-forest-950">{tx.fruitName}</td>
                      <td className="td !py-3">
                        <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-bold ring-1 ring-inset ${isIn ? 'bg-forest-50 text-forest-700 ring-forest-200' : 'bg-amber-50 text-amber-700 ring-amber-200'}`}>
                          {isIn ? <ArrowDownToLine className="h-3 w-3" /> : <ArrowUpFromLine className="h-3 w-3" />}
                          {STOCK_TRANSACTION_LABEL[tx.type] ?? tx.type}
                        </span>
                      </td>
                      <td className="td !py-3 text-xs font-extrabold">{isIn ? '+' : '−'}{tx.quantity} {unitLabel(tx.unit)}</td>
                      <td className="td !py-3 text-xs text-muted">
                        {tx.totalCost !== null ? formatINR(tx.totalCost) : '—'}
                        {tx.unitCost !== null && <span className="block text-[10px]">@ {formatINR(tx.unitCost)} / {unitLabel(tx.unit)}</span>}
                      </td>
                      <td className="td !py-3 text-[11px] text-muted">
                        {tx.supplierName && <span className="block font-bold text-forest-900">{tx.supplierName}</span>}
                        {tx.note ?? ''}
                        {tx.reference && <span className="block text-[10px]">Ref: {tx.reference}</span>}
                        {!tx.supplierName && !tx.note && !tx.reference && '—'}
                      </td>
                      <td className="td !py-3 text-[11px] text-muted">{tx.createdByName}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <p className="inline-flex items-start gap-1.5 text-[11px] leading-relaxed text-muted">
        <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-forest-600" />
        Deliveries deduct stock from the order&apos;s frozen menu snapshot, so later menu changes never alter historical usage. Negative stock is allowed and flagged as “Out of stock” until a purchase is recorded.
      </p>
    </div>
  );
}
