import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { ApiError, assertSameOrigin, getClientIp, handleApiError, readJson } from '@/lib/api';
import { writeAudit } from '@/lib/audit';
import { requireApiUser } from '@/lib/auth';
import { publishEvent } from '@/lib/queue/events';
import { fruitCreateSchema } from '@/lib/validation';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const admin = await requireApiUser(['ADMIN']);
    const input = fruitCreateSchema.parse(await readJson(request));

    const duplicate = await prisma.fruit.findFirst({ where: { name: { equals: input.name, mode: 'insensitive' } }, select: { id: true } });
    if (duplicate) throw new ApiError(409, `"${input.name}" already exists in the item master.`);

    const fruit = await prisma.$transaction(async (tx) => {
      const created = await tx.fruit.create({
        data: {
          name: input.name,
          category: input.category,
          unit: input.unit,
          description: input.description || null,
          inventory: {
            create: {
              currentStock: input.currentStock ?? 0,
              lowStockThreshold: input.lowStockThreshold ?? 0,
            },
          },
        },
        include: { inventory: true },
      });

      if ((input.currentStock ?? 0) > 0) {
        await tx.stockTransaction.create({
          data: {
            fruitId: created.id,
            type: 'ADJUSTMENT',
            quantity: input.currentStock ?? 0,
            unit: input.unit,
            note: 'Opening stock',
            reference: 'OPENING',
            createdById: admin.id,
          },
        });
      }

      await writeAudit(
        {
          actorId: admin.id,
          action: 'FRUIT_CREATED',
          entityType: 'Fruit',
          entityId: created.id,
          metadata: { name: created.name, category: created.category, unit: created.unit, openingStock: input.currentStock ?? 0, lowStockThreshold: input.lowStockThreshold ?? 0 },
          ipAddress: getClientIp(request),
        },
        tx,
      );
      return created;
    });

    await publishEvent('inventory.updated', {
      audiences: ['admin'],
      data: { fruitId: fruit.id, summary: `${fruit.name} added to inventory` },
    });

    return NextResponse.json({ ok: true, fruit }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
