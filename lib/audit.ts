import type { Prisma, PrismaClient } from '@prisma/client';
import { prisma } from '@/lib/db';

type DbClient = PrismaClient | Prisma.TransactionClient;

type AuditInput = {
  actorId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  metadata?: Prisma.InputJsonValue;
  ipAddress?: string | null;
};

/** Audit logging must never break the business action being audited. */
export async function writeAudit(input: AuditInput, db: DbClient = prisma): Promise<void> {
  try {
    await db.auditLog.create({
      data: {
        actorId: input.actorId ?? null,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId ?? null,
        metadata: input.metadata,
        ipAddress: input.ipAddress ?? null,
      },
    });
  } catch (error) {
    console.error('[audit] Failed to write audit log:', error);
  }
}
