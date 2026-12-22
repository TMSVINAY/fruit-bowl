import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { ApiError, assertSameOrigin, getClientIp, handleApiError, readJson } from '@/lib/api';
import { writeAudit } from '@/lib/audit';
import { requireApiUser } from '@/lib/auth';
import { publishEvent } from '@/lib/queue/events';
import { menuItemSchema } from '@/lib/validation';

export const runtime = 'nodejs';

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(request);
    const admin = await requireApiUser(['ADMIN']);
    const { id: menuId } = await params;
    const input = menuItemSchema.parse(await readJson(request));

    const menu = await prisma.weeklyMenu.findUnique({ where: { id: menuId } });
    if (!menu) throw new ApiError(404, 'Menu not found.');
    if (menu.status === 'ARCHIVED') throw new ApiError(409, 'Archived menus cannot be edited.');

    const fruit = await prisma.fruit.findFirst({ where: { id: input.fruitId, isActive: true } });
    if (!fruit) throw new ApiError(422, 'Choose an active item from the item master.');

    const sortOrder = await prisma.menuItem.count({ where: { menuId, dayOfWeek: input.dayOfWeek } });
    const item = await prisma.menuItem.create({
      data: {
        menuId,
        dayOfWeek: input.dayOfWeek,
        fruitId: fruit.id,
        fruitName: fruit.name,
        quantity: input.quantity,
        unit: input.unit,
        description: input.description || null,
        imageUrl: input.imageUrl ?? fruit.imageUrl ?? null,
        sortOrder,
      },
      include: { fruit: true },
    });

    await writeAudit({
      actorId: admin.id,
      action: 'MENU_ITEM_ADDED',
      entityType: 'MenuItem',
      entityId: item.id,
      metadata: { menuId, dayOfWeek: input.dayOfWeek, fruit: fruit.name, quantity: input.quantity, unit: input.unit },
      ipAddress: getClientIp(request),
    });

    await publishEvent('menu.updated', {
      audiences: ['admin'],
      data: { menuId, summary: `Menu "${menu.title}" updated` },
    });

    return NextResponse.json({ ok: true, item }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
