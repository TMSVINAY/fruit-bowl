<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

# Fruit Bowl project guide

## What this project does

Fruit Bowl is a subscription-based fruit bowl ordering and delivery application for India. It has three role-based experiences: customers browse plans, pay, manage subscriptions and follow deliveries; administrators manage menus, customers, subscriptions, orders, delivery partners, inventory and reports; delivery partners update the status of their assigned orders.

The application is a Next.js App Router project using React, TypeScript, Tailwind CSS, Prisma and PostgreSQL. `package.json` is the authoritative dependency/script manifest (it currently declares Next.js `^16.5.3`). The README's stack description may lag behind the manifest; check installed Next.js docs under `node_modules/next/dist/docs/` for framework-specific changes before touching application code.

## How requests and data flow

- `app/` owns route composition. UI routes are primarily React Server Components; interactive browser behavior lives in client components under `components/`.
- `app/api/**/route.ts` owns HTTP parsing, authentication, input validation and response mapping. Shared API response/error helpers are in `lib/api.ts`; schemas are in `lib/validation.ts`.
- `lib/` owns business logic shared by pages, API routes and jobs. Prefer extending these services over duplicating business rules inside route handlers.
- `lib/db.ts` exports the shared Prisma client. The Prisma schema is `prisma/schema.prisma`; apply schema changes through a new migration under `prisma/migrations/`, not by editing generated client files.
- `components/app-shell.tsx` and `components/realtime-listener.tsx` provide the shared signed-in shell and browser live refresh behavior.
- `docs/API.md` is the detailed endpoint contract. `README.md` has setup, environment, operations and business workflow details.

### Main code areas

| Area | Source |
| --- | --- |
| Public landing, login, registration | `app/page.tsx`, `app/login/`, `app/register/`, `app/(staff-auth)/` |
| Customer, admin and delivery pages | `app/customer/`, `app/admin/`, `app/delivery/` |
| HTTP APIs | `app/api/` |
| Sessions and role checks | `lib/auth.ts` |
| Date and delivery scheduling | `lib/scheduling.ts` |
| Orders and daily jobs | `lib/orders.ts`, `lib/jobs.ts` |
| Subscription lifecycle | `lib/subscriptions.ts` |
| Payment intents and finalization | `lib/payments.ts`, `lib/razorpay.ts` |
| Inventory and delivery deductions | `lib/inventory.ts` |
| Notifications and realtime | `lib/notifications.ts`, `lib/queue/`, `app/api/events/route.ts` |
| Persistent model and constraints | `prisma/schema.prisma`, `prisma/migrations/` |
| Tests | `tests/` (Vitest) |

## Domain invariants to preserve

- **Business dates are IST dates.** Store date-only values as UTC-midnight `Date`s and use `lib/scheduling.ts` for date arithmetic and IST "today". Avoid local-machine timezone arithmetic.
- **Sunday is never a delivery day.** Menu day numbers are Monday=1 through Saturday=6. Scheduling helpers, API validation and PostgreSQL checks all help enforce this; do not weaken one layer without updating the others.
- Weekly plans deliver 6 actual delivery days and monthly plans 30; Sundays extend the calendar end date.
- A new subscription remains `PENDING` until verified payment finalization. `finalizePaymentSuccess` is the shared idempotent path for the checkout verification route and Razorpay webhook. Prices are read server-side; never trust a client-submitted amount.
- Skipped or paused future bowls are moved to later dates rather than removed from paid entitlements. Today's delivery cannot be skipped or paused.
- Order generation is idempotent and uses the currently published menu. Order items and address fields are snapshots; historical orders must not change when a menu, fruit, or address is edited later.
- Delivery status transitions are strict (`ASSIGNED -> ACCEPTED -> PICKED_UP -> OUT_FOR_DELIVERY -> DELIVERED | FAILED`) and only the assigned delivery partner may advance an order. Stock usage is recorded when an order is delivered.
- Mutating API endpoints should use the existing origin check, role guard, Zod validation and `handleApiError` pattern. Keep authorization scoped to the current user's records.
- Notifications/realtime are integrations, not the source of truth for business actions. Notification work uses RabbitMQ when available and falls back inline; realtime events are best-effort.

## Local development and verification

Use the scripts in `package.json`; common commands are:

```text
npm run dev
npm run typecheck
npm test
npm run build
npm run db:deploy
npm run db:seed
npm run mq:start
```

Configure `DATABASE_URL` in `.env` with a Neon connection string; use a development branch for local work and seeding. RabbitMQ defaults to `127.0.0.1:5672` for local development, while Vercel deployments should use the hosted RabbitMQ URL through their environment settings. The app can start without RabbitMQ, but notification delivery falls back inline and live updates are unavailable until the broker is reachable. Never use demo payment mode in production. Do not run seed scripts against a production database.

Run the narrowest relevant test/typecheck/build for a change. Scheduling changes belong in `lib/scheduling.ts` and should be covered by `tests/scheduling.test.ts`. Database changes require a migration and regenerated Prisma client as appropriate.

## Working safely in this checkout

Before editing, inspect `git status` and preserve existing user changes. The Neon CLI configuration (`neon.ts`), `@neon/config` and `@neon/env` dependencies, and `.neon` ignore rule predate the local-infrastructure cleanup and are intentionally retained. Do not remove them as part of removing unused local database or deployment scaffolding.
