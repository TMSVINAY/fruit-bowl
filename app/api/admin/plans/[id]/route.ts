import { prisma } from '@/lib/db';
import { ApiError, apiSuccess, assertSameOrigin, getClientIp, handleApiError, readJson } from '@/lib/api';
import { writeAudit } from '@/lib/audit';
import { requireApiUser } from '@/lib/auth';
import { publishEvent } from '@/lib/queue/events';
import { planUpdateSchema } from '@/lib/validation';

export const runtime = 'nodejs';

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(request);
    const admin = await requireApiUser(['ADMIN']);
    const { id } = await params;
    const input = planUpdateSchema.parse(await readJson(request));

    const existing = await prisma.subscriptionPlan.findUnique({ where: { id } });
    if (!existing) throw new ApiError(404, 'Plan not found.');
    if (Object.keys(input).length === 0) throw new ApiError(422, 'No changes were provided.');

    const plan = await prisma.subscriptionPlan.update({
      where: { id },
      data: {
        ...(input.price !== undefined ? { price: input.price } : {}),
        ...(input.description !== undefined ? { description: input.description || null } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        ...(input.name !== undefined ? { name: input.name } : {}),
      },
    });

    await writeAudit({
      actorId: admin.id,
      action: 'PLAN_UPDATED',
      entityType: 'SubscriptionPlan',
      entityId: plan.id,
      metadata: {
        name: plan.name,
        previousPrice: Number(existing.price),
        newPrice: Number(plan.price),
        isActive: plan.isActive,
      },
      ipAddress: getClientIp(request),
    });

    await publishEvent('plan.updated', {
      audiences: ['all', 'admin'],
      data: { planId: plan.id, summary: `${plan.name} updated` },
    });

    return apiSuccess({ message: `${plan.name} updated. New prices apply to new payments only.`, plan });
  } catch (error) {
    return handleApiError(error);
  }
}
