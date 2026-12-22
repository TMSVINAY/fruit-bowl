import type { Metadata } from 'next';
import { InventoryManager, type InventoryFruit, type StockTxView, type SupplierView } from '@/components/inventory-manager';
import { PageHeader, StatCard } from '@/components/ui';
import { requireRole } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { formatINR } from '@/lib/format';
import { formatDateTimeIST } from '@/lib/scheduling';
import { AlertTriangle, Factory, Package, Wallet } from 'lucide-react';

export const metadata: Metadata = { title: 'Inventory' };
export const dynamic = 'force-dynamic';

export default async function AdminInventoryPage() {
  await requireRole('ADMIN');

  const [fruits, suppliers, transactions] = await Promise.all([
    prisma.fruit.findMany({ include: { inventory: true }, orderBy: [{ isActive: 'desc' }, { category: 'asc' }, { name: 'asc' }] }),
    prisma.supplier.findMany({ orderBy: { name: 'asc' } }),
    prisma.stockTransaction.findMany({
      include: {
        fruit: { select: { name: true } },
        supplier: { select: { name: true } },
        createdBy: { select: { name: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 40,
    }),
  ]);

  const fruitViews: InventoryFruit[] = fruits.map((fruit) => ({
    id: fruit.id,
    name: fruit.name,
    category: fruit.category,
    unit: fruit.unit,
    description: fruit.description,
    isActive: fruit.isActive,
    currentStock: Number(fruit.inventory?.currentStock ?? 0),
    lowStockThreshold: Number(fruit.inventory?.lowStockThreshold ?? 0),
  }));

  const supplierViews: SupplierView[] = suppliers.map((supplier) => ({
    id: supplier.id,
    name: supplier.name,
    contactName: supplier.contactName,
    phone: supplier.phone,
    email: supplier.email,
    isActive: supplier.isActive,
  }));

  const txViews: StockTxView[] = transactions.map((tx) => ({
    id: tx.id,
    fruitName: tx.fruit.name,
    type: tx.type,
    quantity: Number(tx.quantity),
    unit: tx.unit,
    unitCost: tx.unitCost !== null ? Number(tx.unitCost) : null,
    totalCost: tx.totalCost !== null ? Number(tx.totalCost) : null,
    supplierName: tx.supplier?.name ?? null,
    note: tx.note,
    reference: tx.reference,
    createdByName: tx.createdBy.name,
    createdAtLabel: formatDateTimeIST(tx.createdAt),
  }));

  const lowStock = fruitViews.filter((fruit) => fruit.isActive && fruit.currentStock <= fruit.lowStockThreshold);
  const purchaseValue = transactions
    .filter((tx) => tx.type === 'PURCHASE')
    .reduce((sum, tx) => sum + Number(tx.totalCost ?? 0), 0);

  return (
    <div className="mx-auto max-w-[1300px]">
      <PageHeader
        eyebrow="Inventory"
        title="Stock, suppliers & wastage"
        description="Track stock for fruits, sprouts, dates and dry fruits, record purchases, usage and wastage, and watch low-stock thresholds before the kitchen runs short."
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Items tracked" value={fruitViews.length} hint={`${fruitViews.filter((fruit) => fruit.isActive).length} active across fruits, sprouts, dates & dry fruits.`} icon={Package} tone="green" />
        <StatCard label="Low stock alerts" value={lowStock.length} hint={lowStock.length === 0 ? 'All items are above threshold.' : lowStock.map((fruit) => fruit.name).slice(0, 3).join(', ')} icon={AlertTriangle} tone={lowStock.length > 0 ? 'rose' : 'neutral'} />
        <StatCard label="Suppliers" value={supplierViews.length} hint={`${supplierViews.filter((supplier) => supplier.isActive).length} active vendors`} icon={Factory} tone="blue" />
        <StatCard label="Recent purchase value" value={formatINR(purchaseValue, { compact: purchaseValue >= 100000 })} hint="Purchases in the latest stock movements." icon={Wallet} tone="gold" />
      </div>

      <InventoryManager fruits={fruitViews} suppliers={supplierViews} transactions={txViews} />
    </div>
  );
}
