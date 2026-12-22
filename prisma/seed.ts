/**
 * FRUIT BOWL development / preview seed.
 * Creates a realistic dataset relative to today's IST date so dashboards,
 * menus, subscriptions, orders and reports are meaningful on first run.
 *
 * NEVER run this against production data. Seeding is blocked in production
 * unless ALLOW_PRODUCTION_SEED=true is set explicitly.
 */
import {
  BowlSize,
  DurationType,
  MenuStatus,
  PaymentMethod,
  PaymentPurpose,
  PaymentStatus,
  PrismaClient,
  ProductCategory,
  Role,
  StockUnit,
  SubscriptionStatus,
  type Prisma,
} from '@prisma/client';
import bcrypt from 'bcryptjs';
import { generateOrdersForDate } from '../lib/orders';
import {
  addDays,
  formatDateOnly,
  formatDisplayDate,
  generateDeliveryDates,
  getWeekStart,
  isSunday,
  parseDateOnly,
  todayInIST,
} from '../lib/scheduling';

const prisma = new PrismaClient();

if (process.env.NODE_ENV === 'production' && process.env.ALLOW_PRODUCTION_SEED !== 'true') {
  console.error('Refusing to seed production. Set ALLOW_PRODUCTION_SEED=true only on a disposable demo database.');
  process.exit(1);
}

const ADMIN_EMAIL = (process.env.SEED_ADMIN_EMAIL || 'admin@fruitbowl.in').toLowerCase();
const ADMIN_PASSWORD = process.env.SEED_ADMIN_PASSWORD || 'Admin@12345';
const DELIVERY_PASSWORD = process.env.SEED_DELIVERY_PASSWORD || 'Delivery@12345';
const CUSTOMER_PASSWORD = process.env.SEED_CUSTOMER_PASSWORD || 'Customer@12345';

type SeedMenu = Prisma.WeeklyMenuGetPayload<{ include: { items: true } }>;
type SeedSubscription = Prisma.SubscriptionGetPayload<{ include: { plan: true; address: true } }>;
type Tx = Prisma.TransactionClient;

const DAY_MENU: Array<{ dayOfWeek: number; items: Array<{ fruit: string; quantity: number; unit: StockUnit; description: string }> }> = [
  {
    dayOfWeek: 1,
    items: [
      { fruit: 'Apple', quantity: 1, unit: 'PCS', description: 'Kashmiri apple, thinly sliced with skin on' },
      { fruit: 'Moong Sprouts', quantity: 100, unit: 'G', description: 'Fresh moong sprouts, lightly steamed' },
      { fruit: 'Almonds', quantity: 15, unit: 'G', description: 'Soaked Californian almonds' },
    ],
  },
  {
    dayOfWeek: 2,
    items: [
      { fruit: 'Papaya', quantity: 150, unit: 'G', description: 'Ripe Himalayan papaya, sweet and juicy' },
      { fruit: 'Mixed Sprouts', quantity: 100, unit: 'G', description: 'Moong, chana and matki sprout mix' },
      { fruit: 'Medjool Dates', quantity: 2, unit: 'PCS', description: 'Soft Medjool dates, pitted' },
    ],
  },
  {
    dayOfWeek: 3,
    items: [
      { fruit: 'Mango', quantity: 1, unit: 'PCS', description: 'Alphonso mango, cubed' },
      { fruit: 'Chana Sprouts', quantity: 100, unit: 'G', description: 'Protein-rich chana sprouts' },
      { fruit: 'Walnuts', quantity: 15, unit: 'G', description: 'Shelled walnut halves' },
    ],
  },
  {
    dayOfWeek: 4,
    items: [
      { fruit: 'Pineapple', quantity: 100, unit: 'G', description: 'Sun-ripened pineapple chunks' },
      { fruit: 'Kiwi', quantity: 1, unit: 'PCS', description: 'Golden kiwi, peeled and halved' },
      { fruit: 'Cashews', quantity: 15, unit: 'G', description: 'Whole roasted cashews' },
    ],
  },
  {
    dayOfWeek: 5,
    items: [
      { fruit: 'Dragon Fruit', quantity: 0.5, unit: 'PCS', description: 'Half a dragon fruit, cubed' },
      { fruit: 'Grapes', quantity: 100, unit: 'G', description: 'Seedless green grapes, chilled' },
      { fruit: 'Kimia Dates', quantity: 2, unit: 'PCS', description: 'Soft Kimia dates' },
      { fruit: 'Raisins', quantity: 15, unit: 'G', description: 'Golden raisins' },
    ],
  },
  {
    dayOfWeek: 6,
    items: [
      { fruit: 'Watermelon', quantity: 200, unit: 'G', description: 'Juicy watermelon cubes' },
      { fruit: 'Mixed Sprouts', quantity: 100, unit: 'G', description: 'Moong, chana and matki sprout mix' },
      { fruit: 'Pistachios', quantity: 15, unit: 'G', description: 'Roasted pistachio kernels' },
    ],
  },
];

async function cleanDatabase() {
  await prisma.auditLog.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.stockTransaction.deleteMany();
  await prisma.inventory.deleteMany();
  await prisma.deliveryAssignment.deleteMany();
  await prisma.orderItem.deleteMany();
  await prisma.order.deleteMany();
  await prisma.subscriptionDelivery.deleteMany();
  await prisma.payment.deleteMany();
  await prisma.subscription.deleteMany();
  await prisma.menuItem.deleteMany();
  await prisma.weeklyMenu.deleteMany();
  await prisma.supplier.deleteMany();
  await prisma.fruit.deleteMany();
  await prisma.address.deleteMany();
  await prisma.customerProfile.deleteMany();
  await prisma.deliveryBoy.deleteMany();
  await prisma.session.deleteMany();
  await prisma.otpCode.deleteMany();
  await prisma.subscriptionPlan.deleteMany();
  await prisma.user.deleteMany();
}

async function createMenu(
  tx: Tx,
  adminId: string,
  fruitMap: Map<string, { id: string; name: string; unit: StockUnit }>,
  weekStart: Date,
  status: MenuStatus,
  publishedAt: Date | null,
): Promise<SeedMenu> {
  const weekEnd = addDays(weekStart, 6);
  const label = formatDisplayDate(weekStart, { day: 'numeric', month: 'short' });
  const menu = await tx.weeklyMenu.create({
    data: {
      title: `Week of ${label} · Seasonal Harvest`,
      weekStart,
      weekEnd,
      validFrom: weekStart,
      validTo: weekEnd,
      status,
      publishedAt,
      notes: 'Six-day seasonal menu. Sunday is a no-delivery day.',
      createdById: adminId,
    },
  });

  let order = 0;
  for (const day of DAY_MENU) {
    for (const item of day.items) {
      const fruit = fruitMap.get(item.fruit);
      if (!fruit) throw new Error(`Missing item ${item.fruit}`);
      await tx.menuItem.create({
        data: {
          menuId: menu.id,
          dayOfWeek: day.dayOfWeek,
          fruitId: fruit.id,
          fruitName: fruit.name,
          quantity: item.quantity,
          unit: item.unit,
          description: item.description,
          sortOrder: order++,
        },
      });
    }
  }
  return tx.weeklyMenu.findUniqueOrThrow({ where: { id: menu.id }, include: { items: true } });
}

function menuForDate(menus: SeedMenu[], date: Date): SeedMenu {
  const found = menus.find((menu) => menu.validFrom.getTime() <= date.getTime() && menu.validTo.getTime() >= date.getTime());
  if (!found) throw new Error(`No seeded menu covers ${formatDateOnly(date)}`);
  return found;
}

async function seedDeliveredOrder(
  tx: Tx,
  args: {
    orderNumber: string;
    subscription: SeedSubscription;
    menu: SeedMenu;
    date: Date;
    deliveryBoyId: string;
    assignedById: string;
    deliveredAt: Date;
  },
): Promise<void> {
  const { subscription, menu, date, deliveredAt } = args;
  const day = date.getUTCDay();
  const items = menu.items.filter((item) => item.dayOfWeek === day).sort((a, b) => a.sortOrder - b.sortOrder);
  if (items.length === 0) throw new Error(`Menu ${menu.title} has no items for ${day}`);
  const address = subscription.address;
  const addressLine = [address.houseFlat, address.building, address.street, address.area, address.city, address.state, address.pincode]
    .filter(Boolean)
    .join(', ');

  await tx.order.create({
    data: {
      orderNumber: args.orderNumber,
      customerId: subscription.userId,
      subscriptionId: subscription.id,
      subscriptionDeliveryId: (
        await tx.subscriptionDelivery.findUniqueOrThrow({
          where: { subscriptionId_deliveryDate: { subscriptionId: subscription.id, deliveryDate: date } },
          select: { id: true },
        })
      ).id,
      addressId: address.id,
      weeklyMenuId: menu.id,
      customerName: address.fullName,
      customerPhone: address.mobile,
      addressLine,
      houseFlat: address.houseFlat,
      building: address.building,
      street: address.street,
      area: address.area,
      city: address.city,
      pincode: address.pincode,
      landmark: address.landmark,
      latitude: address.latitude,
      longitude: address.longitude,
      deliverySlot: subscription.deliverySlot,
      deliveryDate: date,
      menuTitle: menu.title,
      status: 'DELIVERED',
      assignedAt: new Date(deliveredAt.getTime() - 65 * 60 * 1000),
      acceptedAt: new Date(deliveredAt.getTime() - 50 * 60 * 1000),
      pickedUpAt: new Date(deliveredAt.getTime() - 35 * 60 * 1000),
      outForDeliveryAt: new Date(deliveredAt.getTime() - 20 * 60 * 1000),
      deliveredAt,
      createdAt: new Date(deliveredAt.getTime() - 70 * 60 * 1000),
      items: {
        create: items.map((item, index) => ({
          fruitId: item.fruitId,
          fruitName: item.fruitName,
          quantity: item.quantity,
          unit: item.unit,
          description: item.description,
          imageUrl: item.imageUrl,
          sortOrder: index,
        })),
      },
      assignment: {
        create: {
          deliveryBoyId: args.deliveryBoyId,
          assignedById: args.assignedById,
          assignedAt: new Date(deliveredAt.getTime() - 65 * 60 * 1000),
        },
      },
    },
  });
}

function istTimestamp(date: Date, hours: number, minutes = 0): Date {
  // Business date at HH:MM IST -> UTC timestamp.
  const base = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), hours, minutes, 0, 0);
  return new Date(base - 330 * 60 * 1000);
}

async function main() {
  console.log('Seeding FRUIT BOWL database...');
  const now = new Date();
  const today = todayInIST(now);
  const currentWeekStart = getWeekStart(today);
  const lastWeekStart = addDays(currentWeekStart, -7);
  const nextWeekStart = addDays(currentWeekStart, 7);
  const sundayToday = isSunday(today);

  await cleanDatabase();

  const [adminHash, deliveryHash, customerHash] = await Promise.all([
    bcrypt.hash(ADMIN_PASSWORD, 12),
    bcrypt.hash(DELIVERY_PASSWORD, 12),
    bcrypt.hash(CUSTOMER_PASSWORD, 12),
  ]);

  // -------------------------------------------------------------------------
  // Users
  // -------------------------------------------------------------------------
  const admin = await prisma.user.create({
    data: {
      name: 'Ananya Rao',
      email: ADMIN_EMAIL,
      mobile: '9000000001',
      passwordHash: adminHash,
      role: Role.ADMIN,
      status: 'ACTIVE',
    },
  });

  const raviUser = await prisma.user.create({
    data: {
      name: 'Ravi Kumar',
      email: 'ravi@fruitbowl.in',
      mobile: '9000000011',
      passwordHash: deliveryHash,
      role: Role.DELIVERY_BOY,
      status: 'ACTIVE',
      deliveryProfile: {
        create: {
          phone: '9000000011',
          vehicleType: 'Electric scooter',
          vehicleNumber: 'KA 01 FB 2211',
          areas: ['Indiranagar', 'Domlur', 'CV Raman Nagar', 'Jayanagar'],
          isActive: true,
        },
      },
    },
    include: { deliveryProfile: true },
  });
  const sureshUser = await prisma.user.create({
    data: {
      name: 'Suresh Babu',
      email: 'suresh@fruitbowl.in',
      mobile: '9000000012',
      passwordHash: deliveryHash,
      role: Role.DELIVERY_BOY,
      status: 'ACTIVE',
      deliveryProfile: {
        create: {
          phone: '9000000012',
          vehicleType: 'Motorcycle',
          vehicleNumber: 'KA 03 FB 4412',
          areas: ['Koramangala', 'HSR Layout', 'BTM Layout', 'Whitefield'],
          isActive: true,
        },
      },
    },
    include: { deliveryProfile: true },
  });
  const raviBoy = raviUser.deliveryProfile!;
  const sureshBoy = sureshUser.deliveryProfile!;

  const aarav = await prisma.user.create({
    data: {
      name: 'Aarav Sharma',
      email: 'aarav@fruitbowl.in',
      mobile: '9876543210',
      passwordHash: customerHash,
      role: Role.CUSTOMER,
      status: 'ACTIVE',
      customerProfile: { create: {} },
    },
  });
  const priya = await prisma.user.create({
    data: {
      name: 'Priya Nair',
      email: 'priya@fruitbowl.in',
      mobile: '9876543211',
      passwordHash: customerHash,
      role: Role.CUSTOMER,
      status: 'ACTIVE',
      customerProfile: { create: {} },
    },
  });
  const rohan = await prisma.user.create({
    data: {
      name: 'Rohan Mehta',
      email: 'rohan@fruitbowl.in',
      mobile: '9876543212',
      passwordHash: customerHash,
      role: Role.CUSTOMER,
      status: 'ACTIVE',
      customerProfile: { create: {} },
    },
  });
  const meera = await prisma.user.create({
    data: {
      name: 'Meera Iyer',
      email: 'meera@fruitbowl.in',
      mobile: '9876543213',
      passwordHash: customerHash,
      role: Role.CUSTOMER,
      status: 'ACTIVE',
      customerProfile: { create: {} },
    },
  });
  await prisma.user.create({
    data: {
      name: 'Kabir Singh',
      email: 'kabir@fruitbowl.in',
      mobile: '9876543214',
      passwordHash: customerHash,
      role: Role.CUSTOMER,
      status: 'ACTIVE',
      customerProfile: { create: {} },
    },
  });

  const addressData = [
    { userId: aarav.id, label: 'Home', fullName: 'Aarav Sharma', mobile: '9876543210', houseFlat: '402', building: 'Lotus Residency', street: '12th Main Road', area: 'Indiranagar', city: 'Bengaluru', state: 'Karnataka', pincode: '560038', landmark: 'Near Indiranagar Metro Station', latitude: 12.9719, longitude: 77.6412 },
    { userId: priya.id, label: 'Home', fullName: 'Priya Nair', mobile: '9876543211', houseFlat: '18', building: 'Green Court', street: '5th Block, 80 Feet Road', area: 'Koramangala', city: 'Bengaluru', state: 'Karnataka', pincode: '560095', landmark: 'Opposite Sony World Signal', latitude: 12.9352, longitude: 77.6245 },
    { userId: rohan.id, label: 'Home', fullName: 'Rohan Mehta', mobile: '9876543212', houseFlat: '221', building: 'Lake View Apartments', street: '27th Main Road', area: 'HSR Layout', city: 'Bengaluru', state: 'Karnataka', pincode: '560102', landmark: 'Near Agara Lake', latitude: 12.9121, longitude: 77.6446 },
    { userId: meera.id, label: 'Home', fullName: 'Meera Iyer', mobile: '9876543213', houseFlat: '7', building: 'Sunrise Villa', street: '9th Main Road', area: 'Jayanagar', city: 'Bengaluru', state: 'Karnataka', pincode: '560041', landmark: 'Near Jayanagar 4th Block', latitude: 12.9308, longitude: 77.5838 },
  ];
  const [aaravAddress, priyaAddress, rohanAddress, meeraAddress] = await Promise.all(
    addressData.map((address) => prisma.address.create({ data: { ...address, isDefault: true } })),
  );

  // -------------------------------------------------------------------------
  // Subscription plans (admin-configurable prices)
  // -------------------------------------------------------------------------
  const planSeeds = [
    { slug: 'weekly-small', name: 'Weekly Petite', durationType: DurationType.WEEKLY, bowlSize: BowlSize.SMALL, deliveryDays: 6, price: 699, sortOrder: 1, description: 'A personal bowl of seasonal fruits, sprouts, dates or dry fruits, delivered Monday to Saturday for one week.' },
    { slug: 'weekly-medium', name: 'Weekly Classic', durationType: DurationType.WEEKLY, bowlSize: BowlSize.MEDIUM, deliveryDays: 6, price: 999, sortOrder: 2, description: 'Our most-loved bowl with 3–4 seasonal picks — fruits, sprouts, dates or dry fruits — Monday to Saturday.' },
    { slug: 'weekly-large', name: 'Weekly Family', durationType: DurationType.WEEKLY, bowlSize: BowlSize.LARGE, deliveryDays: 6, price: 1399, sortOrder: 3, description: 'A generous sharing bowl of 4–5 seasonal picks for the whole family, Monday to Saturday.' },
    { slug: 'monthly-small', name: 'Monthly Petite', durationType: DurationType.MONTHLY, bowlSize: BowlSize.SMALL, deliveryDays: 30, price: 2599, sortOrder: 4, description: '30 actual nourishing bowls, Monday to Saturday. Sundays are never counted.' },
    { slug: 'monthly-medium', name: 'Monthly Classic', durationType: DurationType.MONTHLY, bowlSize: BowlSize.MEDIUM, deliveryDays: 30, price: 3699, sortOrder: 5, description: '30 actual bowls of 3–4 seasonal picks — fruits, sprouts, dates and dry fruits. Our best value.' },
    { slug: 'monthly-large', name: 'Monthly Family', durationType: DurationType.MONTHLY, bowlSize: BowlSize.LARGE, deliveryDays: 30, price: 4999, sortOrder: 6, description: '30 family-sized sharing bowls, Monday to Saturday. Sundays are never counted.' },
  ];
  const plans = await Promise.all(planSeeds.map((plan) => prisma.subscriptionPlan.create({ data: plan })));
  const planBySlug = new Map(plans.map((plan) => [plan.slug, plan]));

  // -------------------------------------------------------------------------
  // Fruit master, inventory, suppliers, purchases
  // -------------------------------------------------------------------------
  const fruitSeeds: Array<{ name: string; category: ProductCategory; unit: StockUnit; currentStock: number; lowStockThreshold: number; description: string }> = [
    { name: 'Apple', category: ProductCategory.FRUITS, unit: 'PCS', currentStock: 120, lowStockThreshold: 30, description: 'Crisp Kashmiri apples.' },
    { name: 'Papaya', category: ProductCategory.FRUITS, unit: 'KG', currentStock: 18, lowStockThreshold: 5, description: 'Ripe Himalayan papaya.' },
    { name: 'Grapes', category: ProductCategory.FRUITS, unit: 'KG', currentStock: 12, lowStockThreshold: 4, description: 'Seedless green grapes.' },
    { name: 'Watermelon', category: ProductCategory.FRUITS, unit: 'KG', currentStock: 25, lowStockThreshold: 8, description: 'Sweet and juicy watermelons.' },
    { name: 'Kiwi', category: ProductCategory.FRUITS, unit: 'PCS', currentStock: 40, lowStockThreshold: 12, description: 'Golden kiwifruit.' },
    { name: 'Mango', category: ProductCategory.FRUITS, unit: 'PCS', currentStock: 60, lowStockThreshold: 15, description: 'Seasonal Alphonso mangoes.' },
    { name: 'Banana', category: ProductCategory.FRUITS, unit: 'PCS', currentStock: 80, lowStockThreshold: 20, description: 'Ripe robusta bananas.' },
    { name: 'Pomegranate', category: ProductCategory.FRUITS, unit: 'PCS', currentStock: 45, lowStockThreshold: 12, description: 'Ruby-red pomegranates.' },
    { name: 'Pineapple', category: ProductCategory.FRUITS, unit: 'PCS', currentStock: 20, lowStockThreshold: 6, description: 'Sun-ripened pineapples.' },
    { name: 'Orange', category: ProductCategory.FRUITS, unit: 'PCS', currentStock: 50, lowStockThreshold: 15, description: 'Nagpur oranges.' },
    { name: 'Dragon Fruit', category: ProductCategory.FRUITS, unit: 'PCS', currentStock: 6, lowStockThreshold: 8, description: 'Vibrant dragon fruit — currently low on stock.' },
    { name: 'Moong Sprouts', category: ProductCategory.SPROUTS, unit: 'KG', currentStock: 14, lowStockThreshold: 4, description: 'Fresh moong sprouts, washed and ready to serve.' },
    { name: 'Mixed Sprouts', category: ProductCategory.SPROUTS, unit: 'KG', currentStock: 10, lowStockThreshold: 3, description: 'Moong, chana and matki sprout mix.' },
    { name: 'Chana Sprouts', category: ProductCategory.SPROUTS, unit: 'KG', currentStock: 8, lowStockThreshold: 2, description: 'Protein-rich chana sprouts.' },
    { name: 'Broccoli Sprouts', category: ProductCategory.SPROUTS, unit: 'KG', currentStock: 4, lowStockThreshold: 2, description: 'Tender broccoli sprouts.' },
    { name: 'Medjool Dates', category: ProductCategory.DATES, unit: 'KG', currentStock: 6, lowStockThreshold: 2, description: 'Large, soft Medjool dates.' },
    { name: 'Kimia Dates', category: ProductCategory.DATES, unit: 'KG', currentStock: 8, lowStockThreshold: 2, description: 'Soft Kimia dates.' },
    { name: 'Arabian Dates', category: ProductCategory.DATES, unit: 'KG', currentStock: 10, lowStockThreshold: 3, description: 'Naturally sweet Arabian dates.' },
    { name: 'Almonds', category: ProductCategory.DRY_FRUITS, unit: 'KG', currentStock: 9, lowStockThreshold: 3, description: 'Premium Californian almonds.' },
    { name: 'Cashews', category: ProductCategory.DRY_FRUITS, unit: 'KG', currentStock: 7, lowStockThreshold: 2, description: 'Whole roasted cashews.' },
    { name: 'Walnuts', category: ProductCategory.DRY_FRUITS, unit: 'KG', currentStock: 6, lowStockThreshold: 2, description: 'Shelled walnut halves.' },
    { name: 'Pistachios', category: ProductCategory.DRY_FRUITS, unit: 'KG', currentStock: 5, lowStockThreshold: 2, description: 'Roasted pistachio kernels.' },
    { name: 'Raisins', category: ProductCategory.DRY_FRUITS, unit: 'KG', currentStock: 8, lowStockThreshold: 2, description: 'Golden raisins.' },
    { name: 'Anjeer', category: ProductCategory.DRY_FRUITS, unit: 'KG', currentStock: 4, lowStockThreshold: 1, description: 'Soft dried figs (anjeer).' },
  ];
  const fruitMap = new Map<string, { id: string; name: string; unit: StockUnit }>();
  for (const fruit of fruitSeeds) {
    const created = await prisma.fruit.create({
      data: {
        name: fruit.name,
        category: fruit.category,
        unit: fruit.unit,
        description: fruit.description,
        inventory: { create: { currentStock: fruit.currentStock, lowStockThreshold: fruit.lowStockThreshold } },
      },
    });
    fruitMap.set(created.name, { id: created.id, name: created.name, unit: created.unit });
  }

  const [freshFarms, nandiOrganics] = await Promise.all([
    prisma.supplier.create({ data: { name: 'Fresh Farms India', contactName: 'Ramesh Gowda', phone: '9880011122', email: 'sales@freshfarms.example', address: 'APMC Yard, Yeshwanthpur, Bengaluru' } }),
    prisma.supplier.create({ data: { name: 'Nandi Organics', contactName: 'Lakshmi Rao', phone: '9880033344', email: 'hello@nandiorganics.example', address: 'Hessarghatta Village, Bengaluru' } }),
  ]);

  const purchaseSeeds: Array<{ fruit: string; qty: number; cost: number; supplierId: string; note: string }> = [
    { fruit: 'Apple', qty: 60, cost: 28, supplierId: freshFarms.id, note: 'Weekly restock — Grade A apples' },
    { fruit: 'Papaya', qty: 12, cost: 42, supplierId: nandiOrganics.id, note: 'Organic papaya consignment' },
    { fruit: 'Grapes', qty: 8, cost: 110, supplierId: freshFarms.id, note: 'Seedless green grapes' },
    { fruit: 'Kiwi', qty: 24, cost: 36, supplierId: freshFarms.id, note: 'Golden kiwi restock' },
    { fruit: 'Dragon Fruit', qty: 10, cost: 95, supplierId: nandiOrganics.id, note: 'Dragon fruit — fast moving' },
    { fruit: 'Moong Sprouts', qty: 10, cost: 80, supplierId: nandiOrganics.id, note: 'Fresh moong sprouts' },
    { fruit: 'Mixed Sprouts', qty: 6, cost: 95, supplierId: nandiOrganics.id, note: 'Sprout mix restock' },
    { fruit: 'Medjool Dates', qty: 4, cost: 650, supplierId: freshFarms.id, note: 'Medjool dates restock' },
    { fruit: 'Almonds', qty: 5, cost: 780, supplierId: freshFarms.id, note: 'Californian almonds' },
    { fruit: 'Cashews', qty: 4, cost: 720, supplierId: freshFarms.id, note: 'Whole cashews' },
  ];
  for (const purchase of purchaseSeeds) {
    const fruit = fruitMap.get(purchase.fruit)!;
    await prisma.stockTransaction.create({
      data: {
        fruitId: fruit.id,
        type: 'PURCHASE',
        quantity: purchase.qty,
        unit: fruit.unit,
        unitCost: purchase.cost,
        totalCost: purchase.qty * purchase.cost,
        supplierId: purchase.supplierId,
        note: purchase.note,
        reference: `PO-${formatDateOnly(addDays(today, -2))}-${purchase.fruit.slice(0, 3).toUpperCase()}`,
        createdById: admin.id,
        createdAt: istTimestamp(addDays(today, -2), 9, 30),
      },
    });
  }
  await prisma.stockTransaction.create({
    data: {
      fruitId: fruitMap.get('Dragon Fruit')!.id,
      type: 'WASTAGE',
      quantity: 2,
      unit: 'PCS',
      note: 'Two dragon fruits damaged in transit',
      createdById: admin.id,
      createdAt: istTimestamp(addDays(today, -1), 17, 15),
    },
  });

  // -------------------------------------------------------------------------
  // Weekly menus: history (ARCHIVED) + exactly one PUBLISHED menu
  // -------------------------------------------------------------------------
  const menus: SeedMenu[] = [];
  const lastWeekMenu = await createMenu(prisma, admin.id, fruitMap, lastWeekStart, MenuStatus.ARCHIVED, istTimestamp(addDays(lastWeekStart, -3), 18));
  menus.push(lastWeekMenu);

  let publishedWeekStart: Date;
  if (sundayToday) {
    const currentArchived = await createMenu(prisma, admin.id, fruitMap, currentWeekStart, MenuStatus.ARCHIVED, istTimestamp(addDays(currentWeekStart, -3), 18));
    menus.push(currentArchived);
    const nextPublished = await createMenu(prisma, admin.id, fruitMap, nextWeekStart, MenuStatus.PUBLISHED, istTimestamp(addDays(today, -1), 11));
    menus.push(nextPublished);
    publishedWeekStart = nextWeekStart;
  } else {
    const currentPublished = await createMenu(prisma, admin.id, fruitMap, currentWeekStart, MenuStatus.PUBLISHED, istTimestamp(addDays(currentWeekStart, -3), 18));
    menus.push(currentPublished);
    publishedWeekStart = currentWeekStart;
  }

  // -------------------------------------------------------------------------
  // Subscription 1 (ACTIVE monthly, started this Monday) — Aarav
  // -------------------------------------------------------------------------
  const monthlyPlan = planBySlug.get('monthly-medium')!;
  const aaravDates = generateDeliveryDates(currentWeekStart, monthlyPlan.deliveryDays);
  const aaravSub = await prisma.subscription.create({
    data: {
      subscriptionNumber: 'FB-SUB-SEED-AARAV',
      userId: aarav.id,
      planId: monthlyPlan.id,
      addressId: aaravAddress.id,
      status: SubscriptionStatus.ACTIVE,
      startDate: aaravDates[0],
      endDate: aaravDates[aaravDates.length - 1],
      deliveryDaysTotal: monthlyPlan.deliveryDays,
      deliverySlot: 'MORNING',
    },
    include: { plan: true, address: true },
  });

  let aaravDelivered = 0;
  let aaravSequence = 0;
  for (const date of aaravDates) {
    aaravSequence++;
    if (date.getTime() < today.getTime()) {
      const menu = menuForDate(menus, date);
      const boy = aaravDelivered % 2 === 0 ? raviBoy : sureshBoy;
      await prisma.subscriptionDelivery.create({
        data: { subscriptionId: aaravSub.id, sequence: aaravSequence, deliveryDate: date, status: 'DELIVERED' },
      });
      aaravDelivered++;
      await seedDeliveredOrder(prisma, {
        orderNumber: `FB-${formatDateOnly(date).replace(/-/g, '')}-A${String(aaravDelivered).padStart(2, '0')}`,
        subscription: aaravSub,
        menu,
        date,
        deliveryBoyId: boy.id,
        assignedById: admin.id,
        deliveredAt: istTimestamp(date, 8, 12 + aaravDelivered),
      });
    } else {
      await prisma.subscriptionDelivery.create({
        data: { subscriptionId: aaravSub.id, sequence: aaravSequence, deliveryDate: date, status: 'PLANNED' },
      });
    }
  }
  await prisma.subscription.update({
    where: { id: aaravSub.id },
    data: { deliveriesCompleted: aaravDelivered },
  });

  await prisma.payment.create({
    data: {
      paymentNumber: 'FB-PAY-SEED-AARAV',
      receiptNumber: 'FB-RCPT-SEED-AARAV',
      userId: aarav.id,
      subscriptionId: aaravSub.id,
      planId: monthlyPlan.id,
      purpose: PaymentPurpose.SUBSCRIPTION,
      amount: monthlyPlan.price,
      currency: 'INR',
      status: PaymentStatus.SUCCESS,
      method: PaymentMethod.UPI,
      provider: 'RAZORPAY',
      razorpayOrderId: 'seed_order_aarav_001',
      razorpayPaymentId: 'seed_pay_aarav_001',
      verifiedAt: istTimestamp(addDays(currentWeekStart, -2), 19, 42),
      createdAt: istTimestamp(addDays(currentWeekStart, -2), 19, 40),
      meta: { addressId: aaravAddress.id, deliverySlot: 'MORNING', planId: monthlyPlan.id },
    },
  });

  // -------------------------------------------------------------------------
  // Subscription 2 (ACTIVE weekly, starts next Monday) — Priya
  // -------------------------------------------------------------------------
  const weeklyPlan = planBySlug.get('weekly-medium')!;
  const priyaDates = generateDeliveryDates(nextWeekStart, weeklyPlan.deliveryDays);
  const priyaSub = await prisma.subscription.create({
    data: {
      subscriptionNumber: 'FB-SUB-SEED-PRIYA',
      userId: priya.id,
      planId: weeklyPlan.id,
      addressId: priyaAddress.id,
      status: SubscriptionStatus.ACTIVE,
      startDate: priyaDates[0],
      endDate: priyaDates[priyaDates.length - 1],
      deliveryDaysTotal: weeklyPlan.deliveryDays,
      deliverySlot: 'EVENING',
    },
  });
  await prisma.subscriptionDelivery.createMany({
    data: priyaDates.map((date, index) => ({
      subscriptionId: priyaSub.id,
      sequence: index + 1,
      deliveryDate: date,
      status: 'PLANNED',
    })),
  });
  await prisma.payment.create({
    data: {
      paymentNumber: 'FB-PAY-SEED-PRIYA',
      receiptNumber: 'FB-RCPT-SEED-PRIYA',
      userId: priya.id,
      subscriptionId: priyaSub.id,
      planId: weeklyPlan.id,
      purpose: PaymentPurpose.SUBSCRIPTION,
      amount: weeklyPlan.price,
      currency: 'INR',
      status: PaymentStatus.SUCCESS,
      method: PaymentMethod.CARD,
      provider: 'RAZORPAY',
      razorpayOrderId: 'seed_order_priya_001',
      razorpayPaymentId: 'seed_pay_priya_001',
      verifiedAt: new Date(now.getTime() - 2 * 60 * 60 * 1000),
      createdAt: new Date(now.getTime() - 2 * 60 * 60 * 1000 - 90 * 1000),
      meta: { addressId: priyaAddress.id, deliverySlot: 'EVENING', planId: weeklyPlan.id },
    },
  });

  // -------------------------------------------------------------------------
  // Subscription 3 (EXPIRED weekly last week, all delivered) — Rohan
  // -------------------------------------------------------------------------
  const rohanPlan = planBySlug.get('weekly-large')!;
  const rohanDates = generateDeliveryDates(lastWeekStart, rohanPlan.deliveryDays);
  const rohanSub = await prisma.subscription.create({
    data: {
      subscriptionNumber: 'FB-SUB-SEED-ROHAN',
      userId: rohan.id,
      planId: rohanPlan.id,
      addressId: rohanAddress.id,
      status: SubscriptionStatus.EXPIRED,
      startDate: rohanDates[0],
      endDate: rohanDates[rohanDates.length - 1],
      deliveryDaysTotal: rohanPlan.deliveryDays,
      deliveriesCompleted: rohanPlan.deliveryDays,
      deliverySlot: 'MORNING',
    },
    include: { plan: true, address: true },
  });
  for (let i = 0; i < rohanDates.length; i++) {
    const date = rohanDates[i];
    const boy = i % 2 === 0 ? sureshBoy : raviBoy;
    await prisma.subscriptionDelivery.create({
      data: { subscriptionId: rohanSub.id, sequence: i + 1, deliveryDate: date, status: 'DELIVERED' },
    });
    await seedDeliveredOrder(prisma, {
      orderNumber: `FB-${formatDateOnly(date).replace(/-/g, '')}-R${String(i + 1).padStart(2, '0')}`,
      subscription: rohanSub,
      menu: lastWeekMenu,
      date,
      deliveryBoyId: boy.id,
      assignedById: admin.id,
      deliveredAt: istTimestamp(date, 8, 20 + i),
    });
  }
  await prisma.payment.create({
    data: {
      paymentNumber: 'FB-PAY-SEED-ROHAN',
      receiptNumber: 'FB-RCPT-SEED-ROHAN',
      userId: rohan.id,
      subscriptionId: rohanSub.id,
      planId: rohanPlan.id,
      purpose: PaymentPurpose.SUBSCRIPTION,
      amount: rohanPlan.price,
      currency: 'INR',
      status: PaymentStatus.SUCCESS,
      method: PaymentMethod.NETBANKING,
      provider: 'RAZORPAY',
      razorpayOrderId: 'seed_order_rohan_001',
      razorpayPaymentId: 'seed_pay_rohan_001',
      verifiedAt: istTimestamp(addDays(lastWeekStart, -2), 20, 10),
      createdAt: istTimestamp(addDays(lastWeekStart, -2), 20, 8),
      meta: { addressId: rohanAddress.id, deliverySlot: 'MORNING', planId: rohanPlan.id },
    },
  });

  // -------------------------------------------------------------------------
  // Subscription 4 (PENDING with a failed payment) — Meera
  // -------------------------------------------------------------------------
  const meeraPlan = planBySlug.get('weekly-small')!;
  const meeraDates = generateDeliveryDates(nextWeekStart, meeraPlan.deliveryDays);
  const meeraSub = await prisma.subscription.create({
    data: {
      subscriptionNumber: 'FB-SUB-SEED-MEERA',
      userId: meera.id,
      planId: meeraPlan.id,
      addressId: meeraAddress.id,
      status: SubscriptionStatus.PENDING,
      startDate: meeraDates[0],
      endDate: meeraDates[meeraDates.length - 1],
      deliveryDaysTotal: meeraPlan.deliveryDays,
      deliverySlot: 'EVENING',
    },
  });
  await prisma.payment.create({
    data: {
      paymentNumber: 'FB-PAY-SEED-MEERA',
      receiptNumber: 'FB-RCPT-SEED-MEERA',
      userId: meera.id,
      subscriptionId: meeraSub.id,
      planId: meeraPlan.id,
      purpose: PaymentPurpose.SUBSCRIPTION,
      amount: meeraPlan.price,
      currency: 'INR',
      status: PaymentStatus.FAILED,
      method: null,
      provider: 'RAZORPAY',
      failureReason: 'Payment declined by bank (demo seed data).',
      createdAt: istTimestamp(addDays(today, -1), 16, 5),
      meta: { addressId: meeraAddress.id, deliverySlot: 'EVENING', planId: meeraPlan.id },
    },
  });

  // -------------------------------------------------------------------------
  // In-app notifications (seed writes IN_APP only; it never sends real SMS/email)
  // -------------------------------------------------------------------------
  const notifications: Prisma.NotificationCreateManyInput[] = [];
  for (const customer of [aarav, priya, rohan, meera]) {
    notifications.push({
      userId: customer.id,
      type: 'REGISTRATION',
      channel: 'IN_APP',
      title: 'Welcome to Fruit Bowl',
      body: `Hi ${customer.name.split(' ')[0]}, your account is ready. Choose a plan, pin your delivery location and enjoy fresh bowls Monday to Saturday.`,
      status: 'SENT',
      sentAt: new Date(now.getTime() - 12 * 86400000),
      readAt: new Date(now.getTime() - 11 * 86400000),
      createdAt: new Date(now.getTime() - 12 * 86400000),
    });
  }
  notifications.push(
    {
      userId: aarav.id,
      type: 'SUBSCRIPTION_ACTIVATED',
      channel: 'IN_APP',
      title: 'Subscription activated',
      body: `Your Monthly Classic plan is active. 30 actual bowls run Monday to Saturday until ${formatDisplayDate(aaravDates[aaravDates.length - 1])}. Sundays are never counted.`,
      status: 'SENT',
      sentAt: istTimestamp(addDays(currentWeekStart, -2), 19, 42),
      readAt: istTimestamp(addDays(currentWeekStart, -1), 9, 0),
      createdAt: istTimestamp(addDays(currentWeekStart, -2), 19, 42),
    },
    {
      userId: aarav.id,
      type: 'PAYMENT_CONFIRMED',
      channel: 'IN_APP',
      title: 'Payment confirmed',
      body: 'We received ₹3,699 for Monthly Classic (FB-PAY-SEED-AARAV). Your receipt is available in Payments.',
      status: 'SENT',
      sentAt: istTimestamp(addDays(currentWeekStart, -2), 19, 42),
      readAt: istTimestamp(addDays(currentWeekStart, -1), 9, 1),
      createdAt: istTimestamp(addDays(currentWeekStart, -2), 19, 42),
    },
    {
      userId: priya.id,
      type: 'SUBSCRIPTION_ACTIVATED',
      channel: 'IN_APP',
      title: 'Subscription activated',
      body: `Your Weekly Classic plan is active. Six bowls are scheduled from ${formatDisplayDate(priyaDates[0])} to ${formatDisplayDate(priyaDates[priyaDates.length - 1])}, Monday to Saturday.`,
      status: 'SENT',
      sentAt: new Date(now.getTime() - 2 * 60 * 60 * 1000),
      createdAt: new Date(now.getTime() - 2 * 60 * 60 * 1000),
    },
    {
      userId: priya.id,
      type: 'PAYMENT_CONFIRMED',
      channel: 'IN_APP',
      title: 'Payment confirmed',
      body: 'We received ₹999 for Weekly Classic (FB-PAY-SEED-PRIYA). Your receipt is available in Payments.',
      status: 'SENT',
      sentAt: new Date(now.getTime() - 2 * 60 * 60 * 1000),
      createdAt: new Date(now.getTime() - 2 * 60 * 60 * 1000),
    },
    {
      userId: rohan.id,
      type: 'SUBSCRIPTION_EXPIRY',
      channel: 'IN_APP',
      title: 'Your plan is complete',
      body: 'Your Weekly Family plan is now complete. We hope you enjoyed every bowl. Renew anytime to keep the freshness coming.',
      status: 'SENT',
      sentAt: istTimestamp(addDays(lastWeekStart, 6), 10, 0),
      createdAt: istTimestamp(addDays(lastWeekStart, 6), 10, 0),
    },
    {
      userId: meera.id,
      type: 'PAYMENT_FAILED',
      channel: 'IN_APP',
      title: 'Payment did not go through',
      body: 'Your payment of ₹699 (FB-PAY-SEED-MEERA) failed. No subscription was activated and no money was captured. You can try again from checkout.',
      status: 'SENT',
      sentAt: istTimestamp(addDays(today, -1), 16, 5),
      createdAt: istTimestamp(addDays(today, -1), 16, 5),
    },
  );
  await prisma.notification.createMany({ data: notifications });

  // Seed audit history for important setup actions.
  await prisma.auditLog.createMany({
    data: [
      {
        actorId: admin.id,
        action: 'MENU_PUBLISHED',
        entityType: 'WeeklyMenu',
        entityId: menus[menus.length - 1].id,
        metadata: { title: menus[menus.length - 1].title, seeded: true },
        createdAt: menus[menus.length - 1].publishedAt ?? now,
      },
      {
        action: 'SEED_COMPLETED',
        entityType: 'System',
        metadata: { seededAt: now.toISOString(), businessDate: formatDateOnly(today) },
      },
    ],
  });

  // Generate today's orders from active subscriptions (no-op on Sunday).
  const todayResult = await generateOrdersForDate(today, { allowAnyDate: false });

  console.log('\nSeed complete.');
  console.log(`Business date (IST): ${formatDisplayDate(today)} (${sundayToday ? 'Sunday — no deliveries' : 'delivery day'})`);
  console.log(`Published menu: week of ${formatDisplayDate(publishedWeekStart)}`);
  console.log(`Deliveries generated for today: ${todayResult.generated}. ${todayResult.message}`);
  console.log('\nLogin credentials (development only):');
  console.log(`  Admin panel      ${ADMIN_EMAIL} / ${ADMIN_PASSWORD}`);
  console.log(`  Delivery panel   ravi@fruitbowl.in / ${DELIVERY_PASSWORD}`);
  console.log(`  Delivery panel   suresh@fruitbowl.in / ${DELIVERY_PASSWORD}`);
  console.log(`  Customer panel   aarav@fruitbowl.in (or 9876543210) / ${CUSTOMER_PASSWORD}`);
  console.log(`  Customer panel   priya@fruitbowl.in / ${CUSTOMER_PASSWORD}`);
  console.log(`  Customer panel   rohan@fruitbowl.in / ${CUSTOMER_PASSWORD}`);
  console.log(`  Customer panel   meera@fruitbowl.in / ${CUSTOMER_PASSWORD}`);
}

main()
  .catch((error) => {
    console.error('Seed failed:', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
