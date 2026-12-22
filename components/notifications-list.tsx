'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Bell, CheckCheck, Loader2, Mail, MessageSquare, Smartphone } from 'lucide-react';
import { Alert } from '@/components/ui';
import { postJson } from '@/lib/types';

export type NotificationView = {
  id: string;
  title: string;
  body: string;
  type: string;
  read: boolean;
  createdAtLabel: string;
};

export function NotificationsList({ initialNotifications }: { initialNotifications: NotificationView[] }) {
  const router = useRouter();
  const [notifications, setNotifications] = useState(initialNotifications);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const unread = notifications.filter((notification) => !notification.read).length;

  async function markRead(id: string) {
    const target = notifications.find((notification) => notification.id === id);
    if (!target || target.read) return;
    setError(null);
    setBusy(id);
    setNotifications((prev) => prev.map((item) => (item.id === id ? { ...item, read: true } : item)));
    try {
      await postJson('/api/customer/notifications/read', { id });
      router.refresh();
    } catch (err) {
      setNotifications((prev) => prev.map((item) => (item.id === id ? { ...item, read: false } : item)));
      setError(err instanceof Error ? err.message : 'Could not mark the notification as read.');
    } finally {
      setBusy(null);
    }
  }

  async function markAll() {
    if (unread === 0) return;
    setError(null);
    setBusy('all');
    const previous = notifications;
    setNotifications((prev) => prev.map((item) => ({ ...item, read: true })));
    try {
      await postJson('/api/customer/notifications/read', { all: true });
      router.refresh();
    } catch (err) {
      setNotifications(previous);
      setError(err instanceof Error ? err.message : 'Could not mark notifications as read.');
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-4">
      {error && <Alert tone="error">{error}</Alert>}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">
          {unread > 0 ? `${unread} unread notification${unread === 1 ? '' : 's'}` : 'You are all caught up.'}
        </p>
        <button type="button" onClick={markAll} disabled={unread === 0 || busy !== null} className="btn-secondary btn-sm">
          {busy === 'all' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCheck className="h-3.5 w-3.5" />} Mark all as read
        </button>
      </div>

      {notifications.length === 0 ? (
        <div className="card px-6 py-12 text-center">
          <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-forest-50 text-forest-600"><Bell className="h-6 w-6" /></span>
          <h3 className="mt-4 font-display text-xl font-medium text-forest-950">No notifications yet</h3>
          <p className="mx-auto mt-1.5 max-w-sm text-sm text-muted">Updates about payments, renewals and deliveries will appear here.</p>
        </div>
      ) : (
        <ul className="space-y-3">
          {notifications.map((notification) => (
            <li key={notification.id}>
              <button
                type="button"
                onClick={() => markRead(notification.id)}
                className={`card flex w-full items-start gap-3.5 p-4 text-left transition sm:p-5 ${notification.read ? 'opacity-80' : 'border-forest-200 bg-white hover:border-forest-300'}`}
              >
                <span className={`mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl ${notification.read ? 'bg-stone-100 text-stone-500' : 'bg-gold-50 text-gold-600'}`}>
                  {busy === notification.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Bell className="h-[18px] w-[18px]" />}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className={`text-sm ${notification.read ? 'font-bold text-forest-900' : 'font-extrabold text-forest-950'}`}>{notification.title}</p>
                    {!notification.read && <span className="rounded-full bg-gold-400 px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-[0.1em] text-forest-950">New</span>}
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-muted">{notification.body}</p>
                  <p className="mt-2 text-[10px] font-semibold text-muted/80">{notification.createdAtLabel}</p>
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}

      <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted">
        <span className="inline-flex items-center gap-1.5"><Bell className="h-3.5 w-3.5" /> In-app</span>
        <span className="inline-flex items-center gap-1.5"><Smartphone className="h-3.5 w-3.5" /> SMS &amp; WhatsApp</span>
        <span className="inline-flex items-center gap-1.5"><Mail className="h-3.5 w-3.5" /> Email</span>
        <span className="inline-flex items-center gap-1.5"><MessageSquare className="h-3.5 w-3.5" /> Important updates may also be sent by SMS, WhatsApp or email.</span>
      </p>
    </div>
  );
}
