# FRUIT BOWL — API Reference

Base URL: `http://127.0.0.1:3000` (development) or your `APP_URL` in production.

## Conventions

- **Format:** JSON request and response bodies (except file exports, receipts and the Razorpay webhook).
- **Auth:** Session cookie `fb_session` (`HttpOnly`, set by login). API routes read it and enforce roles:
  - `CUSTOMER` — customer endpoints, own data only
  - `DELIVERY_BOY` — delivery endpoints, own assigned orders only
  - `ADMIN` — admin endpoints
- **CSRF:** Cookie-authenticated `POST`, `PATCH`, `DELETE` requests with an `Origin` header must come from the app origin (`APP_URL` or the request host).
- **Success shape:** `{ "ok": true, ... }`
- **Error shape:** `{ "ok": false, "error": "Human readable message" }` with status `400/401/403/404/409/422/429/500/502/503`.
- **Validation errors:** `422` with the first Zod issue message in `error`.
- **JSON bodies:** Send a JSON body even when empty (`{}`). `Content-Type: application/json`.

---

## Auth

| Method | Path | Access | Body | Notes |
| --- | --- | --- | --- | --- |
| POST | `/api/auth/register` | Public | `{ name, mobile, email?, password }` | Creates a customer, signs them in, returns `{ redirect: "/customer" }`. Rate limited |
| POST | `/api/auth/login` | Public | `{ role: "ADMIN" \| "CUSTOMER" \| "DELIVERY_BOY", identifier, password }` | `identifier` is email or mobile. Role must match the account. Returns `{ redirect }`. Rate limited |
| POST | `/api/auth/logout` | Signed in | `{}` | Deletes the session and cookie |
| POST | `/api/auth/otp/request` | Public | `{ mobile }` | Sends a 6-digit login OTP to a customer mobile. In non-production without Sent configured, returns `devCode` |
| POST | `/api/auth/otp/verify` | Public | `{ mobile, code }` | Verifies the OTP (single use, 10 minutes) and signs the customer in. Returns `{ redirect: "/customer" }` |

---

## Customer

All routes require `CUSTOMER`.

### Addresses

| Method | Path | Body | Notes |
| --- | --- | --- | --- |
| GET | `/api/customer/addresses` | — | Returns `{ addresses }` ordered by default first |
| POST | `/api/customer/addresses` | Address JSON | Creates an address (max 10). First address becomes default |
| PATCH | `/api/customer/addresses/:id` | Address JSON | Updates an owned address. `isDefault: true` promotes it; the current default stays default otherwise |
| DELETE | `/api/customer/addresses/:id` | — | Deletes an address not linked to a subscription; promotes the newest remaining address if needed |

Address JSON:

```json
{
  "label": "Home",
  "fullName": "Aarav Sharma",
  "mobile": "9876543210",
  "houseFlat": "Flat 302, Tower B",
  "building": "Green Meadows",
  "street": "12th Main Road",
  "area": "Indiranagar",
  "city": "Bengaluru",
  "state": "Karnataka",
  "pincode": "560038",
  "landmark": "Near the park gate",
  "latitude": 12.9715987,
  "longitude": 77.5945627,
  "isDefault": true
}
```

`latitude` must be −90..90 and `longitude` −180..180. `pincode` must be a valid 6-digit Indian PIN code. `mobile` accepts 10-digit Indian numbers (optional +91 / 0 prefix is normalised).

### Subscriptions

| Method | Path | Body | Notes |
| --- | --- | --- | --- |
| POST | `/api/customer/subscriptions/:id/pause` | `{}` | Pauses all PLANNED deliveries from the next eligible day after today. Today's delivery still arrives. Returns `{ message, pausedDeliveries, pausedFrom }` |
| POST | `/api/customer/subscriptions/:id/resume` | `{}` | Moves every PAUSED delivery after the current last date and reactivates the plan |
| POST | `/api/customer/subscriptions/:id/skip` | `{ scheduleId }` | Skips one future PLANNED delivery and appends one replacement bowl after the last date. Cannot skip today's bowl |

### Notifications

| Method | Path | Body | Notes |
| --- | --- | --- | --- |
| POST | `/api/customer/notifications/read` | `{ id }` or `{ all: true }` | Marks in-app notification(s) as read. Returns `{ updated }` |

---

## Payments

| Method | Path | Access | Body | Notes |
| --- | --- | --- | --- | --- |
| POST | `/api/payments/create` | CUSTOMER | `{ planId, addressId, deliverySlot: "MORNING" \| "EVENING", startDate?: "YYYY-MM-DD", subscriptionId?, renewal?: boolean }` | Creates a PENDING subscription (new) or renewal payment, priced on the server. Returns `{ intent }` with `mode: "razorpay"` (key id, Razorpay order id, amount in paise, prefill) or `mode: "demo"` when the dev simulator is on. No activation happens here |
| POST | `/api/payments/verify` | CUSTOMER | Razorpay: `{ razorpayOrderId, razorpayPaymentId, razorpaySignature }` — Demo: `{ demoPaymentId, outcome: "SUCCESS" \| "FAILED" }` | Verifies the HMAC signature, fetches the payment from Razorpay, checks order/amount/currency, captures if authorised, then runs the idempotent finalizer. Demo works only when `PAYMENTS_DEMO_MODE=true` and `NODE_ENV !== "production"`. Returns `{ status, paymentId, paymentNumber, subscriptionId, renewing, alreadyProcessed }` |
| POST | `/api/payments/webhook` | Razorpay signature | Raw Razorpay event | Verifies `x-razorpay-signature` against the raw body with `RAZORPAY_WEBHOOK_SECRET`. Handles `payment.captured`, `order.paid`, `payment.failed`. Idempotent; returns `{ received: true, processed? }`. Invalid signature → `400` |
| GET | `/api/payments/:id/receipt` | CUSTOMER (own), ADMIN | — | PDF receipt for a SUCCESS payment. `Content-Disposition: attachment` |

A subscription is activated only inside `finalizePaymentSuccess`, which runs under row locks and can be called by both the verify endpoint and the webhook. A new-subscription checkout supersedes older unpaid checkouts for that customer. Only one ACTIVE/PAUSED subscription is allowed per customer.

---

## Delivery partner

Requires `DELIVERY_BOY` and an active partner profile. Only orders whose assignment belongs to the signed-in partner are accessible.

| Method | Path | Body | Notes |
| --- | --- | --- | --- |
| POST | `/api/delivery/orders/:id/status` | `{ status: "ACCEPTED" \| "PICKED_UP" \| "OUT_FOR_DELIVERY" \| "DELIVERED" \| "FAILED", failureReason? }` | Strict chain: `ASSIGNED → ACCEPTED → PICKED_UP → OUT_FOR_DELIVERY → DELIVERED \| FAILED`. `FAILED` requires a reason of at least 3 characters. Marks the schedule DELIVERED/FAILED, increments the subscription's completed count, deducts stock usage for DELIVERED, and completes the subscription when no deliveries remain. Returns `{ message, result }` |

---

## Admin

All routes require `ADMIN`.

### Weekly menus

| Method | Path | Body | Notes |
| --- | --- | --- | --- |
| POST | `/api/admin/menus` | `{ title, weekStart: "YYYY-MM-DD", validFrom?, validTo?, notes? }` | `weekStart` must be a Monday and unique. Creates a DRAFT menu |
| PATCH | `/api/admin/menus/:id` | `{ title?, weekStart?, validFrom?, validTo?, notes? }` | Edit a non-archived menu |
| DELETE | `/api/admin/menus/:id` | — | Delete a non-published menu with no orders |
| POST | `/api/admin/menus/:id/publish` | `{}` | Archives any previously published menu, publishes this one, and generates today's orders if the menu covers today. Requires at least one item |
| POST | `/api/admin/menus/:id/unpublish` | `{}` | Moves a published menu back to DRAFT. Existing orders keep their snapshot |
| POST | `/api/admin/menus/:id/items` | Menu item JSON | Add a Monday–Saturday item (`dayOfWeek` 1–6) |
| PATCH | `/api/admin/menus/:id/items/:itemId` | Menu item JSON | Edit an item |
| DELETE | `/api/admin/menus/:id/items/:itemId` | — | Remove an item |

Menu item JSON: `{ dayOfWeek: 1..6, fruitId, quantity, unit: "G" | "KG" | "ML" | "L" | "PCS", description?, imageUrl? }`.

### Orders & dispatch

| Method | Path | Body | Notes |
| --- | --- | --- | --- |
| POST | `/api/admin/orders/generate` | `{ date?: "YYYY-MM-DD" }` | Generates orders for today (IST) only. Sundays return `{ result: { isSunday: true, generated: 0, ... } }`. If no published menu covers today, `missingMenu: true` and `waitingForMenu` are returned. Idempotent |
| POST | `/api/admin/orders/:id/assign` | `{ deliveryBoyId }` | Assigns or reassigns an active partner. Sets the order to ASSIGNED, resets later timestamps, notifies the partner. Completed/failed/cancelled orders cannot be reassigned |

### Subscriptions

| Method | Path | Body | Notes |
| --- | --- | --- | --- |
| POST | `/api/admin/subscriptions/:id/action` | `{ action: "PAUSE" \| "RESUME" \| "CANCEL" \| "RENEW_OFFLINE" \| "ACTIVATE", note? }` | `PAUSE`/`RESUME` behave like customer actions (audited as admin). `CANCEL` cancels future schedules and unfulfilled orders and requires/saves a reason from `note`. `ACTIVATE` (PENDING only) records a SUCCESS OFFLINE payment for the plan price and activates the plan. `RENEW_OFFLINE` records a SUCCESS OFFLINE renewal payment and appends delivery days |

### Delivery partners

| Method | Path | Body | Notes |
| --- | --- | --- | --- |
| POST | `/api/admin/delivery-boys` | `{ name, email, mobile, password, areas: string[], vehicleType?, vehicleNumber? }` | Creates a DELIVERY_BOY user and profile with an active login |
| PATCH | `/api/admin/delivery-boys/:id` | `{ name?, mobile?, areas?, vehicleType?, vehicleNumber?, isActive?, password? }` | Updates the partner. Deactivating or resetting the password ends all their sessions and sets the user INACTIVE/ACTIVE accordingly |

### Plans

| Method | Path | Body | Notes |
| --- | --- | --- | --- |
| PATCH | `/api/admin/plans/:id` | `{ name?, price?, description?, isActive? }` | Updates a plan. New prices apply to new payments and renewals only |

### Inventory & suppliers

| Method | Path | Body | Notes |
| --- | --- | --- | --- |
| POST | `/api/admin/inventory/fruits` | `{ name, unit, currentStock?, lowStockThreshold?, description? }` | Creates a fruit with an inventory row; positive opening stock writes an ADJUSTMENT transaction |
| PATCH | `/api/admin/inventory/fruits/:id` | `{ lowStockThreshold?, description?, isActive? }` | Updates threshold/description/active flag |
| POST | `/api/admin/inventory/transactions` | `{ fruitId, type: "PURCHASE" \| "USAGE" \| "WASTAGE" \| "ADJUSTMENT", quantity, unitCost?, supplierId?, note?, reference? }` | PURCHASE/ADJUSTMENT add stock; USAGE/WASTAGE subtract (insufficient stock → 422). A supplier is allowed only for PURCHASE |
| POST | `/api/admin/inventory/suppliers` | `{ name, contactName?, phone, email?, address? }` | Creates a supplier |

### Reports

| Method | Path | Access | Notes |
| --- | --- | --- | --- |
| GET | `/api/admin/reports/export?format=xlsx\|pdf&from=YYYY-MM-DD&to=YYYY-MM-DD` | ADMIN | Downloads an Excel workbook (Summary, Daily Sales, Weekly Sales, Monthly Sales, Payment Transactions, Deliveries, Pending & Failed) or a PDF summary. Range max 366 days; defaults to the current month |

### Geo helpers (map pin picker)

| Method | Path | Access | Notes |
| --- | --- | --- | --- |
| GET | `/api/geo/reverse?lat=..&lng=..` | CUSTOMER, ADMIN | Returns `{ address: { street, area, city, state, pincode, label } }`. Uses Google Geocoding when a key is configured, otherwise OpenStreetMap Nominatim |
| GET | `/api/geo/search?q=..` | CUSTOMER, ADMIN | Returns `{ results: [{ label, latitude, longitude }] }` (max 5, India) |

---

## Cron

| Method | Path | Auth | Notes |
| --- | --- | --- | --- |
| GET / POST | `/api/cron/generate-orders` | `Authorization: Bearer <CRON_SECRET>` | Runs daily jobs: today's order generation (never Sunday), tomorrow's delivery reminders, subscription expiry and expiry-soon reminders. When `CRON_SECRET` is unset it is refused in production and open in development |

---

## Key data model (Prisma)

Tables: `User`, `CustomerProfile`, `DeliveryBoy`, `Session`, `OtpCode`, `Address`, `WeeklyMenu`, `MenuItem`, `Fruit`, `SubscriptionPlan`, `Subscription`, `SubscriptionDelivery`, `Order`, `OrderItem`, `DeliveryAssignment`, `Payment`, `Inventory`, `Supplier`, `StockTransaction`, `Notification`, `AuditLog`.

Important constraints in `prisma/migrations/20261220170150_init/migration.sql`:

- `MenuItem.dayOfWeek BETWEEN 1 AND 6` (Monday–Saturday only)
- `EXTRACT(DOW FROM deliveryDate) <> 0` on `SubscriptionDelivery` and `Order` (no Sunday deliveries)
- latitude/longitude ranges on `Address` and `Order`
- positive quantities, prices and payment amounts
- unique `Order.subscriptionDeliveryId` (one order per scheduled delivery), unique `WeeklyMenu.weekStart`, unique `DeliveryAssignment.orderId`, unique `Notification.dedupeKey`
