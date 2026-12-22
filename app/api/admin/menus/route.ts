import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { ApiError, assertSameOrigin, getClientIp, handleApiError, readJson } from '@/lib/api';
import { writeAudit } from '@/lib/audit';
import { requireApiUser } from '@/lib/auth';
import { publishEvent } from '@/lib/queue/events';
import { addDays, formatDisplayDate, getWeekStart, parseDateOnly, toDateOnly } from '@/lib/scheduling';
import { menuCreateSchema } from '@/lib/validation';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const admin = await requireApiUser(['ADMIN']);
    const input = menuCreateSchema.parse(await readJson(request));

    const weekStart = parseDateOnly(input.weekStart);
    if (weekStart.getUTCDay() !== 1) throw new ApiError(422, 'Week start must be a Monday.');
    if (toDateOnly(weekStart).getTime() !== getWeekStart(weekStart).getTime()) throw new ApiError(422, 'Invalid week start date.');

    const weekEnd = addDays(weekStart, 6);
    const validFrom = input.validFrom ? parseDateOnly(input.validFrom) : weekStart;
    const validTo = input.validTo ? parseDateOnly(input.validTo) : weekEnd;
    if (validFrom.getTime() > validTo.getTime()) throw new ApiError(422, 'Menu valid-from date must be on or before valid-to date.');

    const duplicate = await prisma.weeklyMenu.findUnique({ where: { weekStart } });
    if (duplicate) {
      throw new ApiError(409, `A menu already exists for the week of ${formatDisplayDate(weekStart)}. Edit that menu instead.`);
    }

    const menu = await prisma.weeklyMenu.create({
      data: {
        title: input.title,
        weekStart,
        weekEnd,
        validFrom,
        validTo,
        notes: input.notes || null,
        status: 'DRAFT',
        createdById: admin.id,
      },
    });

    await writeAudit({
      actorId: admin.id,
      action: 'MENU_CREATED',
      entityType: 'WeeklyMenu',
      entityId: menu.id,
      metadata: { title: menu.title, weekStart: input.weekStart, validFrom: input.validFrom ?? input.weekStart, validTo: input.validTo ?? input.weekStart },
      ipAddress: getClientIp(request),
    });

    await publishEvent('menu.updated', {
      audiences: ['admin'],
      data: { menuId: menu.id, summary: `Menu "${menu.title}" created` },
    });

    return NextResponse.json({ ok: true, menu }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
