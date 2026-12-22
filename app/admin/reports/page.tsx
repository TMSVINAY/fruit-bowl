import type { Metadata } from 'next';
import Link from 'next/link';
import {
  ArrowDownToLine,
  BarChart3,
  CalendarRange,
  CircleDollarSign,
  FileSpreadsheet,
  FileText,
  PackageCheck,
  Repeat,
  TrendingUp,
} from 'lucide-react';
import { Alert, PageHeader, StatCard, StatusBadge } from '@/components/ui';
import { requireRole } from '@/lib/auth';
import { formatINR } from '@/lib/format';
import { defaultReportRange, getReportData, type ReportData } from '@/lib/reports';
import { formatDisplayDate, parseDateOnly, todayInIST } from '@/lib/scheduling';

export const metadata: Metadata = { title: 'Reports' };
export const dynamic = 'force-dynamic';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export default async function AdminReportsPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  await requireRole('ADMIN');
  const params = await searchParams;
  const defaults = defaultReportRange();
  const fromParam = params.from && DATE_RE.test(params.from) ? params.from : defaults.from;
  const toParam = params.to && DATE_RE.test(params.to) ? params.to : defaults.to;

  let data: ReportData | null = null;
  let errorMessage: string | null = null;
  try {
    data = await getReportData(fromParam, toParam);
  } catch (error) {
    errorMessage = error instanceof Error ? error.message : 'Could not build the report for this range.';
    try {
      data = await getReportData(defaults.from, defaults.to);
    } catch {
      data = null;
    }
  }

  if (!data) {
    return (
      <div className="mx-auto max-w-[1240px]">
        <PageHeader eyebrow="Reports" title="Business reports" description="Sales and delivery reports with Excel and PDF export." />
        <Alert tone="error">{errorMessage ?? 'Report data is not available right now.'}</Alert>
      </div>
    );
  }

  const fromLabel = formatDisplayDate(parseDateOnly(data.from));
  const toLabel = formatDisplayDate(parseDateOnly(data.to));
  const exportBase = `/api/admin/reports/export?from=${data.from}&to=${data.to}`;
  const today = todayInIST();
  const monthStart = `${data.to.slice(0, 7)}-01`;

  const dailyWithSales = data.dailySales.filter((point) => point.revenue > 0);
  const maxDaily = Math.max(1, ...data.dailySales.map((point) => point.revenue));
  const paymentsShown = data.payments.slice(-40).reverse();
  const deliveriesShown = data.deliveries.slice(0, 40);

  return (
    <div className="mx-auto max-w-[1340px]">
      <PageHeader
        eyebrow="Reports"
        title="Business reports"
        description={`Period: ${fromLabel} – ${toLabel} (IST). Revenue, payments, deliveries and order status, ready to export.`}
        actions={
          <>
            <a href={`${exportBase}&format=xlsx`} className="btn-primary"><FileSpreadsheet className="h-4 w-4" /> Export Excel</a>
            <a href={`${exportBase}&format=pdf`} className="btn-secondary"><FileText className="h-4 w-4" /> Export PDF</a>
          </>
        }
      />

      {errorMessage && <Alert tone="warning" className="mb-5">{errorMessage} Showing the default current-month range instead.</Alert>}

      {/* Range picker */}
      <div className="card mb-6 flex flex-col gap-4 p-4 sm:p-5 lg:flex-row lg:items-end lg:justify-between">
        <form method="GET" action="/admin/reports" className="flex flex-wrap items-end gap-3">
          <div>
            <label className="label" htmlFor="report-from">From date</label>
            <input id="report-from" type="date" name="from" defaultValue={data.from} max={today.toISOString().slice(0, 10)} className="input !w-auto" />
          </div>
          <div>
            <label className="label" htmlFor="report-to">To date</label>
            <input id="report-to" type="date" name="to" defaultValue={data.to} max={today.toISOString().slice(0, 10)} className="input !w-auto" />
          </div>
          <button type="submit" className="btn-primary"><CalendarRange className="h-4 w-4" /> Apply range</button>
        </form>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-bold text-muted">Quick ranges:</span>
          <Link href="/admin/reports" className="rounded-full bg-forest-50 px-3 py-1.5 font-bold text-forest-800 hover:bg-forest-100">This month</Link>
          <Link href={`/admin/reports?from=${monthStart}&to=${monthStart.slice(0, 8)}${monthStart.slice(8, 10)}`} className="hidden">Start</Link>
          <Link
            href={`/admin/reports?from=${data.to.slice(0, 8)}${String(Math.max(1, Number(data.to.slice(8, 10)) - 6)).padStart(2, '0')}&to=${data.to}`}
            className="rounded-full bg-forest-50 px-3 py-1.5 font-bold text-forest-800 hover:bg-forest-100"
          >
            Last 7 days
          </Link>
          <Link href={`/admin/reports?from=${monthStart}&to=${data.to}`} className="rounded-full bg-forest-50 px-3 py-1.5 font-bold text-forest-800 hover:bg-forest-100">Month to date</Link>
        </div>
      </div>

      {/* KPIs */}
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total revenue" value={formatINR(data.kpis.totalRevenue)} hint={`${data.kpis.successfulPayments} successful payment${data.kpis.successfulPayments === 1 ? '' : 's'} · avg ${formatINR(data.kpis.averageOrderValue)}`} icon={CircleDollarSign} tone="green" />
        <StatCard label="New vs renewal" value={<span className="text-[1.55rem]">{formatINR(data.kpis.newSubscriptionRevenue, { compact: true })} <span className="text-muted">/</span> {formatINR(data.kpis.renewalRevenue, { compact: true })}</span>} hint="New subscription revenue / renewal revenue." icon={Repeat} tone="gold" />
        <StatCard label="Deliveries" value={data.kpis.totalDeliveries} hint={`${data.kpis.delivered} delivered · ${data.kpis.failed} failed · ${data.kpis.inProgress} open · ${data.kpis.cancelled} cancelled`} icon={PackageCheck} tone="blue" />
        <StatCard label="Delivery success rate" value={`${data.kpis.deliverySuccessRate}%`} hint={data.kpis.delivered + data.kpis.failed > 0 ? 'Delivered ÷ (delivered + failed) in this range.' : 'No completed or failed deliveries in this range.'} icon={TrendingUp} tone={data.kpis.deliverySuccessRate >= 90 ? 'green' : 'rose'} />
      </div>

      <div className="mb-6 grid grid-cols-1 gap-4 lg:grid-cols-[1.4fr_0.6fr]">
        {/* Sales chart */}
        <section className="card min-w-0 p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="inline-flex items-center gap-2 font-display text-xl font-medium text-forest-950"><BarChart3 className="h-[18px] w-[18px] text-gold-600" /> Daily sales</h2>
              <p className="mt-0.5 text-xs text-muted">Verified payment revenue per day (IST) in the selected range.</p>
            </div>
            <span className="rounded-full bg-forest-50 px-3 py-1 text-[11px] font-extrabold text-forest-800">{data.dailySales.length} days · {dailyWithSales.length} with sales</span>
          </div>

          {dailyWithSales.length === 0 ? (
            <p className="mt-5 rounded-2xl border border-dashed border-line px-4 py-8 text-center text-sm text-muted">No verified payments were recorded in this date range.</p>
          ) : (
            <>
              <div className="mt-5 overflow-x-auto pb-2">
                <div className="flex h-48 min-w-full items-end gap-1.5">
                  {data.dailySales.map((point) => {
                    const height = point.revenue > 0 ? Math.max(4, Math.round((point.revenue / maxDaily) * 100)) : 0;
                    return (
                      <div key={point.key} className="flex min-w-[16px] flex-1 flex-col items-center justify-end gap-1.5" title={`${point.key}: ${point.payments} payment(s), ${formatINR(point.revenue)}`}>
                        {point.revenue > 0 && <span className="text-[8px] font-extrabold text-forest-700">{formatINR(point.revenue, { compact: true })}</span>}
                        <div className={`w-full rounded-t-md ${point.revenue > 0 ? 'bg-forest-700 hover:bg-forest-600' : 'bg-forest-50'}`} style={{ height: `${height}%`, minHeight: point.revenue > 0 ? 4 : 2 }} />
                        <span className="text-[8px] font-semibold text-muted">{point.key.slice(8, 10)}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
              <div className="mt-3 grid gap-2 border-t border-line pt-3 text-[11px] sm:grid-cols-3">
                <p className="text-muted">Peak day: <span className="font-extrabold text-forest-950">{formatINR(maxDaily)}</span></p>
                <p className="text-muted">Pending online payments: <span className="font-extrabold text-amber-700">{data.kpis.pendingCount} · {formatINR(data.kpis.pendingAmount)}</span></p>
                <p className="text-muted">Failed payments: <span className="font-extrabold text-red-600">{data.kpis.failedCount}</span></p>
              </div>
            </>
          )}
        </section>

        {/* Status breakdown */}
        <section className="card p-5 sm:p-6">
          <h2 className="font-display text-xl font-medium text-forest-950">Order status mix</h2>
          <p className="mt-0.5 text-xs text-muted">All orders with a delivery date in this range.</p>
          <ul className="mt-4 space-y-2.5">
            {data.statusBreakdown.map((row) => (
              <li key={row.status} className="flex items-center justify-between gap-3">
                <StatusBadge status={row.status} label={row.label} />
                <span className="text-sm font-extrabold text-forest-950">{row.count}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      {/* Weekly & monthly */}
      <div className="mb-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="card min-w-0 overflow-hidden">
          <div className="border-b border-line px-5 py-4 sm:px-6">
            <h2 className="font-display text-xl font-medium text-forest-950">Weekly sales</h2>
            <p className="mt-0.5 text-xs text-muted">Weeks start on Monday (IST).</p>
          </div>
          {data.weeklySales.length === 0 ? (
            <p className="px-6 py-8 text-center text-sm text-muted">No sales in this range.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[420px]">
                <thead className="bg-forest-50/50">
                  <tr className="border-b border-line">
                    <th className="th">Week</th>
                    <th className="th">Payments</th>
                    <th className="th text-right">Revenue</th>
                  </tr>
                </thead>
                <tbody>
                  {data.weeklySales.map((point) => (
                    <tr key={point.key} className="border-b border-line last:border-b-0">
                      <td className="td !py-3 text-xs font-bold">{point.label}</td>
                      <td className="td !py-3 text-xs">{point.payments}</td>
                      <td className="td !py-3 text-right text-sm font-extrabold">{formatINR(point.revenue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="card min-w-0 overflow-hidden">
          <div className="border-b border-line px-5 py-4 sm:px-6">
            <h2 className="font-display text-xl font-medium text-forest-950">Monthly sales</h2>
            <p className="mt-0.5 text-xs text-muted">Verified payment revenue by calendar month (IST).</p>
          </div>
          {data.monthlySales.length === 0 ? (
            <p className="px-6 py-8 text-center text-sm text-muted">No sales in this range.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[420px]">
                <thead className="bg-forest-50/50">
                  <tr className="border-b border-line">
                    <th className="th">Month</th>
                    <th className="th">Payments</th>
                    <th className="th text-right">Revenue</th>
                  </tr>
                </thead>
                <tbody>
                  {data.monthlySales.map((point) => (
                    <tr key={point.key} className="border-b border-line last:border-b-0">
                      <td className="td !py-3 text-xs font-bold">{point.label}</td>
                      <td className="td !py-3 text-xs">{point.payments}</td>
                      <td className="td !py-3 text-right text-sm font-extrabold">{formatINR(point.revenue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* Payments */}
      <section className="card mb-6 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
          <div>
            <h2 className="font-display text-xl font-medium text-forest-950">Successful payments</h2>
            <p className="mt-0.5 text-xs text-muted">{data.payments.length} payment{data.payments.length === 1 ? '' : 's'} in range{data.payments.length > 40 ? ` · showing the latest 40 · full list in Excel export` : ''}</p>
          </div>
          <a href={`${exportBase}&format=xlsx`} className="btn-secondary btn-sm"><ArrowDownToLine className="h-3.5 w-3.5" /> Download all</a>
        </div>
        {paymentsShown.length === 0 ? (
          <p className="px-6 py-8 text-center text-sm text-muted">No successful payments in this range.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px]">
              <thead className="bg-forest-50/50">
                <tr className="border-b border-line">
                  <th className="th">Date (IST)</th>
                  <th className="th">Payment no.</th>
                  <th className="th">Customer</th>
                  <th className="th">Plan</th>
                  <th className="th">Purpose</th>
                  <th className="th">Method</th>
                  <th className="th text-right">Amount</th>
                </tr>
              </thead>
              <tbody>
                {paymentsShown.map((payment) => (
                  <tr key={payment.id} className="border-b border-line last:border-b-0">
                    <td className="td !py-3 text-[11px] text-muted">{payment.dateTime}</td>
                    <td className="td !py-3 text-[11px] font-bold">{payment.paymentNumber}</td>
                    <td className="td !py-3 text-xs font-bold">{payment.customerName}</td>
                    <td className="td !py-3 text-xs">{payment.planName}</td>
                    <td className="td !py-3 text-xs">{payment.purpose}</td>
                    <td className="td !py-3 text-xs">{payment.method}</td>
                    <td className="td !py-3 text-right text-sm font-extrabold">{formatINR(payment.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Deliveries */}
      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
          <div>
            <h2 className="font-display text-xl font-medium text-forest-950">Delivery report</h2>
            <p className="mt-0.5 text-xs text-muted">{data.deliveries.length} order{data.deliveries.length === 1 ? '' : 's'} with a delivery date in range{data.deliveries.length > 40 ? ' · showing the first 40 · full list in Excel export' : ''}</p>
          </div>
          <a href={`${exportBase}&format=pdf`} className="btn-secondary btn-sm"><FileText className="h-3.5 w-3.5" /> PDF summary</a>
        </div>
        {deliveriesShown.length === 0 ? (
          <p className="px-6 py-8 text-center text-sm text-muted">No orders in this range.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px]">
              <thead className="bg-forest-50/50">
                <tr className="border-b border-line">
                  <th className="th">Date</th>
                  <th className="th">Order no.</th>
                  <th className="th">Customer</th>
                  <th className="th">Area</th>
                  <th className="th">Partner</th>
                  <th className="th">Window</th>
                  <th className="th">Status</th>
                  <th className="th">Delivered at</th>
                </tr>
              </thead>
              <tbody>
                {deliveriesShown.map((delivery) => (
                  <tr key={delivery.orderNumber} className="border-b border-line last:border-b-0">
                    <td className="td !py-3 text-xs">{delivery.date}</td>
                    <td className="td !py-3 text-[11px] font-bold">{delivery.orderNumber}</td>
                    <td className="td !py-3 text-xs font-bold">{delivery.customerName}</td>
                    <td className="td !py-3 text-xs">{delivery.area}</td>
                    <td className="td !py-3 text-xs">{delivery.partner}</td>
                    <td className="td !py-3 text-[11px]">{delivery.slot}</td>
                    <td className="td !py-3"><StatusBadge status={delivery.status} label={delivery.statusLabel} /></td>
                    <td className="td !py-3 text-[11px] text-muted">{delivery.deliveredAt}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <p className="mt-4 text-center text-[11px] text-muted">Report generated at {data.generatedAt} IST. Excel export includes Summary, Daily, Weekly, Monthly, Payment Transactions, Deliveries and Pending &amp; Failed sheets.</p>
    </div>
  );
}
