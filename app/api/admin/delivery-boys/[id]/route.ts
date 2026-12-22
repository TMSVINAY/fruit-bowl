import { prisma } from '@/lib/db';
import { ApiError, apiSuccess, assertSameOrigin, getClientIp, handleApiError, readJson } from '@/lib/api';
import { writeAudit } from '@/lib/audit';
import { hashPassword, requireApiUser } from '@/lib/auth';
import { publishEvent } from '@/lib/queue/events';
import { deliveryBoyUpdateSchema } from '@/lib/validation';

export const runtime = 'nodejs';

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(request);
    const admin = await requireApiUser(['ADMIN']);
    const { id } = await params;
    const input = deliveryBoyUpdateSchema.parse(await readJson(request));

    const boy = await prisma.deliveryBoy.findUnique({ where: { id }, include: { user: true } });
    if (!boy) throw new ApiError(404, 'Delivery partner not found.');

    if (input.mobile && input.mobile !== boy.user.mobile) {
      const duplicate = await prisma.user.findFirst({ where: { mobile: input.mobile, id: { not: boy.userId } }, select: { id: true } });
      if (duplicate) throw new ApiError(409, 'Another user already has this mobile number.');
    }
    if (input.name === undefined && input.mobile === undefined && input.areas === undefined && input.vehicleType === undefined && input.vehicleNumber === undefined && input.isActive === undefined && !input.password) {
      throw new ApiError(422, 'No changes were provided.');
    }

    const isActive = input.isActive ?? boy.isActive;
    const newPasswordHash = input.password ? await hashPassword(input.password) : undefined;

    const result = await prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id: boy.userId },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.mobile !== undefined ? { mobile: input.mobile } : {}),
          status: isActive ? 'ACTIVE' : 'INACTIVE',
          ...(newPasswordHash ? { passwordHash: newPasswordHash } : {}),
        },
      });
      const profile = await tx.deliveryBoy.update({
        where: { id: boy.id },
        data: {
          isActive,
          ...(input.mobile !== undefined ? { phone: input.mobile } : {}),
          ...(input.areas !== undefined ? { areas: input.areas } : {}),
          ...(input.vehicleType !== undefined ? { vehicleType: input.vehicleType || null } : {}),
          ...(input.vehicleNumber !== undefined ? { vehicleNumber: input.vehicleNumber || null } : {}),
        },
      });

      // Deactivating or resetting a password immediately ends existing sessions.
      if (!isActive || newPasswordHash) {
        await tx.session.deleteMany({ where: { userId: boy.userId } });
      }

      await writeAudit(
        {
          actorId: admin.id,
          action: !isActive ? 'DELIVERY_BOY_DEACTIVATED' : input.isActive === true && !boy.isActive ? 'DELIVERY_BOY_ACTIVATED' : 'DELIVERY_BOY_UPDATED',
          entityType: 'DeliveryBoy',
          entityId: boy.id,
          metadata: {
            name: user.name,
            isActive,
            areas: profile.areas,
            passwordReset: Boolean(newPasswordHash),
          },
          ipAddress: getClientIp(request),
        },
        tx,
      );
      return { user, profile };
    });

    await publishEvent('delivery_boys.updated', {
      audiences: ['admin'],
      data: { deliveryBoyId: result.profile.id, summary: `${result.user.name} ${!isActive ? 'deactivated' : 'updated'}` },
    });

    return apiSuccess({
      message: !isActive ? 'Delivery partner deactivated. Their sessions were signed out.' : 'Delivery partner updated.',
      deliveryBoy: {
        id: result.profile.id,
        userId: result.user.id,
        name: result.user.name,
        email: result.user.email,
        mobile: result.user.mobile,
        areas: result.profile.areas,
        vehicleType: result.profile.vehicleType,
        vehicleNumber: result.profile.vehicleNumber,
        isActive: result.profile.isActive,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
