import { prisma } from '@/lib/db';
import { NextResponse } from 'next/server';
import { ApiError, apiSuccess, assertSameOrigin, handleApiError, readJson } from '@/lib/api';
import { requireApiUser } from '@/lib/auth';
import { publishEvent } from '@/lib/queue/events';
import { addressSchema } from '@/lib/validation';

export const runtime = 'nodejs';

export async function GET() {
  try {
    const user = await requireApiUser(['CUSTOMER']);
    const addresses = await prisma.address.findMany({
      where: { userId: user.id },
      orderBy: [{ isDefault: 'desc' }, { updatedAt: 'desc' }],
    });
    return apiSuccess({ addresses });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireApiUser(['CUSTOMER']);
    const input = addressSchema.parse(await readJson(request));

    const address = await prisma.$transaction(async (tx) => {
      const count = await tx.address.count({ where: { userId: user.id } });
      if (count >= 10) throw new ApiError(422, 'You can save up to 10 delivery addresses. Delete one to add another.');
      const makeDefault = input.isDefault || count === 0;
      if (makeDefault) {
        await tx.address.updateMany({ where: { userId: user.id, isDefault: true }, data: { isDefault: false } });
      }
      return tx.address.create({
        data: {
          userId: user.id,
          label: input.label || 'Home',
          fullName: input.fullName,
          mobile: input.mobile,
          houseFlat: input.houseFlat,
          building: input.building || null,
          street: input.street,
          area: input.area,
          city: input.city,
          state: input.state || null,
          pincode: input.pincode,
          landmark: input.landmark || null,
          latitude: input.latitude,
          longitude: input.longitude,
          isDefault: makeDefault,
        },
      });
    });

    await publishEvent('customer.updated', {
      audiences: ['admin', { userId: user.id }],
      data: { customerId: user.id, summary: `${user.name} added an address` },
    });

    return NextResponse.json({ ok: true, address }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
