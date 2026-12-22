import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { ApiError, assertSameOrigin, getClientIp, handleApiError, readJson } from '@/lib/api';
import { writeAudit } from '@/lib/audit';
import { requireApiUser } from '@/lib/auth';
import { publishEvent } from '@/lib/queue/events';
import { roundStock } from '@/lib/inventory';
import { stockTransactionSchema } from '@/lib/validation';

export const runtime = 'nodejs';

const STOCK_IN_TYPES = new Set(['PURCHASE', 'ADJUSTMENT']);

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const admin = await requireApiUser(['ADMIN']);
    const input = stockTransactionSchema.parse(await readJson(request));

    const fruit = await prisma.fruit.findUnique({ where: { id: input.fruitId }, include: { inventory: true } });
    if (!fruit) throw new ApiError(404, 'Item not found.');
    if (!fruit.inventory) throw new ApiError(409, 'This item has no inventory record.');

    if (input.supplierId) {
      const supplier = await prisma.supplier.findUnique({ where: { id: input.supplierId } });
      if (!supplier) throw new ApiError(422, 'Supplier not found.');
      if (input.type !== 'PURCHASE') throw new ApiError(422, 'A supplier can only be linked to a purchase.');
    }

    const currentStock = Number(fruit.inventory.currentStock);
    const isStockIn = STOCK_IN_TYPES.has(input.type);
    if (!isStockIn && currentStock < input.quantity) {
      throw new ApiError(422, `Not enough stock. Current stock is ${currentStock} ${fruit.unit}.`);
    }

    const newStock = roundStock(isStockIn ? currentStock + input.quantity : currentStock - input.quantity);
    const unitCost = input.unitCost ?? null;
    const totalCost = unitCost !== null ? roundStock(unitCost * input.quantity) : null;

    const result = await prisma.$transaction(async (tx) => {
      const transaction = await tx.stockTransaction.create({
        data: {
          fruitId: fruit.id,
          type: input.type,
          quantity: input.quantity,
          unit: fruit.unit,
          unitCost,
          totalCost,
          supplierId: input.supplierId || null,
          note: input.note || null,
          reference: input.reference || null,
          createdById: admin.id,
        },
        include: { supplier: { select: { name: true } } },
      });
      const inventory = await tx.inventory.update({
        where: { fruitId: fruit.id },
        data: { currentStock: newStock },
      });
      await writeAudit(
        {
          actorId: admin.id,
          action: 'STOCK_TRANSACTION_RECORDED',
          entityType: 'StockTransaction',
          entityId: transaction.id,
          metadata: {
            fruit: fruit.name,
            type: input.type,
            quantity: input.quantity,
            unit: fruit.unit,
            previousStock: currentStock,
            newStock,
            supplierId: input.supplierId || null,
          },
          ipAddress: getClientIp(request),
        },
        tx,
      );
      return { transaction, inventory };
    });

    const message = `${input.type === 'PURCHASE' ? 'Purchase' : input.type === 'USAGE' ? 'Usage' : input.type === 'WASTAGE' ? 'Wastage' : 'Adjustment'} recorded. ${fruit.name} stock is now ${newStock} ${fruit.unit}.`;
    await publishEvent('inventory.updated', {
      audiences: ['admin'],
      data: { fruitId: fruit.id, summary: message },
    });

    return NextResponse.json({ ok: true, ...result, message }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
