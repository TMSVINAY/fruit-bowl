import ExcelJS from 'exceljs';
import { prisma } from '@/lib/db';
import { ApiError } from '@/lib/api';
import {
  PAYMENT_METHOD_LABEL,
  PAYMENT_STATUS_LABEL,
  ORDER_STATUS_LABEL,
  DELIVERY_WINDOWS,
} from '@/lib/constants';
import {
  addDays,
  eachDate,
  formatDateOnly,
  formatDisplayDate,
  formatDateTimeIST,
  getWeekStart,
  parseDateOnly,
  todayInIST,
} from '@/lib/scheduling';
import { BRAND } from '@/lib/constants';

export type ReportPayment = {
  id: string;
  paymentNumber: string;
  receiptNumber: string;
  date: string;
  dateTime: string;
  customerName: string;
  customerEmail: string;
  planName: string;
  purpose: string;
  method: string;
  status: string;
  amount: number;
  razorpayPaymentId: string;
};

export type ReportDelivery = {
  orderNumber: string;
  date: string;
  customerName: string;
  area: string;
  partner: string;
  status: string;
  statusLabel: string;
  slot: string;
  deliveredAt: string;
  items: number;
};

export type SalesPoint = { key: string; label: string; payments: number; revenue: number };

export type ReportData = {
  from: string;
  to: string;
  generatedAt: string;
  kpis: {
    totalRevenue: number;
    newSubscriptionRevenue: number;
    renewalRevenue: number;
    successfulPayments: number;
    pendingAmount: number;
    pendingCount: number;
    failedCount: number;
    totalDeliveries: number;
    delivered: number;
    failed: number;
    inProgress: number;
    cancelled: number;
    deliverySuccessRate: number;
    averageOrderValue: number;
  };
  dailySales: SalesPoint[];
  weeklySales: SalesPoint[];
  monthlySales: SalesPoint[];
  payments: ReportPayment[];
  deliveries: ReportDelivery[];
  pendingPayments: ReportPayment[];
  statusBreakdown: Array<{ status: string; label: string; count: number }>;
};

function istDateKey(timestamp: Date): string {
  return formatDateOnly(todayInIST(timestamp));
}

function labelPeriod(from: string, to: string): string {
  const a = parseDateOnly(from);
  const b = parseDateOnly(to);
  return `${formatDisplayDate(a)} – ${formatDisplayDate(b)}`;
}

export function defaultReportRange(): { from: string; to: string } {
  const today = todayInIST();
  const first = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));
  return { from: formatDateOnly(first), to: formatDateOnly(today) };
}

export function reportPeriodLabel(data: Pick<ReportData, 'from' | 'to'>): string {
  return labelPeriod(data.from, data.to);
}

export async function getReportData(fromInput: string, toInput: string): Promise<ReportData> {
  let from: Date;
  let to: Date;
  try {
    from = parseDateOnly(fromInput);
    to = parseDateOnly(toInput);
  } catch {
    throw new ApiError(422, 'Use valid YYYY-MM-DD dates for the report range.');
  }
  if (from.getTime() > to.getTime()) throw new ApiError(422, 'Report start date must be on or before the end date.');
  const spanDays = eachDate(from, to).length;
  if (spanDays > 366) throw new ApiError(422, 'Report range can be at most 366 days.');

  const startUtc = new Date(`${fromInput}T00:00:00.000+05:30`);
  const endUtc = new Date(`${formatDateOnly(addDays(to, 1))}T00:00:00.000+05:30`);

  const [successPayments, otherPayments, orders] = await Promise.all([
    prisma.payment.findMany({
      where: { status: 'SUCCESS', createdAt: { gte: startUtc, lt: endUtc } },
      include: {
        user: { select: { name: true, email: true } },
        plan: { select: { name: true } },
        subscription: { include: { plan: { select: { name: true } } } },
      },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.payment.findMany({
      where: { status: { in: ['CREATED', 'PENDING', 'FAILED'] }, createdAt: { gte: startUtc, lt: endUtc } },
      include: {
        user: { select: { name: true, email: true } },
        plan: { select: { name: true } },
        subscription: { include: { plan: { select: { name: true } } } },
      },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.order.findMany({
      where: { deliveryDate: { gte: from, lte: to } },
      include: {
        assignment: { include: { deliveryBoy: { include: { user: { select: { name: true } } } } } },
        _count: { select: { items: true } },
      },
      orderBy: [{ deliveryDate: 'asc' }, { createdAt: 'asc' }],
    }),
  ]);

  const mapPayment = (payment: (typeof successPayments)[number] | (typeof otherPayments)[number]): ReportPayment => ({
    id: payment.id,
    paymentNumber: payment.paymentNumber,
    receiptNumber: payment.receiptNumber,
    date: istDateKey(payment.createdAt),
    dateTime: formatDateTimeIST(payment.createdAt),
    customerName: payment.user.name,
    customerEmail: payment.user.email ?? '—',
    planName: payment.plan?.name ?? payment.subscription?.plan.name ?? '—',
    purpose: payment.purpose === 'RENEWAL' ? 'Renewal' : 'New subscription',
    method: PAYMENT_METHOD_LABEL[payment.method ?? ''] ?? payment.method ?? '—',
    status: PAYMENT_STATUS_LABEL[payment.status] ?? payment.status,
    amount: Number(payment.amount),
    razorpayPaymentId: payment.razorpayPaymentId ?? '—',
  });

  const payments = successPayments.map(mapPayment);
  const pendingPayments = otherPayments.map(mapPayment);

  const dayMap = new Map<string, { payments: number; revenue: number }>();
  for (const point of eachDate(from, to)) dayMap.set(formatDateOnly(point), { payments: 0, revenue: 0 });
  const weekMap = new Map<string, { payments: number; revenue: number }>();
  const monthMap = new Map<string, { payments: number; revenue: number }>();

  let newSubscriptionRevenue = 0;
  let renewalRevenue = 0;

  for (const payment of successPayments) {
    const amount = Number(payment.amount);
    if (payment.purpose === 'RENEWAL') renewalRevenue += amount;
    else newSubscriptionRevenue += amount;

    const dayKey = istDateKey(payment.createdAt);
    const day = dayMap.get(dayKey) ?? { payments: 0, revenue: 0 };
    day.payments += 1;
    day.revenue += amount;
    dayMap.set(dayKey, day);

    const weekKey = formatDateOnly(getWeekStart(parseDateOnly(dayKey)));
    const week = weekMap.get(weekKey) ?? { payments: 0, revenue: 0 };
    week.payments += 1;
    week.revenue += amount;
    weekMap.set(weekKey, week);

    const monthKey = dayKey.slice(0, 7);
    const month = monthMap.get(monthKey) ?? { payments: 0, revenue: 0 };
    month.payments += 1;
    month.revenue += amount;
    monthMap.set(monthKey, month);
  }

  const dailySales: SalesPoint[] = Array.from(dayMap.entries()).map(([key, value]) => ({
    key,
    label: formatDisplayDate(parseDateOnly(key), { weekday: 'short' }),
    ...value,
  }));
  const weeklySales: SalesPoint[] = Array.from(weekMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => ({
      key,
      label: `${formatDisplayDate(parseDateOnly(key))} – ${formatDisplayDate(addDays(parseDateOnly(key), 6))}`,
      ...value,
    }));
  const monthlySales: SalesPoint[] = Array.from(monthMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => ({
      key,
      label: new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(parseDateOnly(`${key}-01`)),
      ...value,
    }));

  const deliveries: ReportDelivery[] = orders.map((order) => ({
    orderNumber: order.orderNumber,
    date: formatDateOnly(order.deliveryDate),
    customerName: order.customerName,
    area: order.area,
    partner: order.assignment?.deliveryBoy.user.name ?? 'Unassigned',
    status: order.status,
    statusLabel: ORDER_STATUS_LABEL[order.status] ?? order.status,
    slot: DELIVERY_WINDOWS[order.deliverySlot] ?? order.deliverySlot,
    deliveredAt: order.deliveredAt ? formatDateTimeIST(order.deliveredAt) : '—',
    items: order._count.items,
  }));

  const statusOrder = ['PENDING', 'ASSIGNED', 'ACCEPTED', 'PICKED_UP', 'OUT_FOR_DELIVERY', 'DELIVERED', 'FAILED', 'CANCELLED'];
  const statusBreakdown = statusOrder.map((status) => ({
    status,
    label: ORDER_STATUS_LABEL[status] ?? status,
    count: orders.filter((order) => order.status === status).length,
  }));

  const delivered = orders.filter((order) => order.status === 'DELIVERED').length;
  const failed = orders.filter((order) => order.status === 'FAILED').length;
  const inProgress = orders.filter((order) => ['PENDING', 'ASSIGNED', 'ACCEPTED', 'PICKED_UP', 'OUT_FOR_DELIVERY'].includes(order.status)).length;
  const cancelled = orders.filter((order) => order.status === 'CANCELLED').length;
  const completedOrFailed = delivered + failed;
  const totalRevenue = newSubscriptionRevenue + renewalRevenue;
  const pendingOnly = otherPayments.filter((payment) => payment.status === 'PENDING' || payment.status === 'CREATED');

  return {
    from: fromInput,
    to: toInput,
    generatedAt: formatDateTimeIST(new Date()),
    kpis: {
      totalRevenue,
      newSubscriptionRevenue,
      renewalRevenue,
      successfulPayments: payments.length,
      pendingAmount: pendingOnly.reduce((sum, payment) => sum + Number(payment.amount), 0),
      pendingCount: pendingOnly.length,
      failedCount: otherPayments.filter((payment) => payment.status === 'FAILED').length,
      totalDeliveries: orders.length,
      delivered,
      failed,
      inProgress,
      cancelled,
      deliverySuccessRate: completedOrFailed > 0 ? Math.round((delivered / completedOrFailed) * 100) : 0,
      averageOrderValue: payments.length > 0 ? Math.round(totalRevenue / payments.length) : 0,
    },
    dailySales,
    weeklySales,
    monthlySales,
    payments,
    deliveries,
    pendingPayments,
    statusBreakdown,
  };
}

// ---------------------------------------------------------------------------
// Excel export
// ---------------------------------------------------------------------------
const HEADER_FILL = 'FF123526';
const SOFT_FILL = 'FFEAF3ED';
const GOLD_FONT = 'FFA1742A';

function styleHeader(row: ExcelJS.Row) {
  row.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEADER_FILL } };
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
    cell.alignment = { vertical: 'middle' };
  });
  row.height = 22;
}

function addTitle(sheet: ExcelJS.Worksheet, title: string, subtitle: string, columns: number) {
  sheet.mergeCells(1, 1, 1, columns);
  const titleCell = sheet.getCell(1, 1);
  titleCell.value = `FRUIT BOWL — ${title}`;
  titleCell.font = { bold: true, size: 16, color: { argb: HEADER_FILL } };
  sheet.getRow(1).height = 26;

  sheet.mergeCells(2, 1, 2, columns);
  const subtitleCell = sheet.getCell(2, 1);
  subtitleCell.value = subtitle;
  subtitleCell.font = { size: 10, color: { argb: 'FF66766D' } };
  sheet.getRow(2).height = 18;
}

function addTable(sheet: ExcelJS.Worksheet, startRow: number, headers: string[], rows: Array<Array<string | number>>, widths: number[]) {
  let rowNumber = startRow;
  const headerRow = sheet.getRow(rowNumber);
  headers.forEach((header, index) => {
    headerRow.getCell(index + 1).value = header;
  });
  styleHeader(headerRow);
  rowNumber++;

  rows.forEach((values, rowIndex) => {
    const row = sheet.getRow(rowNumber);
    values.forEach((value, colIndex) => {
      row.getCell(colIndex + 1).value = value;
    });
    row.eachCell((cell, colIndex) => {
      cell.border = { bottom: { style: 'thin', color: { argb: 'FFE4EAE5' } } };
      if (typeof cell.value === 'number' && colIndex > 0 && !['Payments', 'Orders'].includes(headers[colIndex - 1] ?? '')) {
        cell.numFmt = '#,##0.00';
      }
      if (rowIndex % 2 === 1) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: SOFT_FILL } };
    });
    rowNumber++;
  });

  widths.forEach((width, index) => {
    sheet.getColumn(index + 1).width = width;
  });
  return rowNumber;
}

export async function buildReportWorkbook(data: ReportData): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Fruit Bowl';
  workbook.created = new Date();
  workbook.title = `Fruit Bowl Report ${data.from} to ${data.to}`;

  // Summary
  const summary = workbook.addWorksheet('Summary');
  addTitle(summary, 'Business Report', `Period: ${labelPeriod(data.from, data.to)} · Generated: ${data.generatedAt} IST`, 3);
  addTable(
    summary,
    4,
    ['Metric', 'Value'],
    [
      ['Total revenue', data.kpis.totalRevenue],
      ['New subscription revenue', data.kpis.newSubscriptionRevenue],
      ['Renewal revenue', data.kpis.renewalRevenue],
      ['Successful payments', data.kpis.successfulPayments],
      ['Average payment value', data.kpis.averageOrderValue],
      ['Pending payment amount', data.kpis.pendingAmount],
      ['Pending payments', data.kpis.pendingCount],
      ['Failed payments', data.kpis.failedCount],
      ['Total deliveries', data.kpis.totalDeliveries],
      ['Delivered', data.kpis.delivered],
      ['Failed deliveries', data.kpis.failed],
      ['In progress', data.kpis.inProgress],
      ['Cancelled', data.kpis.cancelled],
      ['Delivery success rate (%)', data.kpis.deliverySuccessRate],
    ],
    [36, 20],
  );
  summary.getColumn(3).width = 4;

  // Daily
  const daily = workbook.addWorksheet('Daily Sales');
  addTitle(daily, 'Daily Sales', `Period: ${labelPeriod(data.from, data.to)}`, 3);
  addTable(daily, 4, ['Date', 'Payments', 'Revenue (INR)'], data.dailySales.map((point) => [point.key, point.payments, point.revenue]), [18, 14, 20]);

  // Weekly
  const weekly = workbook.addWorksheet('Weekly Sales');
  addTitle(weekly, 'Weekly Sales', `Weeks start on Monday (IST). Period: ${labelPeriod(data.from, data.to)}`, 3);
  addTable(weekly, 4, ['Week', 'Payments', 'Revenue (INR)'], data.weeklySales.map((point) => [point.label, point.payments, point.revenue]), [34, 14, 20]);

  // Monthly
  const monthly = workbook.addWorksheet('Monthly Sales');
  addTitle(monthly, 'Monthly Sales', `Period: ${labelPeriod(data.from, data.to)}`, 3);
  addTable(monthly, 4, ['Month', 'Payments', 'Revenue (INR)'], data.monthlySales.map((point) => [point.label, point.payments, point.revenue]), [24, 14, 20]);

  // Transactions
  const tx = workbook.addWorksheet('Payment Transactions');
  addTitle(tx, 'Successful Payments', `Period: ${labelPeriod(data.from, data.to)}`, 9);
  addTable(
    tx,
    4,
    ['Date (IST)', 'Payment No.', 'Receipt No.', 'Customer', 'Plan', 'Purpose', 'Method', 'Status', 'Amount (INR)'],
    data.payments.map((payment) => [
      payment.dateTime,
      payment.paymentNumber,
      payment.receiptNumber,
      payment.customerName,
      payment.planName,
      payment.purpose,
      payment.method,
      payment.status,
      payment.amount,
    ]),
    [22, 24, 24, 22, 22, 16, 16, 12, 16],
  );

  // Deliveries
  const deliveries = workbook.addWorksheet('Deliveries');
  addTitle(deliveries, 'Delivery Report', `Period: ${labelPeriod(data.from, data.to)}`, 8);
  addTable(
    deliveries,
    4,
    ['Date', 'Order No.', 'Customer', 'Area', 'Delivery Partner', 'Delivery Window', 'Status', 'Delivered At (IST)'],
    data.deliveries.map((delivery) => [
      delivery.date,
      delivery.orderNumber,
      delivery.customerName,
      delivery.area,
      delivery.partner,
      delivery.slot,
      delivery.statusLabel,
      delivery.deliveredAt,
    ]),
    [13, 22, 22, 18, 22, 20, 18, 22],
  );

  // Pending / failed
  const pending = workbook.addWorksheet('Pending & Failed');
  addTitle(pending, 'Pending & Failed Payments', `Period: ${labelPeriod(data.from, data.to)}`, 8);
  addTable(
    pending,
    4,
    ['Created (IST)', 'Payment No.', 'Customer', 'Plan', 'Purpose', 'Method', 'Status', 'Amount (INR)'],
    data.pendingPayments.map((payment) => [
      payment.dateTime,
      payment.paymentNumber,
      payment.customerName,
      payment.planName,
      payment.purpose,
      payment.method,
      payment.status,
      payment.amount,
    ]),
    [22, 24, 22, 22, 16, 16, 14, 16],
  );

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

export const REPORT_BRAND = BRAND;
