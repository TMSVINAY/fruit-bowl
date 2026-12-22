import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { assertSameOrigin, getClientIp, handleApiError, readJson } from '@/lib/api';
import { writeAudit } from '@/lib/audit';
import { requireApiUser } from '@/lib/auth';
import { publishEvent } from '@/lib/queue/events';
import { supplierCreateSchema } from '@/lib/validation';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const admin = await requireApiUser(['ADMIN']);
    const input = supplierCreateSchema.parse(await readJson(request));

    const supplier = await prisma.supplier.create({
      data: {
        name: input.name,
        contactName: input.contactName || null,
        phone: input.phone,
        email: input.email ?? null,
        address: input.address || null,
      },
    });
    await writeAudit({
      actorId: admin.id,
      action: 'SUPPLIER_CREATED',
      entityType: 'Supplier',
      entityId: supplier.id,
      metadata: { name: supplier.name, phone: supplier.phone },
      ipAddress: getClientIp(request),
    });
    await publishEvent('inventory.updated', {
      audiences: ['admin'],
      data: { supplierId: supplier.id, summary: `Supplier ${supplier.name} added` },
    });

    return NextResponse.json({ ok: true, supplier }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
