import { getSession } from '@/lib/auth';
import { assertEventsTopology, EVENTS_EXCHANGE, getConnection } from '@/lib/queue/client';
import { ensureWorkers } from '@/lib/queue/workers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const HEARTBEAT_MS = 15_000;

function jsonError(message: string, status: number) {
  return new Response(JSON.stringify({ ok: false, error: message }), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

/**
 * Server-Sent Events stream for live updates.
 *
 * Every signed-in browser gets its own temporary, exclusive RabbitMQ queue.
 * The queue is bound to routing keys for that user:
 *   - `user.<id>`  events aimed at this account
 *   - `admin`      all admin dashboards (ADMIN only)
 *   - `all`        menu / plan announcements (everyone)
 * Messages published by API routes and the notification worker are pushed to
 * the browser the moment RabbitMQ delivers them.
 */
export async function GET(request: Request) {
  const user = await getSession();
  if (!user) return jsonError('Please sign in to continue.', 401);

  ensureWorkers();

  let channel;
  try {
    const connection = await getConnection();
    channel = await connection.createChannel();
    await assertEventsTopology(channel);
  } catch (error) {
    console.error('[events] RabbitMQ is unavailable:', error instanceof Error ? error.message : error);
    return jsonError('Live updates are unavailable right now. Reconnecting…', 503);
  }

  const { queue } = await channel.assertQueue('', { exclusive: true, autoDelete: true });
  await channel.bindQueue(queue, EVENTS_EXCHANGE, `user.${user.id}`);
  await channel.bindQueue(queue, EVENTS_EXCHANGE, 'all');
  if (user.role === 'ADMIN') await channel.bindQueue(queue, EVENTS_EXCHANGE, 'admin');

  const encoder = new TextEncoder();
  let cleanup = () => {};

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      let heartbeat: ReturnType<typeof setInterval> | undefined;

      const send = (chunk: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          cleanup();
        }
      };

      cleanup = () => {
        if (closed) return;
        closed = true;
        if (heartbeat) clearInterval(heartbeat);
        channel.cancel(consumerTag).catch(() => undefined);
        channel.close().catch(() => undefined);
      };

      let consumerTag = '';
      try {
        const consumer = await channel.consume(
          queue,
          (message) => {
            if (!message) return;
            try {
              send(`data: ${message.content.toString('utf8')}\n\n`);
            } finally {
              try {
                channel.ack(message);
              } catch {
                // channel already closed
              }
            }
          },
          { noAck: false },
        );
        consumerTag = consumer.consumerTag;
      } catch (error) {
        console.error('[events] Could not consume realtime queue:', error);
        cleanup();
        try {
          controller.close();
        } catch {
          // already closed
        }
        return;
      }

      channel.on('error', () => cleanup());
      channel.on('close', () => cleanup());

      send('retry: 3000\n\n');
      send('event: ready\ndata: {"ok":true}\n\n');

      heartbeat = setInterval(() => send(`: keep-alive ${Date.now()}\n\n`), HEARTBEAT_MS);

      const close = () => {
        cleanup();
        try {
          controller.close();
        } catch {
          // already closed
        }
      };
      request.signal.addEventListener('abort', close);
      if (request.signal.aborted) close();
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
