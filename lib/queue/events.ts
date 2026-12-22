import crypto from 'node:crypto';
import { publishMessage } from '@/lib/queue/client';

/**
 * Routing keys used on the `fruitbowl.events` topic exchange.
 * - `admin`    every admin dashboard
 * - `all`      every signed-in browser (menu and plan changes)
 * - `user.<id>` one signed-in user (customer, delivery partner or admin)
 */
export type EventAudience = 'admin' | 'all' | { userId: string };

export type RealtimeEvent<T extends Record<string, unknown> = Record<string, unknown>> = {
  id: string;
  type: string;
  at: string;
  data: T;
};

export const REALTIME_EVENT_NAME = 'fb:realtime';

export function routingKeysFor(audiences: EventAudience[]): string[] {
  const keys = new Set<string>();
  for (const audience of audiences) {
    if (audience === 'admin') keys.add('admin');
    else if (audience === 'all') keys.add('all');
    else if (audience.userId) keys.add(`user.${audience.userId}`);
  }
  return [...keys];
}

/**
 * Publishes a domain event to RabbitMQ. Each signed-in browser has a temporary
 * queue bound to its routing keys, so admin and customer screens update at once.
 * Never throws: realtime delivery must not break the business action.
 */
export async function publishEvent<T extends Record<string, unknown>>(
  type: string,
  input: { audiences: EventAudience[]; data?: T },
): Promise<RealtimeEvent<T> | null> {
  const event: RealtimeEvent<T> = {
    id: crypto.randomUUID(),
    type,
    at: new Date().toISOString(),
    data: (input.data ?? {}) as T,
  };
  const keys = routingKeysFor(input.audiences);
  if (keys.length === 0) return event;

  try {
    await Promise.all(keys.map((key) => publishMessage(key, event, event.id)));
    return event;
  } catch (error) {
    console.error(`[queue] Could not publish "${type}":`, error instanceof Error ? error.message : error);
    return null;
  }
}
