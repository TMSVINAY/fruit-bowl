'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { CalendarPlus, Loader2, X } from 'lucide-react';
import { Alert } from '@/components/ui';
import { postJson } from '@/lib/types';

function nextMondayString(): string {
  const now = new Date();
  const date = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
  const dow = date.getUTCDay();
  const offset = dow === 1 ? 0 : (8 - dow) % 7;
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

export function MenuCreateForm() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [weekStart, setWeekStart] = useState(nextMondayString);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const data = await postJson('/api/admin/menus', { title, weekStart, notes: notes.trim() || null });
      const menu = data.menu as { id: string };
      router.push(`/admin/menu/${menu.id}`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create the menu.');
      setLoading(false);
    }
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="btn-primary">
        <CalendarPlus className="h-4 w-4" /> New weekly menu
      </button>
    );
  }

  return (
    <div className="card mb-6 w-full p-5 sm:p-6">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-medium text-forest-950">Create a weekly menu</h2>
          <p className="mt-1 text-xs text-muted">Pick the Monday that starts the menu week. You will add Monday–Saturday items in the builder. Sunday is never part of a menu.</p>
        </div>
        <button type="button" onClick={() => { setOpen(false); setError(null); }} className="btn-ghost btn-sm !px-2" aria-label="Close form">
          <X className="h-4 w-4" />
        </button>
      </div>
      {error && <Alert tone="error" className="mb-4">{error}</Alert>}
      <form onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label className="label" htmlFor="menu-title">Menu title</label>
          <input id="menu-title" className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Winter Harvest Week" required minLength={3} maxLength={100} />
        </div>
        <div>
          <label className="label" htmlFor="menu-week">Week start (Monday)</label>
          <input id="menu-week" type="date" className="input" value={weekStart} onChange={(e) => setWeekStart(e.target.value)} required />
          <p className="mt-1.5 text-[11px] text-muted">The menu is valid from this Monday to the following Sunday.</p>
        </div>
        <div>
          <label className="label" htmlFor="menu-notes">Kitchen note <span className="normal-case tracking-normal text-muted/70">(optional)</span></label>
          <input id="menu-notes" className="input" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Extra Alphonso mangoes this week" maxLength={500} />
        </div>
        <div className="flex flex-wrap gap-2 sm:col-span-2">
          <button type="submit" disabled={loading} className="btn-primary">
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <CalendarPlus className="h-4 w-4" />}
            {loading ? 'Creating draft…' : 'Create draft menu'}
          </button>
          <button type="button" onClick={() => setOpen(false)} className="btn-secondary" disabled={loading}>Cancel</button>
        </div>
      </form>
    </div>
  );
}
