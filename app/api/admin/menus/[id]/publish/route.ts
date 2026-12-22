import { prisma } from '@/lib/db';
import { ApiError, apiSuccess, assertSameOrigin, getClientIp, handleApiError } from '@/lib/api';
import { writeAudit } from '@/lib/audit';
import { requireApiUser } from '@/lib/auth';
import { generateOrdersForDate, type OrderGenerationResult } from '@/lib/orders';
import { publishEvent } from '@/lib/queue/events';
import { todayInIST } from '@/lib/scheduling';

export const runtime = 'nodejs';

/**
 * Publishing a menu archives the previously published menu, so customers see
 * exactly one current weekly menu. Historical menus and order snapshots stay.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(request);
    const admin = await requireApiUser(['ADMIN']);
    const { id } = await params;
    const ip = getClientIp(request);

    const menu = await prisma.weeklyMenu.findUnique({
      where: { id },
      include: { _count: { select: { items: true } } },
    });
    if (!menu) throw new ApiError(404, 'Menu not found.');
    if (menu.status === 'ARCHIVED') throw new ApiError(409, 'Archived menus cannot be republished. Create a new menu for that week.');
    if (menu._count.items === 0) throw new ApiError(422, 'Add at least one Monday–Saturday item before publishing.');
    if (menu.status === 'PUBLISHED') {
      return apiSuccess({ message: 'This menu is already published.', menu, orders: null as OrderGenerationResult | null });
    }

    const published = await prisma.$transaction(async (tx) => {
      await tx.weeklyMenu.updateMany({
        where: { status: 'PUBLISHED', id: { not: id } },
        data: { status: 'ARCHIVED' },
      });
      const updated = await tx.weeklyMenu.update({
        where: { id },
        data: { status: 'PUBLISHED', publishedAt: new Date() },
      });
      await writeAudit(
        {
          actorId: admin.id,
          action: 'MENU_PUBLISHED',
          entityType: 'WeeklyMenu',
          entityId: id,
          metadata: { title: updated.title, archivedPrevious: true },
          ipAddress: ip,
        },
        tx,
      );
      return updated;
    });

    // If the newly published menu covers today, create today's orders immediately.
    let orders: OrderGenerationResult | null = null;
    try {
      orders = await generateOrdersForDate(todayInIST(), { actorId: admin.id, ipAddress: ip });
    } catch (error) {
      console.error('[menus] Auto order generation after publish failed:', error);
    }

    await publishEvent('menu.published', {
      audiences: ['all'],
      data: { menuId: id, title: published.title, summary: `Menu "${published.title}" published` },
    });

    return apiSuccess({
      message: orders && orders.generated > 0 ? `Menu published. ${orders.message}` : 'Menu published. Customers can now see it.',
      menu: published,
      orders,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
