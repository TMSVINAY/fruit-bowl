/**
 * Creates (or promotes) an administrator account.
 *
 * Usage:
 *   npm run admin:create -- --email admin@example.com --password "StrongPass!23" --name "Store Admin" --mobile 9000000001
 */
import { PrismaClient, Role } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main() {
  const email = arg('email')?.trim().toLowerCase();
  const password = arg('password');
  const name = arg('name')?.trim() || 'Fruit Bowl Admin';
  const mobile = arg('mobile')?.trim() || '9000000001';

  if (!email || !/^\S+@\S+\.\S+$/.test(email)) throw new Error('Provide a valid --email');
  if (!password || password.length < 10) throw new Error('Provide --password with at least 10 characters');
  if (!/^[6-9]\d{9}$/.test(mobile)) throw new Error('Provide a valid 10-digit Indian --mobile');

  const passwordHash = await bcrypt.hash(password, 12);
  const existing = await prisma.user.findFirst({ where: { OR: [{ email }, { mobile }] } });

  if (existing) {
    if (existing.email && existing.email !== email) {
      throw new Error('That mobile number already belongs to another account');
    }
    const admin = await prisma.user.update({
      where: { id: existing.id },
      data: { email, passwordHash, name, role: Role.ADMIN, status: 'ACTIVE' },
    });
    console.log(`Admin account updated: ${admin.email} (${admin.id})`);
  } else {
    const admin = await prisma.user.create({
      data: { email, passwordHash, name, mobile, role: Role.ADMIN, status: 'ACTIVE' },
    });
    console.log(`Admin account created: ${admin.email} (${admin.id})`);
  }
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
