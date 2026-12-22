import type { Channel, ConsumeMessage } from 'amqplib';
import { assertEventsTopology, getConnection, NOTIFICATION_QUEUE } from '@/lib/queue/client';
import { publishEvent } from '@/lib/queue/events';
import { deliverNotification, type NotificationJob } from '@/lib/notifications';

type WorkerState = { started?: boolean; channel?: Channel };

const globalForWorkers = globalThis as unknown as { __fruitbowlWorkers?: WorkerState };
const state: WorkerState = (globalForWorkers.__fruitbowlWorkers ??= {});

function retryLater(delayMs: number): void {
  const timer = setTimeout(() => {
    if (!state.started) return;
    startConsumer().catch(() => retryLater(5000));
  }, delayMs);
  timer.unref?.();
}

async function handleMessage(message: ConsumeMessage, channel: Channel): Promise<void> {
  try {
    const job = JSON.parse(message.content.toString('utf8')) as NotificationJob;
    const delivered = await deliverNotification(job);
    if (delivered) {
      // Fresh in-app notification: refresh the recipient's screens and bell count.
      await publishEvent('notification.created', {
        audiences: ['admin', { userId: delivered.userId }],
        data: {
          userId: delivered.userId,
          notificationId: delivered.notificationId,
          title: delivered.title,
          body: delivered.body,
          type: delivered.type,
        },
      });
    }
    channel.ack(message);
  } catch (error) {
    console.error('[worker] Notification job failed:', error);
    // One requeue for a transient failure, then drop it so a bad message cannot loop forever.
    const redelivered = Boolean(message.fields.redelivered);
    channel.nack(message, false, !redelivered);
  }
}

async function startConsumer(): Promise<void> {
  const connection = await getConnection();
  const channel = await connection.createChannel();
  await assertEventsTopology(channel);
  await channel.prefetch(20);

  channel.on('error', (error) => {
    console.error('[worker] Notification channel error:', error instanceof Error ? error.message : error);
  });
  channel.on('close', () => {
    if (state.channel === channel) state.channel = undefined;
    if (state.started) retryLater(3000);
  });

  await channel.consume(NOTIFICATION_QUEUE, (message: ConsumeMessage | null) => {
    if (!message) return;
    void handleMessage(message, channel);
  });

  state.channel = channel;
  console.log('[worker] RabbitMQ notification worker is listening on', NOTIFICATION_QUEUE);
}

/**
 * Starts the background notification worker once per server process.
 * If RabbitMQ is not running yet, it retries every 5 seconds, so the queue can
 * be started after the web server without a restart.
 */
export function ensureWorkers(): void {
  if (state.started) return;
  state.started = true;
  startConsumer().catch((error) => {
    console.warn('[worker] RabbitMQ is not ready. Notification worker will retry every 5s:', error instanceof Error ? error.message : error);
    retryLater(5000);
  });
}
