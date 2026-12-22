import { connect, type Channel, type ChannelModel, type ConfirmChannel } from 'amqplib';

export const EVENTS_EXCHANGE = 'fruitbowl.events';
export const NOTIFICATION_QUEUE = 'fruitbowl.notifications';
export const NOTIFICATION_ROUTING_KEY = 'notification.requested';

const DEFAULT_RABBITMQ_URL = 'amqp://guest:guest@127.0.0.1:5672';

type QueueState = {
  connection?: ChannelModel;
  connecting?: Promise<ChannelModel>;
  publishChannel?: ConfirmChannel;
  publishReady?: Promise<ConfirmChannel>;
};

// Next.js can re-evaluate modules during development. The connection lives on
// globalThis so hot reloads reuse one RabbitMQ connection per server process.
const globalForQueue = globalThis as unknown as { __fruitbowlQueue?: QueueState };
const state: QueueState = (globalForQueue.__fruitbowlQueue ??= {});

export function rabbitUrl(): string {
  return process.env.RABBITMQ_URL?.trim() || DEFAULT_RABBITMQ_URL;
}

/** Adds a 15s heartbeat and a 5s connect timeout to the configured AMQP URL. */
function connectUrl(): string {
  const url = rabbitUrl();
  if (url.includes('heartbeat=')) return url;
  return `${url}${url.includes('?') ? '&' : '?'}heartbeat=15&connection_timeout=5000`;
}

function clearConnection(connection?: ChannelModel): void {
  // Ignore late close events from a connection that was already replaced.
  if (connection && state.connection && state.connection !== connection) return;
  state.connection = undefined;
  state.connecting = undefined;
  state.publishChannel = undefined;
  state.publishReady = undefined;
}

/** Returns the shared RabbitMQ connection. Reconnects on the next call after a drop. */
export async function getConnection(): Promise<ChannelModel> {
  if (state.connection) return state.connection;
  if (!state.connecting) {
    state.connecting = connect(connectUrl())
      .then((connection) => {
        connection.on('error', (error) => {
          console.error('[queue] RabbitMQ connection error:', error instanceof Error ? error.message : error);
          clearConnection(connection);
        });
        connection.on('close', () => clearConnection(connection));
        state.connection = connection;
        return connection;
      })
      .catch((error) => {
        state.connecting = undefined;
        throw error;
      });
  }
  return state.connecting;
}

/** Declares the durable topic exchange and the durable notification work queue. */
export async function assertEventsTopology(channel: Channel | ConfirmChannel): Promise<void> {
  await channel.assertExchange(EVENTS_EXCHANGE, 'topic', { durable: true });
  await channel.assertQueue(NOTIFICATION_QUEUE, { durable: true });
  await channel.bindQueue(NOTIFICATION_QUEUE, EVENTS_EXCHANGE, NOTIFICATION_ROUTING_KEY);
}

async function getPublishChannel(): Promise<ConfirmChannel> {
  if (state.publishChannel) return state.publishChannel;
  if (!state.publishReady) {
    state.publishReady = (async () => {
      const connection = await getConnection();
      const channel = await connection.createConfirmChannel();
      channel.on('error', (error) => {
        console.error('[queue] Publish channel error:', error instanceof Error ? error.message : error);
        if (state.publishChannel === channel) {
          state.publishChannel = undefined;
          state.publishReady = undefined;
        }
      });
      channel.on('close', () => {
        if (state.publishChannel === channel) {
          state.publishChannel = undefined;
          state.publishReady = undefined;
        }
      });
      await assertEventsTopology(channel);
      state.publishChannel = channel;
      return channel;
    })().catch((error) => {
      state.publishReady = undefined;
      throw error;
    });
  }
  return state.publishReady;
}

/**
 * Publishes one JSON message to the topic exchange and waits for the broker
 * confirm, so a caller never reports success before RabbitMQ stored the message.
 */
export async function publishMessage(routingKey: string, payload: unknown, messageId: string): Promise<void> {
  const channel = await getPublishChannel();
  const body = Buffer.from(JSON.stringify(payload), 'utf8');
  await new Promise<void>((resolve, reject) => {
    try {
      channel.publish(
        EVENTS_EXCHANGE,
        routingKey,
        body,
        {
          contentType: 'application/json',
          contentEncoding: 'utf-8',
          deliveryMode: 2,
          messageId,
          timestamp: Date.now(),
          appId: 'fruitbowl',
        },
        (error) => (error ? reject(error) : resolve()),
      );
    } catch (error) {
      reject(error);
    }
  });
}
