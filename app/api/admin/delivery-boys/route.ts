import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { ApiError, assertSameOrigin, getClientIp, handleApiError, readJson } from '@/lib/api';
import { writeAudit } from '@/lib/audit';
import { hashPassword, requireApiUser } from '@/lib/auth';
import { publishEvent } from '@/lib/queue/events';
import { deliveryBoyCreateSchema } from '@/lib/validation';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const admin = await requireApiUser(['ADMIN']);
    const input = deliveryBoyCreateSchema.parse(await readJson(request));

    const existing = await prisma.user.findFirst({
      where: { OR: [{ email: input.email }, { mobile: input.mobile }] },
      select: { email: true, mobile: true },
    });
    if (existing) {
      throw new ApiError(409, existing.email === input.email ? 'A user with this email already exists.' : 'A user with this mobile number already exists.');
    }

    const passwordHash = await hashPassword(input.password);
    const boy = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          name: input.name,
          email: input.email,
          mobile: input.mobile,
          passwordHash,
          role: 'DELIVERY_BOY',
          status: 'ACTIVE',
          deliveryProfile: {
            create: {
              phone: input.mobile,
              areas: input.areas,
              vehicleType: input.vehicleType || null,
              vehicleNumber: input.vehicleNumber || null,
              isActive: true,
            },
          },
        },
        include: { deliveryProfile: true },
      });
      await writeAudit(
        {
          actorId: admin.id,
          action: 'DELIVERY_BOY_CREATED',
          entityType: 'DeliveryBoy',
          entityId: user.deliveryProfile?.id,
          metadata: { name: user.name, email: user.email, areas: input.areas },
          ipAddress: getClientIp(request),
        },
        tx,
      );
      return user;
    });

    await publishEvent('delivery_boys.updated', {
      audiences: ['admin'],
      data: { deliveryBoyId: boy.deliveryProfile?.id, summary: `${boy.name} added as a delivery partner` },
    });

    return NextResponse.json(
      {
        ok: true,
        deliveryBoy: {
          id: boy.deliveryProfile?.id,
          userId: boy.id,
          name: boy.name,
          email: boy.email,
          mobile: boy.mobile,
          areas: boy.deliveryProfile?.areas ?? [],
          vehicleType: boy.deliveryProfile?.vehicleType,
          vehicleNumber: boy.deliveryProfile?.vehicleNumber,
          isActive: boy.deliveryProfile?.isActive ?? true,
        },
      },
      { status: 201 },
    );
  } catch (error) {
    return handleApiError(error);
  }
}
