import { prisma } from '@/lib/db';
import { ApiError, apiSuccess, assertSameOrigin, getClientIp, handleApiError } from '@/lib/api';
import { writeAudit } from '@/lib/audit';
import { requireApiUser } from '@/lib/auth';
import { publishEvent } from '@/lib/queue/events';

export const runtime = 'nodejs';

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(request);
    const admin = await requireApiUser(['ADMIN']);
    const { id } = await params;

    const menu = await prisma.weeklyMenu.findUnique({ where: { id } });
    if (!menu) throw new ApiError(404, 'Menu not found.');
    if (menu.status !== 'PUBLISHED') throw new ApiError(409, 'Only a published menu can be unpublished.');

    const updated = await prisma.weeklyMenu.update({
      where: { id },
      data: { status: 'DRAFT', publishedAt: null },
    });
    await writeAudit({
      actorId: admin.id,
      action: 'MENU_UNPUBLISHED',
      entityType: 'WeeklyMenu',
      entityId: id,
      metadata: { title: menu.title },
      ipAddress: getClientIp(request),
    });

    await publishEvent('menu.unpublished', {
      audiences: ['all'],
      data: { menuId: id, title: menu.title, summary: `Menu "${menu.title}" unpublished` },
    });

    return apiSuccess({ message: 'Menu unpublished and moved back to drafts. Existing orders keep their menu snapshot.', menu: updated });
  } catch (error) {
    return handleApiError(error);
  }
}
