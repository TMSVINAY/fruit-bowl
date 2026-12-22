import { prisma } from '@/lib/db';
import { ApiError, apiSuccess, assertSameOrigin, getClientIp, handleApiError, readJson } from '@/lib/api';
import { writeAudit } from '@/lib/audit';
import { requireApiUser } from '@/lib/auth';
import { publishEvent } from '@/lib/queue/events';
import { addDays, formatDisplayDate, parseDateOnly } from '@/lib/scheduling';
import { menuUpdateSchema } from '@/lib/validation';

export const runtime = 'nodejs';

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(request);
    const admin = await requireApiUser(['ADMIN']);
    const { id } = await params;
    const input = menuUpdateSchema.parse(await readJson(request));

    const existing = await prisma.weeklyMenu.findUnique({ where: { id } });
    if (!existing) throw new ApiError(404, 'Menu not found.');
    if (existing.status === 'ARCHIVED') throw new ApiError(409, 'Archived menus are kept for history and cannot be edited.');

    let weekStart = existing.weekStart;
    let weekEnd = existing.weekEnd;
    let validFrom = existing.validFrom;
    let validTo = existing.validTo;

    if (input.weekStart && input.weekStart !== existing.weekStart.toISOString().slice(0, 10)) {
      weekStart = parseDateOnly(input.weekStart);
      if (weekStart.getUTCDay() !== 1) throw new ApiError(422, 'Week start must be a Monday.');
      weekEnd = addDays(weekStart, 6);
      validFrom = workStartOr(weekStart, input.validFrom);
      validTo = workEndOr(weekEnd, input.validTo);
    } else {
      if (input.validFrom) validFrom = parseDateOnly(input.validFrom);
      if (input.validTo) validTo = parseDateOnly(input.validTo);
    }

    if (validFrom.getTime() > validTo.getTime()) throw new ApiError(422, 'Menu valid-from date must be on or before valid-to date.');

    const duplicate = await prisma.weeklyMenu.findFirst({
      where: { weekStart, id: { not: id } },
      select: { id: true },
    });
    if (duplicate) throw new ApiError(409, `Another menu already exists for the week of ${formatDisplayDate(weekStart)}.`);

    const menu = await prisma.weeklyMenu.update({
      where: { id },
      data: {
        title: input.title ?? existing.title,
        weekStart,
        weekEnd,
        validFrom,
        validTo,
        notes: input.notes === undefined ? existing.notes : input.notes || null,
      },
    });

    await writeAudit({
      actorId: admin.id,
      action: 'MENU_UPDATED',
      entityType: 'WeeklyMenu',
      entityId: id,
      metadata: { title: menu.title, validFrom: validFrom.toISOString().slice(0, 10), validTo: validTo.toISOString().slice(0, 10) },
      ipAddress: getClientIp(request),
    });

    await publishEvent('menu.updated', {
      audiences: ['admin'],
      data: { menuId: menu.id, summary: `Menu "${menu.title}" updated` },
    });

    return apiSuccess({ menu });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(request);
    const admin = await requireApiUser(['ADMIN']);
    const { id } = await params;

    const menu = await prisma.weeklyMenu.findUnique({
      where: { id },
      include: { _count: { select: { orders: true, items: true } } },
    });
    if (!menu) throw new ApiError(404, 'Menu not found.');
    if (menu.status === 'PUBLISHED') throw new ApiError(409, 'Unpublish this menu before deleting it.');
    if (menu._count.orders > 0) {
      throw new ApiError(409, 'This menu is referenced by historical orders. Keep it as a history record.');
    }

    await prisma.weeklyMenu.delete({ where: { id } });
    await writeAudit({
      actorId: admin.id,
      action: 'MENU_DELETED',
      entityType: 'WeeklyMenu',
      entityId: id,
      metadata: { title: menu.title, items: menu._count.items },
      ipAddress: getClientIp(request),
    });

    await publishEvent('menu.updated', {
      audiences: ['admin'],
      data: { menuId: id, summary: `Menu "${menu.title}" deleted` },
    });

    return apiSuccess({ message: 'Menu deleted.' });
  } catch (error) {
    return handleApiError(error);
  }
}

function workStartOr(weekStart: Date, value: string | undefined): Date {
  return value ? parseDateOnly(value) : weekStart;
}

function workEndOr(weekEnd: Date, value: string | undefined): Date {
  return value ? parseDateOnly(value) : weekEnd;
}
