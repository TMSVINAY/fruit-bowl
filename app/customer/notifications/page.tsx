import type { Metadata } from 'next';
import { NotificationsList, type NotificationView } from '@/components/notifications-list';
import { PageHeader } from '@/components/ui';
import { requireRole } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { formatDateTimeIST } from '@/lib/scheduling';

export const metadata: Metadata = { title: 'Notifications' };
export const dynamic = 'force-dynamic';

export default async function CustomerNotificationsPage() {
  const user = await requireRole('CUSTOMER');
  const notifications = await prisma.notification.findMany({
    where: { userId: user.id, channel: 'IN_APP' },
    orderBy: { createdAt: 'desc' },
    take: 100,
  });

  const views: NotificationView[] = notifications.map((notification) => ({
    id: notification.id,
    title: notification.title,
    body: notification.body,
    type: notification.type,
    read: notification.readAt !== null,
    createdAtLabel: formatDateTimeIST(notification.createdAt),
  }));

  return (
    <div className="mx-auto max-w-[900px]">
      <PageHeader
        eyebrow="Notifications"
        title="Your updates"
        description="Payment confirmations, delivery progress and plan updates. Tap a notification to mark it as read."
      />
      <NotificationsList initialNotifications={views} />
    </div>
  );
}
