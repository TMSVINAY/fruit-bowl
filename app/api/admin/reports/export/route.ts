import { ApiError, handleApiError } from '@/lib/api';
import { requireApiUser } from '@/lib/auth';
import { buildReportPdf } from '@/lib/pdf';
import { buildReportWorkbook, defaultReportRange, getReportData } from '@/lib/reports';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/admin/reports/export?format=xlsx|pdf&from=YYYY-MM-DD&to=YYYY-MM-DD
 * Admin only. Streams a fully generated report workbook or PDF.
 */
export async function GET(request: Request) {
  try {
    await requireApiUser(['ADMIN']);
    const url = new URL(request.url);
    const format = (url.searchParams.get('format') ?? 'xlsx').toLowerCase();
    if (format !== 'xlsx' && format !== 'pdf') throw new ApiError(422, 'Choose xlsx or pdf format.');

    const defaults = defaultReportRange();
    const from = url.searchParams.get('from') || defaults.from;
    const to = url.searchParams.get('to') || defaults.to;
    const data = await getReportData(from, to);

    const baseName = `fruit-bowl-report_${from}_to_${to}`;
    if (format === 'xlsx') {
      const buffer = await buildReportWorkbook(data);
      return new Response(new Uint8Array(buffer), {
        status: 200,
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': `attachment; filename="${baseName}.xlsx"`,
          'Cache-Control': 'no-store',
        },
      });
    }

    const buffer = await buildReportPdf(data);
    return new Response(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${baseName}.pdf"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
