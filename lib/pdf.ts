import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage, type RGB } from 'pdf-lib';
import { reportPeriodLabel, type ReportData } from '@/lib/reports';

const FOREST: RGB = rgb(0.071, 0.208, 0.149);
const LEAF: RGB = rgb(0.169, 0.439, 0.298);
const GOLD: RGB = rgb(0.631, 0.451, 0.165);
const MUTED: RGB = rgb(0.4, 0.463, 0.427);
const LINE: RGB = rgb(0.894, 0.918, 0.898);
const SOFT: RGB = rgb(0.941, 0.969, 0.953);
const WHITE: RGB = rgb(1, 1, 1);

const A4: [number, number] = [595.28, 841.89];

function inr(value: number): string {
  return `Rs. ${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(value)}`;
}

function wrapText(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const lines: string[] = [];
  const paragraphs = String(text ?? '').split('\n');
  for (const paragraph of paragraphs) {
    const words = paragraph.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push('');
      continue;
    }
    let line = '';
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
        line = candidate;
      } else {
        if (line) lines.push(line);
        // Break a single overly long word (e.g. a payment ID) by characters.
        if (font.widthOfTextAtSize(word, size) > maxWidth) {
          let chunk = '';
          for (const char of word) {
            if (font.widthOfTextAtSize(chunk + char, size) > maxWidth) {
              lines.push(chunk);
              chunk = char;
            } else {
              chunk += char;
            }
          }
          line = chunk;
        } else {
          line = word;
        }
      }
    }
    if (line) lines.push(line);
  }
  return lines.length > 0 ? lines : [''];
}

class PdfLayout {
  doc!: PDFDocument;
  regular!: PDFFont;
  bold!: PDFFont;
  page!: PDFPage;
  y = 0;
  readonly margin = 42;
  readonly width = A4[0];
  readonly height = A4[1];

  async init(title: string, subtitle: string) {
    this.doc = await PDFDocument.create();
    this.regular = await this.doc.embedFont(StandardFonts.Helvetica);
    this.bold = await this.doc.embedFont(StandardFonts.HelveticaBold);
    this.addPage();
    this.page.drawRectangle({ x: 0, y: this.height - 92, width: this.width, height: 92, color: FOREST });
    this.page.drawText('FRUIT BOWL', { x: this.margin, y: this.height - 46, size: 20, font: this.bold, color: WHITE });
    this.page.drawText('Freshness Delivered.', { x: this.margin, y: this.height - 64, size: 9.5, font: this.regular, color: rgb(0.85, 0.76, 0.5) });
    // Right-align the title and subtitle.
    const titleWidth = this.bold.widthOfTextAtSize(title, 14);
    this.page.drawText(title, { x: this.width - this.margin - titleWidth, y: this.height - 44, size: 14, font: this.bold, color: WHITE });
    const subWidth = this.regular.widthOfTextAtSize(subtitle, 8.5);
    this.page.drawText(subtitle, { x: this.width - this.margin - subWidth, y: this.height - 61, size: 8.5, font: this.regular, color: rgb(0.85, 0.88, 0.86) });
    this.y = this.height - 118;
  }

  addPage() {
    this.page = this.doc.addPage(A4);
    this.y = this.height - 56;
  }

  ensure(height: number) {
    if (this.y - height < 48) this.addPage();
  }

  space(height: number) {
    this.y -= height;
  }

  section(title: string) {
    this.ensure(34);
    this.y -= 10;
    this.page.drawText(title, { x: this.margin, y: this.y, size: 12, font: this.bold, color: FOREST });
    const titleWidth = this.bold.widthOfTextAtSize(title, 12);
    this.page.drawLine({ start: { x: this.margin + titleWidth + 10, y: this.y + 4 }, end: { x: this.width - this.margin, y: this.y + 4 }, thickness: 0.7, color: LINE });
    this.y -= 14;
  }

  paragraph(text: string, options: { size?: number; color?: RGB; font?: 'regular' | 'bold'; gap?: number } = {}) {
    const size = options.size ?? 9.5;
    const font = options.font === 'bold' ? this.bold : this.regular;
    const lineHeight = size * 1.42;
    const lines = wrapText(text, font, size, this.width - this.margin * 2);
    for (const line of lines) {
      this.ensure(lineHeight);
      this.page.drawText(line, { x: this.margin, y: this.y, size, font, color: options.color ?? FOREST });
      this.y -= lineHeight;
    }
    this.y -= options.gap ?? 2;
  }

  table(headers: string[], rows: string[][], columnFractions: number[], options: { fontSize?: number; alignRight?: number[]; emptyText?: string } = {}) {
    const fontSize = options.fontSize ?? 8.3;
    const lineHeight = fontSize * 1.32;
    const padX = 5;
    const padY = 5;
    const contentWidth = this.width - this.margin * 2;
    const widths = columnFractions.map((fraction) => fraction * contentWidth);
    const alignRight = new Set(options.alignRight ?? []);

    const drawRow = (cells: string[], isHeader: boolean, zebra: boolean) => {
      const wrapped = cells.map((cell, i) => wrapText(cell, isHeader ? this.bold : this.regular, fontSize, widths[i] - padX * 2));
      const maxLines = Math.max(1, ...wrapped.map((lines) => lines.length));
      const rowHeight = maxLines * lineHeight + padY * 2;
      this.ensure(rowHeight + 2);
      const top = this.y;
      if (isHeader) {
        this.page.drawRectangle({ x: this.margin, y: top - rowHeight, width: contentWidth, height: rowHeight, color: FOREST });
      } else if (zebra) {
        this.page.drawRectangle({ x: this.margin, y: top - rowHeight, width: contentWidth, height: rowHeight, color: SOFT });
      }
      let x = this.margin;
      wrapped.forEach((lines, i) => {
        const font = isHeader ? this.bold : this.regular;
        const color = isHeader ? WHITE : FOREST;
        lines.forEach((line, lineIndex) => {
          const textWidth = font.widthOfTextAtSize(line, fontSize);
          const textX = alignRight.has(i) ? x + widths[i] - padX - textWidth : x + padX;
          this.page.drawText(line, { x: textX, y: top - padY - fontSize - lineIndex * lineHeight, size: fontSize, font, color });
        });
        x += widths[i];
      });
      if (!isHeader) {
        this.page.drawLine({ start: { x: this.margin, y: top - rowHeight }, end: { x: this.width - this.margin, y: top - rowHeight }, thickness: 0.5, color: LINE });
      }
      this.y = top - rowHeight;
    };

    drawRow(headers, true, false);
    if (rows.length === 0) {
      drawRow([options.emptyText ?? 'No records in this period.', ...headers.slice(1).map(() => '')], false, false);
    } else {
      rows.forEach((row, index) => drawRow(row, false, index % 2 === 1));
    }
    this.y -= 2;
  }

  async save(): Promise<Buffer> {
    const pages = this.doc.getPages();
    pages.forEach((page, index) => {
      page.drawLine({ start: { x: this.margin, y: 34 }, end: { x: this.width - this.margin, y: 34 }, thickness: 0.5, color: LINE });
      page.drawText('FRUIT BOWL · Freshness Delivered.', { x: this.margin, y: 21, size: 7.5, font: this.regular, color: MUTED });
      const pageLabel = `Page ${index + 1} of ${pages.length}`;
      const w = this.regular.widthOfTextAtSize(pageLabel, 7.5);
      page.drawText(pageLabel, { x: this.width - this.margin - w, y: 21, size: 7.5, font: this.regular, color: MUTED });
    });
    const bytes = await this.doc.save();
    return Buffer.from(bytes);
  }
}

export async function buildReportPdf(data: ReportData): Promise<Buffer> {
  const pdf = new PdfLayout();
  await pdf.init('Business Report', `Period: ${reportPeriodLabel(data)} · Generated: ${data.generatedAt} IST`);
  const k = data.kpis;

  pdf.section('Executive summary');
  pdf.table(
    ['Metric', 'Value'],
    [
      ['Total revenue (paid)', inr(k.totalRevenue)],
      ['New subscription revenue', inr(k.newSubscriptionRevenue)],
      ['Renewal revenue', inr(k.renewalRevenue)],
      ['Successful payments', `${k.successfulPayments} · average ${inr(k.averageOrderValue)}`],
      ['Pending payments', `${k.pendingCount} · ${inr(k.pendingAmount)} outstanding`],
      ['Failed payment attempts', String(k.failedCount)],
      ['Deliveries', `${k.totalDeliveries} total · ${k.delivered} delivered · ${k.failed} failed · ${k.inProgress} in progress · ${k.cancelled} cancelled`],
      ['Delivery success rate', `${k.deliverySuccessRate}% of completed attempts`],
    ],
    [0.36, 0.64],
  );

  pdf.section('Daily sales');
  pdf.table(
    ['Date', 'Payments', 'Revenue'],
    data.dailySales.filter((p) => p.payments > 0 || p.revenue > 0).map((p) => [p.key, String(p.payments), inr(p.revenue)]),
    [0.42, 0.22, 0.36],
    { alignRight: [1, 2], emptyText: 'No sales in this period.' },
  );

  pdf.section('Weekly sales (Monday–Sunday, IST)');
  pdf.table(
    ['Week', 'Payments', 'Revenue'],
    data.weeklySales.map((p) => [p.label, String(p.payments), inr(p.revenue)]),
    [0.52, 0.18, 0.3],
    { alignRight: [1, 2], emptyText: 'No weekly sales in this period.' },
  );

  pdf.section('Monthly sales');
  pdf.table(
    ['Month', 'Payments', 'Revenue'],
    data.monthlySales.map((p) => [p.label, String(p.payments), inr(p.revenue)]),
    [0.52, 0.18, 0.3],
    { alignRight: [1, 2], emptyText: 'No monthly sales in this period.' },
  );

  pdf.section('Delivery report');
  pdf.table(
    ['Status', 'Orders'],
    data.statusBreakdown.map((row) => [row.label, String(row.count)]),
    [0.7, 0.3],
    { alignRight: [1] },
  );
  pdf.table(
    ['Order', 'Date', 'Customer', 'Area', 'Partner', 'Status'],
    data.deliveries.slice(0, 120).map((d) => [d.orderNumber, d.date, d.customerName, d.area, d.partner, d.statusLabel]),
    [0.19, 0.1, 0.18, 0.15, 0.19, 0.19],
    { fontSize: 7.2, emptyText: 'No deliveries in this period.' },
  );
  if (data.deliveries.length > 120) {
    pdf.paragraph(`Showing the first 120 of ${data.deliveries.length} deliveries. The Excel export contains every row.`, { size: 8, color: MUTED });
  }

  pdf.section('Pending & failed payments');
  pdf.table(
    ['Created (IST)', 'Payment No.', 'Customer', 'Status', 'Amount'],
    data.pendingPayments.slice(0, 80).map((p) => [p.dateTime, p.paymentNumber, p.customerName, p.status, inr(p.amount)]),
    [0.24, 0.27, 0.23, 0.12, 0.14],
    { fontSize: 7.4, alignRight: [4], emptyText: 'No pending or failed payments in this period.' },
  );
  if (data.pendingPayments.length > 80) {
    pdf.paragraph(`Showing the first 80 of ${data.pendingPayments.length} pending/failed payments. The Excel export contains every row.`, { size: 8, color: MUTED });
  }

  return pdf.save();
}

export type ReceiptPdfInput = {
  receiptNumber: string;
  paymentNumber: string;
  paidAt: string;
  customerName: string;
  customerEmail: string | null;
  customerMobile: string;
  amount: number;
  method: string;
  planName: string;
  purpose: string;
  subscriptionNumber: string | null;
  razorpayPaymentId: string | null;
  notes?: string | null;
};

export async function buildReceiptPdf(input: ReceiptPdfInput): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const page = doc.addPage(A4);
  const { width, height } = page.getSize();
  const margin = 48;
  const contentWidth = width - margin * 2;

  page.drawRectangle({ x: 0, y: height - 150, width, height: 150, color: FOREST });
  page.drawText('FRUIT BOWL', { x: margin, y: height - 68, size: 26, font: bold, color: WHITE });
  page.drawText('Freshness Delivered.', { x: margin, y: height - 88, size: 10.5, font: regular, color: rgb(0.85, 0.76, 0.5) });
  page.drawText('PAYMENT RECEIPT', { x: margin, y: height - 126, size: 12, font: bold, color: WHITE });
  const receiptLabel = input.receiptNumber;
  page.drawText(receiptLabel, { x: width - margin - regular.widthOfTextAtSize(receiptLabel, 9.5), y: height - 125, size: 9.5, font: regular, color: rgb(0.85, 0.88, 0.86) });

  let y = height - 186;
  const drawField = (label: string, value: string, x: number, fieldY: number, maxWidth: number) => {
    page.drawText(label.toUpperCase(), { x, y: fieldY, size: 7.5, font: bold, color: MUTED });
    const lines = wrapText(value, regular, 10, maxWidth);
    lines.slice(0, 2).forEach((line, index) => {
      page.drawText(line, { x, y: fieldY - 16 - index * 13, size: 10, font: regular, color: FOREST });
    });
  };

  drawField('Billed to', input.customerName, margin, y, contentWidth / 2 - 12);
  drawField('Receipt number', input.receiptNumber, margin + contentWidth / 2, y, contentWidth / 2);
  y -= 46;
  drawField('Email', input.customerEmail || 'Not provided', margin, y, contentWidth / 2 - 12);
  drawField('Payment reference', input.paymentNumber, margin + contentWidth / 2, y, contentWidth / 2);
  y -= 46;
  drawField('Mobile', `+91 ${input.customerMobile}`, margin, y, contentWidth / 2 - 12);
  drawField('Paid on (IST)', input.paidAt, margin + contentWidth / 2, y, contentWidth / 2);

  y -= 34;
  page.drawLine({ start: { x: margin, y }, end: { x: width - margin, y }, thickness: 0.8, color: LINE });

  y -= 30;
  page.drawText('PAYMENT DETAILS', { x: margin, y, size: 9, font: bold, color: FOREST });
  y -= 24;
  const rows: Array<[string, string]> = [
    ['Plan', input.planName],
    ['Description', input.purpose],
    ['Subscription number', input.subscriptionNumber || '—'],
    ['Payment method', input.method],
    ['Razorpay payment ID', input.razorpayPaymentId || '—'],
  ];
  for (const [label, value] of rows) {
    page.drawText(label, { x: margin, y, size: 10, font: regular, color: MUTED });
    const valueWidth = bold.widthOfTextAtSize(value, 10);
    page.drawText(value, { x: width - margin - valueWidth, y, size: 10, font: bold, color: FOREST });
    y -= 15;
    page.drawLine({ start: { x: margin, y: y + 5 }, end: { x: width - margin, y: y + 5 }, thickness: 0.4, color: LINE });
    y -= 14;
  }

  y -= 12;
  page.drawRectangle({ x: margin, y: y - 74, width: contentWidth, height: 74, color: SOFT, borderColor: rgb(0.78, 0.88, 0.81), borderWidth: 0.8 });
  page.drawText('AMOUNT PAID', { x: margin + 18, y: y - 27, size: 9, font: bold, color: MUTED });
  const amountText = inr(input.amount);
  page.drawText(amountText, { x: width - margin - 18 - bold.widthOfTextAtSize(amountText, 24), y: y - 45, size: 24, font: bold, color: FOREST });
  page.drawText('PAID IN FULL', { x: margin + 18, y: y - 56, size: 8, font: bold, color: LEAF });
  y -= 100;

  if (input.notes) {
    page.drawText('Note', { x: margin, y, size: 9, font: bold, color: FOREST });
    y -= 14;
    for (const line of wrapText(input.notes, regular, 9, contentWidth).slice(0, 3)) {
      page.drawText(line, { x: margin, y, size: 9, font: regular, color: MUTED });
      y -= 12;
    }
  }

  page.drawText('Thank you for choosing Fruit Bowl.', { x: margin, y: 84, size: 12, font: bold, color: FOREST });
  page.drawText('This is a computer-generated receipt and does not require a signature.', { x: margin, y: 68, size: 8.5, font: regular, color: MUTED });
  page.drawText('Questions? hello@fruitbowl.in · +91 90000 00000', { x: margin, y: 54, size: 8.5, font: regular, color: MUTED });
  page.drawText('FRUIT BOWL · Freshness Delivered.', { x: margin, y: 30, size: 7.5, font: regular, color: GOLD });

  const bytes = await doc.save();
  return Buffer.from(bytes);
}
