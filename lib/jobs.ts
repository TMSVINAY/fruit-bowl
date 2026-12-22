import { prisma } from '@/lib/db';
import { notifyUser } from '@/lib/notifications';
import { generateOrdersForDate, type OrderGenerationResult } from '@/lib/orders';
import {
  addDays,
  formatDisplayDate,
  nextDeliveryDate,
  todayInIST,
} from '@/lib/scheduling';
import { formatAddress } from '@/lib/address';
import { expireCompletedSubscriptions } from '@/lib/subscriptions';

/**
 * Day-before reminders for customers with a planned delivery tomorrow.
 * Uses a dedupe key per schedule, so repeated cron runs never double-send.
 */
export async function sendUpcomingDeliveryReminders(tomorrow: Date): Promise<number> {
  const nextDay = nextDeliveryDate(tomorrow, true);
  if (nextDay.getTime() !== tomorrow.getTime()) return 0; // tomorrow is Sunday => no deliveries

  const schedules = await prisma.subscriptionDelivery.findMany({
    where: {
      deliveryDate: tomorrow,
      status: 'PLANNED',
      subscription: { status: 'ACTIVE' },
    },
    include: {
      subscription: { include: { user: { select: { id: true } }, address: true } },
    },
  });

  let sent = 0;
  for (const schedule of schedules) {
    const address = schedule.subscription.address;
    await notifyUser({
      userId: schedule.subscription.userId,
      type: 'UPCOMING_DELIVERY',
      title: 'Your fruit bowl arrives tomorrow',
      body: `Your bowl is scheduled for ${formatDisplayDate(tomorrow)} between ${schedule.subscription.deliverySlot === 'MORNING' ? '7:00 – 9:00 AM' : '5:00 – 7:00 PM'}. Delivery address: ${formatAddress(address)}.`,
      sms: true,
      dedupeKey: `upcoming:${schedule.id}`,
    });
    sent++;
  }
  return sent;
}

export type DailyJobResult = {
  ranAt: string;
  businessDate: string;
  orders: OrderGenerationResult;
  upcomingReminders: number;
  expired: number;
  expiringSoon: number;
};

/**
 * Daily job (run at ~00:05 IST via Vercel Cron or any scheduler):
 * 1. Generate today's orders from active subscriptions (never on Sunday).
 * 2. Send day-before reminders for tomorrow's planned deliveries (skipped on Saturday for Sunday).
 * 3. Mark completed plans as expired and remind customers whose plan ends in 0–2 days.
 */
export async function runDailyJobs(now: Date = new Date()): Promise<DailyJobResult> {
  const today = todayInIST(now);
  const tomorrow = addDays(today, 1);

  const orders = await generateOrdersForDate(today, { allowAnyDate: false });
  const upcomingReminders = await sendUpcomingDeliveryReminders(tomorrow);
  const { expired, expiringSoon } = await expireCompletedSubscriptions(today);

  return {
    ranAt: now.toISOString(),
    businessDate: formatDisplayDate(today),
    orders,
    upcomingReminders,
    expired,
    expiringSoon,
  };
}
