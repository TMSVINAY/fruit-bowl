'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Activity, CheckCircle2 } from 'lucide-react';
import { cn } from '@/lib/format';

type Role = 'ADMIN' | 'CUSTOMER' | 'DELIVERY_BOY';

type EventPayload = {
  id: string;
  type: string;
  at: string;
  data: Record<string, unknown>;
};

type Toast = { id: string; text: string; tone: 'success' | 'info' };
type ConnectionState = 'connecting' | 'live' | 'offline';

const STATUS_WORDS: Record<string, string> = {
  ASSIGNED: 'assigned',
  ACCEPTED: 'accepted',
  PICKED_UP: 'picked up',
  OUT_FOR_DELIVERY: 'out for delivery',
  DELIVERED: 'delivered',
  FAILED: 'failed',
};

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/** Decides whether an event deserves a small toast for the current role. */
function toastFor(role: Role, event: EventPayload): Omit<Toast, 'id'> | null {
  const data = event.data ?? {};
  switch (event.type) {
    case 'order.status_changed': {
      const status = text(data.status);
      const orderNumber = text(data.orderNumber);
      const customerName = text(data.customerName);
      if (role === 'ADMIN') {
        if (status === 'DELIVERED') return { text: `Order ${orderNumber} delivered · ${customerName}`, tone: 'success' };
        if (status === 'OUT_FOR_DELIVERY') return { text: `Order ${orderNumber} is out for delivery`, tone: 'info' };
        if (status === 'ACCEPTED' || status === 'PICKED_UP') return { text: `Order ${orderNumber} ${STATUS_WORDS[status] ?? status.toLowerCase()}`, tone: 'info' };
        return null;
      }
      if (role === 'CUSTOMER') {
        if (status === 'DELIVERED') return { text: 'Your bowl is delivered. Enjoy!', tone: 'success' };
        if (status === 'OUT_FOR_DELIVERY') return { text: 'Your bowl is out for delivery.', tone: 'info' };
        if (status === 'FAILED') return { text: 'Delivery could not be completed. Check notifications.', tone: 'info' };
        return null;
      }
      if (role === 'DELIVERY_BOY') {
        if (status === 'DELIVERED') return { text: `Delivered to ${customerName}`, tone: 'success' };
        return null;
      }
      return null;
    }
    case 'order.assigned': {
      const customerName = text(data.customerName);
      const area = text(data.area);
      if (role === 'DELIVERY_BOY') return { text: `New delivery assigned: ${customerName}${area ? ` · ${area}` : ''}`, tone: 'info' };
      if (role === 'ADMIN') return { text: `Order ${text(data.orderNumber)} assigned to ${text(data.deliveryBoyName)}`, tone: 'info' };
      if (role === 'CUSTOMER') return { text: 'A delivery partner was assigned to your order.', tone: 'info' };
      return null;
    }
    case 'orders.generated':
      if (role === 'ADMIN' && text(data.summary)) return { text: text(data.summary), tone: 'success' };
      return null;
    case 'menu.published':
      if (role === 'ADMIN') return { text: 'Menu published. Customers can see it now.', tone: 'success' };
      if (role === 'CUSTOMER') return { text: 'This week’s menu is live.', tone: 'success' };
      return null;
    case 'menu.unpublished':
      if (role === 'ADMIN') return { text: 'Menu unpublished and moved to drafts.', tone: 'info' };
      return null;
    case 'payment.confirmed':
      if (role === 'ADMIN' && text(data.summary)) return { text: text(data.summary), tone: 'success' };
      if (role === 'CUSTOMER') return { text: text(data.message) || 'Payment confirmed.', tone: 'success' };
      return null;
    case 'subscription.updated':
      if (role === 'ADMIN' && text(data.summary)) return { text: text(data.summary), tone: 'info' };
      if (role === 'CUSTOMER' && text(data.message)) return { text: text(data.message), tone: 'info' };
      return null;
    case 'customer.registered':
      if (role === 'ADMIN' && text(data.summary)) return { text: text(data.summary), tone: 'info' };
      return null;
    default:
      return null;
  }
}

/**
 * Opens one Server-Sent Events stream per signed-in tab. When RabbitMQ pushes
 * an event, the page data refreshes immediately and key events show a short toast.
 */
export function RealtimeListener({ role }: { role: Role }) {
  const router = useRouter();
  const [status, setStatus] = useState<ConnectionState>('connecting');
  const [toasts, setToasts] = useState<Toast[]>([]);
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastTimers = useRef<Array<ReturnType<typeof setTimeout>>>([]);

  useEffect(() => {
    let source: EventSource | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;

    const refreshSoon = () => {
      if (refreshTimer.current) clearTimeout(refreshTimer.current);
      // Coalesce bursts (for example order generation) into one refresh.
      refreshTimer.current = setTimeout(() => {
        refreshTimer.current = null;
        router.refresh();
      }, 300);
    };

    const pushToast = (toast: Omit<Toast, 'id'>) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((current) => [...current.slice(-2), { id, ...toast }]);
      const timer = setTimeout(() => {
        setToasts((current) => current.filter((item) => item.id !== id));
      }, 4500);
      toastTimers.current.push(timer);
    };

    const connect = () => {
      if (stopped) return;
      setStatus('connecting');
      source = new EventSource('/api/events');

      source.addEventListener('ready', () => setStatus('live'));
      source.onopen = () => setStatus('live');

      source.onmessage = (message) => {
        try {
          const payload = JSON.parse(message.data) as EventPayload;
          if (!payload?.type) return;
          window.dispatchEvent(new CustomEvent('fb:realtime', { detail: payload }));
          refreshSoon();
          const toast = toastFor(role, payload);
          if (toast) pushToast(toast);
        } catch {
          // Ignore malformed messages; the next event or refresh will recover.
        }
      };

      source.onerror = () => {
        setStatus('offline');
        // EventSource retries by itself. Recreate it only if the browser closed it.
        if (source && source.readyState === EventSource.CLOSED && !stopped) {
          source.close();
          reconnectTimer = setTimeout(connect, 3000);
        }
      };
    };

    connect();

    return () => {
      stopped = true;
      source?.close();
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (refreshTimer.current) clearTimeout(refreshTimer.current);
      toastTimers.current.forEach(clearTimeout);
      toastTimers.current = [];
    };
  }, [role, router]);

  const live = status === 'live';

  return (
    <>
      {/* Connection indicator */}
      <div
        className={cn(
          'pointer-events-none fixed right-4 z-40 inline-flex items-center gap-1.5 rounded-full border border-line bg-white/90 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-[0.12em] text-forest-800 shadow-card backdrop-blur',
          role === 'DELIVERY_BOY' ? 'bottom-24' : 'bottom-4',
        )}
        role="status"
        aria-live="polite"
        title="Live updates use RabbitMQ"
      >
        <span
          aria-hidden
          className={cn(
            'h-1.5 w-1.5 rounded-full',
            live ? 'live-dot bg-forest-600 text-forest-600' : status === 'offline' ? 'bg-red-400' : 'bg-gold-400',
          )}
        />
        {live ? 'Live' : status === 'offline' ? 'Reconnecting' : 'Connecting'}
      </div>

      {/* Toast stack */}
      <div className="pointer-events-none fixed inset-x-0 top-4 z-[80] flex flex-col items-center gap-2 px-4">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role="status"
            className="animate-fade-up flex max-w-[min(92vw,420px)] items-center gap-2.5 rounded-2xl border border-forest-200 bg-white px-4 py-3 text-sm font-semibold text-forest-950 shadow-soft"
          >
            {toast.tone === 'success' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-forest-600" />
            ) : (
              <Activity className="h-4 w-4 shrink-0 text-gold-600" />
            )}
            <span className="min-w-0 leading-snug">{toast.text}</span>
          </div>
        ))}
      </div>
    </>
  );
}
