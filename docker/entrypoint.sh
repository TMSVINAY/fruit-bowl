#!/bin/sh
set -e

echo "[docker] Applying database migrations..."
npx prisma migrate deploy

echo "[docker] Checking if demo seed is needed..."
USER_COUNT=$(node -e "const { PrismaClient } = require('@prisma/client'); const p = new PrismaClient(); p.user.count().then(c => { process.stdout.write(String(c)); process.exit(0); }).catch(() => { process.stdout.write('0'); process.exit(0); });")

if [ "$USER_COUNT" = "0" ]; then
  echo "[docker] Database is empty; seeding demo data..."
  npx prisma db seed
else
  echo "[docker] Database already has $USER_COUNT user(s); skipping seed."
fi

echo "[docker] Starting Next.js server..."
exec npx next start -H 0.0.0.0 -p 3000