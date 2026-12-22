import crypto from 'node:crypto';
import nodemailer from 'nodemailer';
import {
  NotificationChannel,
  NotificationStatus,
  NotificationType,
  Prisma,
  type User,
} from '@prisma/client';
import { prisma } from '@/lib/db';
import { NOTIFICATION_ROUTING_KEY, publishMessage } from '@/lib/queue/client';

export type NotifyUserInput = {
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  /** External channels are only attempted when explicitly requested. In-app is always created. */
  sms?: boolean;
  whatsapp?: boolean;
  email?: boolean;
  /** Stable key (for example `upcoming:<scheduleId>`). Prevents duplicate sends when jobs retry. */
  dedupeKey?: string;
  actionUrl?: string;
};

/** Message body stored in RabbitMQ for the notification worker. */
export type NotificationJob = NotifyUserInput & {
  jobId?: string;
  requestedAt?: string;
};

export type DeliveredNotification = {
  userId: string;
  notificationId: string;
  title: string;
  body: string;
  type: NotificationType;
};

type UserContact = Pick<User, 'id' | 'name' | 'email' | 'mobile' | 'role'>;

const EXTERNAL_TIMEOUT_MS = 10_000;

function normalisePhoneE164(mobile: string): string {
  const digits = mobile.replace(/\D/g, '');
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith('91')) return `+${digits}`;
  if (mobile.startsWith('+')) return `+${digits}`;
  return `+${digits}`;
}

function channelDedupeKey(prefix: string | undefined, channel: NotificationChannel, userId: string, title: string): string | undefined {
  if (!prefix) return undefined;
  return `${prefix}:${channel}:${userId}:${title}`.slice(0, 190);
}

async function recordExternal(
  userId: string,
  type: NotificationType,
  channel: NotificationChannel,
  title: string,
  body: string,
  status: NotificationStatus,
  options: { error?: string; dedupeKey?: string },
) {
  try {
    await prisma.notification.create({
      data: {
        userId,
        type,
        channel,
        title,
        body,
        status,
        sentAt: status === NotificationStatus.SENT ? new Date() : null,
        error: options.error?.slice(0, 500),
        dedupeKey: options.dedupeKey,
      },
    });
  } catch (error) {
    if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')) {
      console.error('[notify] Failed to record external notification:', error);
    }
  }
}

async function sendSentMessage(to: string, channel: 'sms' | 'whatsapp', title: string, body: string, name: string) {
  const apiKey = process.env.SENT_API_KEY;
  const templateId = process.env.SENT_TEMPLATE_ID;
  if (!apiKey || !templateId) {
    return { ok: false as const, skipped: true, error: 'Sent is not configured (SENT_API_KEY / SENT_TEMPLATE_ID missing).' };
  }

  try {
    const response = await fetch('https://api.sent.dm/v3/messages', {
      method: 'POST',
      headers: {
        'x-api-key': apiKey,
        'Content-Type': 'application/json',
        'Idempotency-Key': `fruitbowl-${channel}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
      },
      body: JSON.stringify({
        to: [normalisePhoneE164(to)],
        channel: [channel],
        template: {
          id: templateId,
          parameters: {
            name,
            title,
            body,
            message: body,
          },
        },
      }),
      signal: AbortSignal.timeout(EXTERNAL_TIMEOUT_MS),
    });
    if (!response.ok) {
      const text = await response.text().catch(() => '');
      return { ok: false as const, skipped: false, error: `Sent API ${response.status}: ${text.slice(0, 240)}` };
    }
    return { ok: true as const, skipped: false };
  } catch (error) {
    return { ok: false as const, skipped: false, error: error instanceof Error ? error.message : 'Sent request failed' };
  }
}

async function sendEmail(to: string, subject: string, text: string) {
  const host = process.env.SMTP_HOST;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  if (!host || !user || !pass) {
    return { ok: false as const, skipped: true, error: 'SMTP is not configured.' };
  }
  try {
    const transporter = nodemailer.createTransport({
      host,
      port: Number(process.env.SMTP_PORT || 587),
      secure: process.env.SMTP_SECURE === 'true',
      auth: { user, pass },
    });
    await transporter.sendMail({
      from: process.env.EMAIL_FROM || 'Fruit Bowl <no-reply@fruitbowl.in>',
      to,
      subject,
      text,
      html: `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;padding:28px;background:#FBFAF5;border-radius:16px">
        <p style="color:#2B704C;font-weight:700;letter-spacing:2px;margin:0 0 18px">FRUIT BOWL</p>
        <h2 style="color:#123526;margin:0 0 12px">${escapeHtml(subject)}</h2>
        <p style="color:#33443A;line-height:1.65;white-space:pre-line">${escapeHtml(text)}</p>
        <p style="color:#8A968F;font-size:12px;margin-top:24px">Freshness Delivered.</p>
      </div>`,
    });
    return { ok: true as const, skipped: false };
  } catch (error) {
    return { ok: false as const, skipped: false, error: error instanceof Error ? error.message : 'Email send failed' };
  }
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char] ?? char);
}

/**
 * Sends a notification to the RabbitMQ work queue. The worker started by
 * instrumentation.ts creates the in-app row, sends SMS / WhatsApp / email and
 * pushes a `notification.created` event back to the recipient's screens.
 * If RabbitMQ is unreachable the same work runs inline so nothing is lost.
 */
export async function notifyUser(input: NotifyUserInput): Promise<void> {
  const job: NotificationJob = {
    ...input,
    jobId: crypto.randomUUID(),
    requestedAt: new Date().toISOString(),
  };
  try {
    await publishMessage(NOTIFICATION_ROUTING_KEY, job, job.jobId as string);
  } catch (error) {
    console.error('[notify] RabbitMQ unavailable, sending notification inline:', error instanceof Error ? error.message : error);
    await deliverNotification(input);
  }
}

/**
 * Creates an in-app notification and optionally sends SMS / WhatsApp / email.
 * Runs in the queue worker. External failures are recorded and never throw, so
 * they cannot roll back a successful payment, order or delivery.
 */
export async function deliverNotification(input: NotifyUserInput): Promise<DeliveredNotification | null> {
  try {
    const user = await prisma.user.findUnique({
      where: { id: input.userId },
      select: { id: true, name: true, email: true, mobile: true, role: true },
    });
    if (!user) return null;

    const prefix = input.dedupeKey;
    const inAppKey = channelDedupeKey(prefix, 'IN_APP', user.id, input.title);
    const record = inAppKey
      ? await prisma.notification.upsert({
          where: { dedupeKey: inAppKey },
          update: {},
          create: {
            userId: user.id,
            type: input.type,
            channel: 'IN_APP',
            title: input.title,
            body: input.body,
            status: NotificationStatus.SENT,
            sentAt: new Date(),
            dedupeKey: inAppKey,
          },
          select: { id: true },
        })
      : await prisma.notification.create({
          data: {
            userId: user.id,
            type: input.type,
            channel: 'IN_APP',
            title: input.title,
            body: input.body,
            status: NotificationStatus.SENT,
            sentAt: new Date(),
          },
          select: { id: true },
        });

    const tasks: Promise<void>[] = [];

    for (const channel of [input.sms ? ('SMS' as const) : null, input.whatsapp ? ('WHATSAPP' as const) : null]) {
      if (!channel) continue;
      tasks.push(
        (async () => {
          const key = channelDedupeKey(prefix, channel, user.id, input.title);
          if (key) {
            const exists = await prisma.notification.findUnique({ where: { dedupeKey: key }, select: { id: true } });
            if (exists) return;
          }
          const result = await sendSentMessage(user.mobile, channel === 'WHATSAPP' ? 'whatsapp' : 'sms', input.title, input.body, user.name);
          await recordExternal(user.id, input.type, channel, input.title, input.body, result.ok ? NotificationStatus.SENT : result.skipped ? NotificationStatus.SKIPPED : NotificationStatus.FAILED, { error: result.ok ? undefined : result.error, dedupeKey: key });
        })(),
      );
    }

    if (input.email && user.email) {
      tasks.push(
        (async () => {
          const key = channelDedupeKey(prefix, 'EMAIL', user.id, input.title);
          if (key) {
            const exists = await prisma.notification.findUnique({ where: { dedupeKey: key }, select: { id: true } });
            if (exists) return;
          }
          const result = await sendEmail(user.email as string, input.title, input.body);
          await recordExternal(user.id, input.type, 'EMAIL', input.title, input.body, result.ok ? NotificationStatus.SENT : result.skipped ? NotificationStatus.SKIPPED : NotificationStatus.FAILED, { error: result.ok ? undefined : result.error, dedupeKey: key });
        })(),
      );
    }

    await Promise.allSettled(tasks);
    return {
      userId: user.id,
      notificationId: record.id,
      title: input.title,
      body: input.body,
      type: input.type,
    };
  } catch (error) {
    console.error('[notify] Failed to create notification:', error);
    return null;
  }
}

export async function notifyUserByContact(
  contact: UserContact,
  input: Omit<NotifyUserInput, 'userId'>,
): Promise<void> {
  return notifyUser({ ...input, userId: contact.id });
}

/**
 * Sends a login OTP. In production an SMS provider must be configured.
 * In non-production, when Sent is not configured, the caller receives
 * `devCode` so local testing is possible. That fallback can never run in production.
 */
export async function sendOtp(mobile: string, name: string, code: string): Promise<{ delivered: boolean; devCode?: string; message?: string }> {
  const result = await sendSentMessage(mobile, 'sms', 'Your Fruit Bowl login code', `Your Fruit Bowl login code is ${code}. It is valid for 10 minutes. Never share this code.`, name);
  if (result.ok) return { delivered: true };
  if (result.skipped && process.env.NODE_ENV !== 'production') {
    return { delivered: false, devCode: code, message: 'SMS provider is not configured. Showing the code for local development only.' };
  }
  return { delivered: false, message: result.skipped ? 'OTP delivery is not configured on this server.' : 'Could not send the OTP SMS. Please try again.' };
}
