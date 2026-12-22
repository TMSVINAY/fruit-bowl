import { prisma } from '@/lib/db';
import { ApiError, apiSuccess, assertSameOrigin, getClientIp, handleApiError, readJson } from '@/lib/api';
import { writeAudit } from '@/lib/audit';
import { requireApiUser } from '@/lib/auth';
import { publishEvent } from '@/lib/queue/events';
import { menuItemSchema } from '@/lib/validation';

export const runtime = 'nodejs';

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string; itemId: string }> }) {
  try {
    assertSameOrigin(request);
    const admin = await requireApiUser(['ADMIN']);
    const { id: menuId, itemId } = await params;
    const input = menuItemSchema.parse(await readJson(request));

    const menu = await prisma.weeklyMenu.findUnique({ where: { id: menuId } });
    if (!menu) throw new ApiError(404, 'Menu not found.');
    if (menu.status === 'ARCHIVED') throw new ApiError(409, 'Archived menus cannot be edited.');

    const existing = await prisma.menuItem.findFirst({ where: { id: itemId, menuId } });
    if (!existing) throw new ApiError(404, 'Menu item not found.');

    const fruit = await prisma.fruit.findFirst({ where: { id: input.fruitId, isActive: true } });
    if (!fruit) throw new ApiError(422, 'Choose an active item from the item master.');

    const item = await prisma.menuItem.update({
      where: { id: itemId },
      data: {
        dayOfWeek: input.dayOfWeek,
        fruitId: fruit.id,
        fruitName: fruit.name,
        quantity: input.quantity,
        unit: input.unit,
        description: input.description || null,
        imageUrl: input.imageUrl ?? fruit.imageUrl ?? null,
      },
      include: { fruit: true },
    });

    await writeAudit({
      actorId: admin.id,
      action: 'MENU_ITEM_UPDATED',
      entityType: 'MenuItem',
      entityId: itemId,
      metadata: { menuId, dayOfWeek: input.dayOfWeek, fruit: fruit.name, quantity: input.quantity, unit: input.unit },
      ipAddress: getClientIp(request),
    });

    await publishEvent('menu.updated', {
      audiences: ['admin'],
      data: { menuId, summary: `Menu "${menu.title}" updated` },
    });

    return apiSuccess({ item });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string; itemId: string }> }) {
  try {
    assertSameOrigin(request);
    const admin = await requireApiUser(['ADMIN']);
    const { id: menuId, itemId } = await params;

    const menu = await prisma.weeklyMenu.findUnique({ where: { id: menuId } });
    if (!menu) throw new ApiError(404, 'Menu not found.');
    if (menu.status === 'ARCHIVED') throw new ApiError(409, 'Archived menus cannot be edited.');

    const existing = await prisma.menuItem.findFirst({ where: { id: itemId, menuId } });
    if (!existing) throw new ApiError(404, 'Menu item not found.');

    await prisma.menuItem.delete({ where: { id: itemId } });
    await writeAudit({
      actorId: admin.id,
      action: 'MENU_ITEM_DELETED',
      entityType: 'MenuItem',
      entityId: itemId,
      metadata: { menuId, fruit: existing.fruitName, dayOfWeek: existing.dayOfWeek },
      ipAddress: getClientIp(request),
    });

    await publishEvent('menu.updated', {
      audiences: ['admin'],
      data: { menuId, summary: `Menu "${menu.title}" updated` },
    });

    return apiSuccess({ message: 'Menu item removed.' });
  } catch (error) {
    return handleApiError(error);
  }
}
