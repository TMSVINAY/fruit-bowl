import { apiSuccess, assertSameOrigin, handleApiError, readJson } from '@/lib/api';
import { requireApiUser } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { publishEvent } from '@/lib/queue/events';
import { notificationReadSchema } from '@/lib/validation';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireApiUser(['CUSTOMER']);
    const input = notificationReadSchema.parse(await readJson(request));

    const result = await prisma.notification.updateMany({
      where: {
        userId: user.id,
        channel: 'IN_APP',
        readAt: null,
        ...(input.all ? {} : input.id ? { id: input.id } : {}),
      },
      data: { readAt: new Date() },
    });
    if (result.count > 0) {
      await publishEvent('notifications.read', {
        audiences: [{ userId: user.id }],
        data: { updated: result.count },
      });
    }
    return apiSuccess({ updated: result.count });
  } catch (error) {
    return handleApiError(error);
  }
}
