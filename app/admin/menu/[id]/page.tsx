import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, Sun } from 'lucide-react';
import { MenuBuilder, type BuilderFruit, type BuilderMenu } from '@/components/menu-builder';
import { PageHeader } from '@/components/ui';
import { requireRole } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { formatDateOnly, formatDisplayDate } from '@/lib/scheduling';

export const metadata: Metadata = { title: 'Menu Builder' };
export const dynamic = 'force-dynamic';

export default async function AdminMenuBuilderPage({ params }: { params: Promise<{ id: string }> }) {
  await requireRole('ADMIN');
  const { id } = await params;

  const [menu, fruits] = await Promise.all([
    prisma.weeklyMenu.findUnique({
      where: { id },
      include: {
        items: { orderBy: [{ dayOfWeek: 'asc' }, { sortOrder: 'asc' }] },
        _count: { select: { items: true, orders: true } },
      },
    }),
    prisma.fruit.findMany({ where: { isActive: true }, orderBy: [{ category: 'asc' }, { name: 'asc' }], select: { id: true, name: true, category: true, unit: true, description: true } }),
  ]);

  if (!menu) notFound();

  const view: BuilderMenu = {
    id: menu.id,
    title: menu.title,
    status: menu.status,
    weekStart: formatDateOnly(menu.weekStart),
    validFrom: formatDateOnly(menu.validFrom),
    validTo: formatDateOnly(menu.validTo),
    notes: menu.notes,
    itemCount: menu._count.items,
    orderCount: menu._count.orders,
    items: menu.items.map((item) => ({
      id: item.id,
      dayOfWeek: item.dayOfWeek,
      fruitId: item.fruitId,
      fruitName: item.fruitName,
      quantity: Number(item.quantity),
      unit: item.unit,
      description: item.description,
      imageUrl: item.imageUrl,
    })),
  };
  const fruitOptions: BuilderFruit[] = fruits.map((fruit) => ({ ...fruit }));

  return (
    <div className="mx-auto max-w-[1320px]">
      <PageHeader
        eyebrow={`Menu builder · week of ${formatDisplayDate(menu.weekStart, { weekday: 'short' })}`}
        title="Build the week, Monday to Saturday"
        description="Add fruits, sprouts, dates and dry fruits to each delivery day. Customers see the published menu; generated orders freeze a copy of the items."
        actions={<Link href="/admin/menu" className="btn-secondary"><ArrowLeft className="h-4 w-4" /> All menus</Link>}
      />

      <div className="mb-5 flex items-center gap-2 text-xs font-semibold text-gold-700">
        <Sun className="h-4 w-4 shrink-0" /> Sunday is excluded automatically from the menu, order generation and subscription counts.
      </div>

      <MenuBuilder menu={view} fruits={fruitOptions} />
    </div>
  );
}
