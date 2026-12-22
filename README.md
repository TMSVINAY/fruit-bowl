# FRUIT BOWL — Freshness Delivered.

A production-ready fruit bowl subscription and delivery platform built with Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS, Prisma and PostgreSQL.

Three secure, role-based panels:

| Panel | Who uses it | URL |
| --- | --- | --- |
| Customer Panel | Customers | `/customer` |
| Delivery Panel | Delivery partners | `/delivery` |
| Admin Panel | Store team | `/admin` |

Customer sign-in is public at `/login`, and customers can register at `/register`. Staff sign-in uses separate addresses that are not linked from the public site: admins at `/admin/login` and delivery partners at `/delivery/login`.

---

## Business rules baked into the backend

- **Sunday is a complete non-delivery day.** It is enforced in scheduling, order generation, subscription creation, pause/resume/skip, renewals, and by PostgreSQL `CHECK` constraints on `SubscriptionDelivery.deliveryDate` and `Order.deliveryDate`. Menu items can only be Monday–Saturday (`dayOfWeek` 1–6).
- **Weekly = 6 actual delivery days. Monthly = 30 actual delivery days.** Sundays skip over and extend the end date automatically. Example: a monthly plan started on a Monday ends on the fifth Saturday.
- **No plan activates without verified payment.** The subscription stays `PENDING` until Razorpay's HMAC signature is verified and the payment is fetched and confirmed captured from Razorpay's API (or the signed webhook confirms it). The checkout callback and webhook share one idempotent finalizer.
- **Dev-only payment simulator.** `PAYMENTS_DEMO_MODE=true` enables a clearly labelled test sheet that runs the exact same server finalizer. It is hard-disabled when `NODE_ENV=production`.
- **Skips, pauses and resumes move paid bowls to the end of the plan.** Nothing paid is lost. Today's bowl cannot be skipped or paused (it is already in production).
- **Orders freeze a menu snapshot.** `OrderItem` rows copy the fruit name, quantity, unit, description and image at generation time. Later menu edits never change historical orders or stock usage.
- **Orders generate once.** Daily generation runs Monday–Saturday for today (IST) from active subscriptions and the currently published menu. A unique `subscriptionDeliveryId` plus an atomic status claim prevents duplicates.
- **Delivery status chain is strict:** `PENDING → ASSIGNED → ACCEPTED → PICKED_UP → OUT_FOR_DELIVERY → DELIVERED | FAILED`. Only the assigned partner can update the order, and only the next valid step is accepted.
- **Stock usage is automatic on delivery**, converted from the snapshot's unit to the fruit master unit and written to `stock_transactions`. Low-stock alerts flag anything at or below its threshold.
- **Offline payments are real records.** Admin "Activate offline" / "Renew offline" create a `SUCCESS` payment with method `OFFLINE` before activating or extending a plan.
- **Notifications** are stored in-app for every event and optionally sent by SMS/WhatsApp (via Sent) and email (SMTP). Unconfigured or failed external channels are recorded as `SKIPPED`/`FAILED` and never roll back business actions.

---

## Tech stack

- **App:** Next.js 15.5 (App Router, Server Components), React 19, TypeScript 5.7
- **UI:** Tailwind CSS 3.4, Lucide icons, Fraunces + Manrope variable fonts
- **Data:** PostgreSQL, Prisma ORM 6, SQL migration with CHECK constraints
- **Auth:** bcryptjs password hashes, opaque session tokens (SHA-256 hashed in DB), HttpOnly `fb_session` cookie, RBAC guards on every page and API route, mobile OTP login for customers
- **Payments:** Razorpay REST API + checkout.js, server-side HMAC verification, capture check, webhook
- **Maps:** Leaflet + OpenStreetMap with draggable pin, GPS, search and reverse geocoding (Google Maps Geocoding is used automatically when a key is set; navigation links always open Google Maps)
- **Exports:** ExcelJS (`.xlsx`), pdf-lib (PDF reports and receipts)
- **Messaging:** Sent API (SMS/WhatsApp) and SMTP email via nodemailer
- **Tests:** Vitest (scheduling and Sunday rules)

---

## Quick start (local development)

### Prerequisites

- Node.js 20+ and npm
- Windows, macOS or Linux

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment

```bash
cp .env.example .env
```

For local development the defaults work with the bundled local PostgreSQL:

```env
DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5433/fruitbowl?schema=public
SESSION_SECRET=dev-only-session-secret-change-before-production
PAYMENTS_DEMO_MODE=true
CRON_SECRET=dev-cron-secret-change-me
```

`PAYMENTS_DEMO_MODE=true` does two things in development only: it shows the demo logins on the sign-in page and it enables the local test payment sheet at checkout. Never enable it in production.

### 3. Start the local database

The project includes a local PostgreSQL helper (embedded-postgres binaries, data in `.pgdata`, port 5433):

```bash
npm run db:start   # starts PostgreSQL on 127.0.0.1:5433 and creates the fruitbowl database
npm run db:stop    # stops it
```

`db:start` initialises the cluster with UTF-8 (`--locale=C`) so the rupee symbol (₹) works. If `.pgdata` is ever corrupted, stop the DB, delete `.pgdata`, run `npm run db:start` again, then migrate and seed.

You can also point `DATABASE_URL` at any PostgreSQL 14+ database instead (local install, Neon, Supabase, RDS, Railway, etc.).

### 4. Apply migrations and seed demo data

```bash
npm run db:deploy   # applies prisma/migrations (use db:migrate to create new migrations during development)
npm run db:seed     # development/demo data only; refuses to run in production unless ALLOW_PRODUCTION_SEED=true
```

The seed is date-aware (IST). It creates:

- admin `admin@fruitbowl.in` / `Admin@12345`
- delivery partners `ravi@fruitbowl.in` and `suresh@fruitbowl.in` / `Delivery@12345`
- customers `aarav@fruitbowl.in`, `priya@fruitbowl.in`, `rohan@fruitbowl.in`, `meera@fruitbowl.in`, `kabir@fruitbowl.in` / `Customer@12345` (mobile login example: `9876543210`)
- 6 plans, 11 fruits with stock, 2 suppliers, purchase and wastage entries
- one archived and one published weekly menu (Monday–Saturday)
- an active monthly plan with delivered history, an active weekly plan, a completed plan, a pending-payment plan with a failed payment
- notifications and audit log entries

### 5. Run the app

```bash
npm run dev
```

Open http://127.0.0.1:3000.

Open http://127.0.0.1:3000/login for customer sign-in. Admin sign-in is at http://127.0.0.1:3000/admin/login and delivery partner sign-in is at http://127.0.0.1:3000/delivery/login. In demo mode the development logins are shown on each panel.

### Scripts

| Script | Purpose |
| --- | --- |
| `npm run dev` | Next.js dev server on 127.0.0.1:3000 |
| `npm run build` | `prisma generate && next build` |
| `npm run start` | Production server (requires `PAYMENTS_DEMO_MODE=false`) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Vitest scheduling/Sunday tests |
| `npm run db:start` / `db:stop` | Local PostgreSQL control |
| `npm run db:deploy` | Apply committed migrations |
| `npm run db:migrate` | Create/apply migrations in development |
| `npm run db:seed` | Seed demo data (dev only) |
| `npm run db:studio` | Prisma Studio |
| `npm run admin:create -- --email ... --password ... --name ... --mobile ...` | Create or promote an administrator |

---

## Environment variables

| Variable | Required | Notes |
| --- | --- | --- |
| `NODE_ENV` | Yes | `development` / `production` |
| `APP_URL` | Yes | Public origin, e.g. `https://fruitbowl.in`. Used for same-origin checks behind proxies |
| `DATABASE_URL` | Yes | PostgreSQL connection string |
| `SESSION_SECRET` | Yes | Long random string (`openssl rand -hex 32`) |
| `PAYMENTS_DEMO_MODE` | No | `true` only for local/testing. Ignored when `NODE_ENV=production` |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | For online payments | Razorpay Dashboard → API Keys |
| `RAZORPAY_WEBHOOK_SECRET` | For webhook | Set on the Razorpay webhook |
| `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` | No | Optional Google Maps/Geocoding key. Without it, the pin picker uses OpenStreetMap + Nominatim |
| `GOOGLE_MAPS_API_KEY` | No | Server-side key alternative for geocoding |
| `SENT_API_KEY`, `SENT_TEMPLATE_ID`, `SENT_SENDER_NUMBER` | No | Sent (SMS/WhatsApp). Without it, external messages are recorded as `SKIPPED` |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM` | No | Email notifications |
| `CRON_SECRET` | Production: yes | Bearer secret for `/api/cron/generate-orders` |
| `SEED_ADMIN_*`, `SEED_DELIVERY_PASSWORD`, `SEED_CUSTOMER_PASSWORD` | No | Only used by the seed script |

---

## Razorpay setup (real payments)

1. Create a Razorpay account and get test keys from **Dashboard → Settings → API Keys**.
2. Set `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` in `.env`. Set `PAYMENTS_DEMO_MODE=false` (or remove it).
3. Add a webhook in **Dashboard → Settings → Webhooks**:
   - URL: `https://<your-domain>/api/payments/webhook`
   - Events: `payment.captured`, `payment.failed`, `order.paid`
   - Secret: the value you put in `RAZORPAY_WEBHOOK_SECRET`
4. Test with Razorpay test cards/UPI. The plan activates only after the server verifies the signature, fetches the payment, confirms the amount and order, and captures it if needed. The webhook is an independent second path to the same idempotent finalizer.

What the server checks: `order_id|payment_id` HMAC, payment ownership and order link, amount and currency match, captured status. A newer checkout supersedes an unpaid older one; if money is captured for a superseded checkout, the payment is recorded as `SUCCESS`, flagged in the audit log and the customer is told a manual refund will follow.

For local testing without Razorpay keys, keep `PAYMENTS_DEMO_MODE=true` and use the test sheet at checkout ("Simulate successful payment" / "Simulate failed payment"). Failure activates nothing.

---

## Notifications (SMS, WhatsApp, email)

- **In-app** is always created.
- **SMS / WhatsApp** use `POST https://api.sent.dm/v3/messages` with header `x-api-key: SENT_API_KEY` and template `SENT_TEMPLATE_ID` with parameters `name`, `title`, `body`, `message`.
- **Email** uses SMTP (`SMTP_*`, `EMAIL_FROM`).
- If a channel is not configured, the notification row is stored with status `SKIPPED`. In development, login OTPs show on screen when Sent is not configured; in production an SMS provider is required for OTP login (password login still works).

---

## Daily jobs (order generation, reminders, expiry)

Endpoint: `GET` or `POST /api/cron/generate-orders` with header `Authorization: Bearer <CRON_SECRET>`.

It runs at ~00:05 IST (use any scheduler):

1. Generates today's orders from active subscriptions using the published menu (never on Sunday; returns a clear "no orders" result on Sunday).
2. Sends day-before delivery reminders for tomorrow (skipped on Saturday for Sunday).
3. Marks completed plans as `EXPIRED` and reminds customers whose plan ends in 0–2 days.

Example `vercel.json` snippet (UTC time):

```json
{
  "crons": [{ "path": "/api/cron/generate-orders", "schedule": "35 18 * * *" }]
}
```

18:35 UTC = 00:05 IST. On Vercel, set `CRON_SECRET` and send it as the Bearer token (Vercel Cron supports `CRON_SECRET` automatically as a Bearer header when the variable is named `CRON_SECRET`).

Admins can also generate today's orders manually from **Admin → Orders & Delivery → Generate today's orders** (today IST only, never Sunday), and publishing a menu triggers generation for today automatically.

---

## Deployment

The app is a standard Next.js app and deploys cleanly to Vercel (or any Node.js host).

### 1. Database

Create a managed PostgreSQL database (for example Neon, Supabase, RDS or Railway) and apply migrations:

```bash
DATABASE_URL="postgresql://..." npx prisma migrate deploy
```

### 2. Environment

Set all required variables in the hosting dashboard, with at least:

```env
NODE_ENV=production
APP_URL=https://your-domain
DATABASE_URL=...
SESSION_SECRET=<64 hex chars>
RAZORPAY_KEY_ID=...
RAZORPAY_KEY_SECRET=...
RAZORPAY_WEBHOOK_SECRET=...
CRON_SECRET=<long random>
PAYMENTS_DEMO_MODE=false
```

Also set `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`, `SENT_*` and `SMTP_*` if you want them.

### 3. Build and start

```bash
npm ci
npm run build
npm run start
```

### 4. Create the first administrator

```bash
npm run admin:create -- --email admin@yourdomain.com --password "A strong password 123" --name "Store Admin" --mobile 9000000001
```

Do **not** run `npm run db:seed` in production. Delivery partners are created from **Admin → Delivery Partners**; customers register themselves.

### 5. Configure Razorpay webhook and cron

Point the Razorpay webhook at `https://your-domain/api/payments/webhook` and schedule the cron job above.

### Production checklist

- [ ] `PAYMENTS_DEMO_MODE` is not `true`
- [ ] `SESSION_SECRET` and `CRON_SECRET` are strong random values
- [ ] `APP_URL` matches the public origin (cookies are `Secure` in production)
- [ ] Razorpay keys and webhook secret are set and webhook shows successful deliveries
- [ ] Migrations applied with `prisma migrate deploy`
- [ ] Cron job calls `/api/cron/generate-orders` each day
- [ ] An admin account exists and demo seed accounts are not present

---

## Admin guide (daily workflow)

1. **Weekly menu:** Admin → Weekly Menu → *New weekly menu* (pick a Monday). Add fruits for Monday–Saturday in the builder and press **Publish**. Publishing archives the previous menu and generates today's orders if the menu covers today.
2. **Orders:** Admin → Orders & Delivery. On a delivery day, press **Generate today's orders** if the daily job has not run. Assign each order to a partner (they get a notification).
3. **Delivery partners:** Admin → Delivery Partners → add a partner with login email, mobile, password and areas. They sign in at `/delivery/login`. Deactivating a partner signs them out immediately.
4. **During delivery:** Partners update status chain on their route. Customers see each step and get notifications.
5. **Subscriptions:** Admin → Subscriptions. Pause, resume, cancel, or record offline payments ("Activate offline" for a pending plan, "Renew offline" to append delivery days). Online renewals are self-service for customers via Razorpay.
6. **Customers:** Admin → Customers → profile shows addresses, subscriptions, orders, payments, receipts and notifications.
7. **Inventory:** Admin → Inventory. Add fruits, set low-stock thresholds, record purchases (with supplier and cost), usage, wastage and adjustments. Delivered orders deduct stock automatically.
8. **Plans & pricing:** Admin → Plans & Pricing. Change prices/names/descriptions or hide a plan. New prices apply to new payments and renewals only.
9. **Reports:** Admin → Reports. Pick a date range and download **Excel** (Summary, Daily/Weekly/Monthly Sales, Payment Transactions, Deliveries, Pending & Failed) or **PDF**.
10. **Activity log:** Admin → Activity Log shows the append-only audit trail.

---

## Project structure

```
app/
  page.tsx                     Landing page (hero, menu preview, plans)
  login/, register/            Three role login panels and customer registration
  customer/                    Customer dashboard, menu, plans, checkout, subscription, orders, payments, addresses, notifications
  admin/                       Overview, menu builder, subscriptions, orders, delivery partners, customers, inventory, plans, reports, activity
  delivery/                    Today's route, delivery detail, history
  api/                         REST API route handlers (see docs/API.md)
components/                    App shell, login panels, map picker, address manager, checkout, menu builder, managers, UI primitives
lib/                           Scheduling, auth, validation, orders, subscriptions, payments, Razorpay, inventory, reports, PDF, notifications, audit
prisma/
  schema.prisma                Data model (19 tables + sessions, OTPs, audit log)
  migrations/                  SQL migrations including CHECK constraints (Sunday exclusion, coordinates, amounts, Monday–Saturday menu days)
  seed.ts                      Date-aware development seed
scripts/                       Local DB control, admin bootstrap
tests/                         Scheduling and Sunday tests (Vitest)
docs/API.md                    API reference
```

---

## Tests

```bash
npm test
```

`tests/scheduling.test.ts` covers the scheduling service used by every subscription and order flow: Sunday exclusion, weekly (6) and monthly (30) delivery-day counts, Sunday-extended end dates, skip/pause/resume replacement dates, week boundaries, and the rule that today's delivery cannot be changed.

---

## Security notes

- Passwords are hashed with bcrypt (cost 12). Session tokens are random 256-bit values stored only as SHA-256 hashes; cookie is `HttpOnly`, `SameSite=Lax`, `Secure` in production, 7-day expiry.
- Every page calls `requireRole(...)`; every API route calls `requireApiUser([...])` with the allowed roles. Delivery partners can only read and update orders assigned to them. Customers can only touch their own addresses, subscriptions, payments and notifications.
- Cookie-authenticated mutations check the `Origin` header against the app origin.
- Prices are always loaded server-side; the browser never supplies an amount.
- Payment webhooks verify the raw-body HMAC signature. Rate limiting is applied to login, OTP and payment endpoints.
- Input validation uses Zod schemas with Indian mobile and PIN code formats; map coordinates and business rules are also enforced by database CHECK constraints.
