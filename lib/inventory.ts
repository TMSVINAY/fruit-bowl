import { Prisma, StockTransactionType, StockUnit } from '@prisma/client';

/**
 * Convert a quantity between compatible stock units.
 * Mass: G <-> KG. Volume: ML <-> L. Count: PCS <-> PCS.
 * Returns null when units are incompatible, so callers can skip safely.
 */
export function convertQuantity(value: number, from: StockUnit, to: StockUnit): number | null {
  if (!Number.isFinite(value) || value < 0) return null;
  if (from === to) return value;
  if (from === 'G' && to === 'KG') return value / 1000;
  if (from === 'KG' && to === 'G') return value * 1000;
  if (from === 'ML' && to === 'L') return value / 1000;
  if (from === 'L' && to === 'ML') return value * 1000;
  return null;
}

/** Rounds to 2 decimals for storage in Decimal(12, 2). */
export function roundStock(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Deducts fruit stock for every item in a delivered order, using the order
 * snapshot so later menu edits never change historical usage. Usage rows are
 * written to stock_transactions. Stock may go negative when a delivery was
 * completed before the purchase was recorded; the low-stock alert surfaces it.
 */
export async function applyOrderStockUsage(
  tx: Prisma.TransactionClient,
  orderId: string,
  actorId: string,
): Promise<number> {
  const order = await tx.order.findUnique({
    where: { id: orderId },
    include: { items: { include: { fruit: { select: { id: true, unit: true, name: true } } } } },
  });
  if (!order) return 0;

  let recorded = 0;
  for (const item of order.items) {
    if (!item.fruit) continue;
    const converted = convertQuantity(Number(item.quantity), item.unit, item.fruit.unit);
    if (converted === null || converted <= 0) continue;
    const quantity = roundStock(converted);

    const inventory = await tx.inventory.findUnique({ where: { fruitId: item.fruit.id }, select: { id: true } });
    if (!inventory) continue;

    await tx.inventory.update({
      where: { fruitId: item.fruit.id },
      data: { currentStock: { decrement: quantity } },
    });
    await tx.stockTransaction.create({
      data: {
        fruitId: item.fruit.id,
        type: StockTransactionType.USAGE,
        quantity,
        unit: item.fruit.unit,
        note: `Auto usage for order ${order.orderNumber}`,
        reference: order.orderNumber,
        createdById: actorId,
      },
    });
    recorded++;
  }
  return recorded;
}
