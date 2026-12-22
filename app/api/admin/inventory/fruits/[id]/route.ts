import { prisma } from '@/lib/db';
import { ApiError, apiSuccess, assertSameOrigin, getClientIp, handleApiError, readJson } from '@/lib/api';
import { writeAudit } from '@/lib/audit';
import { requireApiUser } from '@/lib/auth';
import { publishEvent } from '@/lib/queue/events';
import { fruitUpdateSchema } from '@/lib/validation';

export const runtime = 'nodejs';

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(request);
    const admin = await requireApiUser(['ADMIN']);
    const { id } = await params;
    const input = fruitUpdateSchema.parse(await readJson(request));

    const existing = await prisma.fruit.findUnique({ where: { id } });
    if (!existing) throw new ApiError(404, 'Item not found.');

    const fruit = await prisma.$transaction(async (tx) => {
      if (input.description !== undefined || input.isActive !== undefined || input.category !== undefined) {
        await tx.fruit.update({
          where: { id },
          data: {
            ...(input.category !== undefined ? { category: input.category } : {}),
            ...(input.description !== undefined ? { description: input.description || null } : {}),
            ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
          },
        });
      }
      if (input.lowStockThreshold !== undefined) {
        await tx.inventory.upsert({
          where: { fruitId: id },
          create: { fruitId: id, currentStock: 0, lowStockThreshold: input.lowStockThreshold },
          update: { lowStockThreshold: input.lowStockThreshold },
        });
      }
      await writeAudit(
        {
          actorId: admin.id,
          action: 'FRUIT_UPDATED',
          entityType: 'Fruit',
          entityId: id,
          metadata: { name: existing.name, category: input.category, lowStockThreshold: input.lowStockThreshold, isActive: input.isActive },
          ipAddress: getClientIp(request),
        },
        tx,
      );
      return tx.fruit.findUnique({ where: { id }, include: { inventory: true } });
    });

    await publishEvent('inventory.updated', {
      audiences: ['admin'],
      data: { fruitId: id, summary: `${existing.name} updated` },
    });

    return apiSuccess({ message: 'Item updated.', fruit });
  } catch (error) {
    return handleApiError(error);
  }
}
