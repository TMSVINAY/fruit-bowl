import { prisma } from '@/lib/db';
import { ApiError, apiSuccess, assertSameOrigin, handleApiError, readJson } from '@/lib/api';
import { requireApiUser } from '@/lib/auth';
import { publishEvent } from '@/lib/queue/events';
import { addressSchema } from '@/lib/validation';

export const runtime = 'nodejs';

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(request);
    const user = await requireApiUser(['CUSTOMER']);
    const { id } = await params;
    const input = addressSchema.parse(await readJson(request));

    const address = await prisma.$transaction(async (tx) => {
      const existing = await tx.address.findFirst({ where: { id, userId: user.id } });
      if (!existing) throw new ApiError(404, 'Address not found.');

      // The current default stays default unless the customer promotes another address.
      const makeDefault = input.isDefault || existing.isDefault;
      if (makeDefault) {
        await tx.address.updateMany({ where: { userId: user.id, id: { not: id }, isDefault: true }, data: { isDefault: false } });
      }

      return tx.address.update({
        where: { id },
        data: {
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
      data: { customerId: user.id, summary: `${user.name} updated an address` },
    });

    return apiSuccess({ address });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(request);
    const user = await requireApiUser(['CUSTOMER']);
    const { id } = await params;

    await prisma.$transaction(async (tx) => {
      const existing = await tx.address.findFirst({ where: { id, userId: user.id } });
      if (!existing) throw new ApiError(404, 'Address not found.');

      const usedBySubscription = await tx.subscription.count({ where: { addressId: id } });
      if (usedBySubscription > 0) {
        throw new ApiError(409, 'This address is linked to a subscription and cannot be deleted. You can edit it or add another address.');
      }

      await tx.address.delete({ where: { id } });
      if (existing.isDefault) {
        const next = await tx.address.findFirst({ where: { userId: user.id }, orderBy: { updatedAt: 'desc' } });
        if (next) await tx.address.update({ where: { id: next.id }, data: { isDefault: true } });
      }
    });

    await publishEvent('customer.updated', {
      audiences: ['admin', { userId: user.id }],
      data: { customerId: user.id, summary: `${user.name} removed an address` },
    });

    return apiSuccess({ message: 'Address deleted.' });
  } catch (error) {
    return handleApiError(error);
  }
}
