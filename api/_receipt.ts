// Receipt / invoice PDF for an order, laid out like the shop's existing receipts:
// logo + business header, title with number/date and a Code 128 barcode, bill-to box, item table
// (line totals include their share of tax), PAID stamp, and Subtotal / Discount / Shipping /
// Stripe fee / GST / PST / QST / HST / TOTAL. Paid orders are a RECEIPT; unpaid ones an INVOICE.
import { PDFDocument, PDFFont, PDFPage, StandardFonts, degrees, rgb, type RGB } from 'pdf-lib';
import { supabase } from './_supabase.js';
import { LOGO_PNG_BASE64 } from './_logo.js';
import { TAX_COLUMNS, orderTaxes, type TaxAmounts, type TaxRates } from './_checkout.js';

// ── data ─────────────────────────────────────────────────────────────────────

export interface ReceiptOrder {
  orderNumber: string;
  status: string;
  paymentStatus: string;
  paymentMethod: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string | null;
  company: string | null;
  shippingAddress: { line1: string; line2?: string; city: string; region: string; postalCode: string; country: string };
  subtotalCents: number;
  shippingCents: number;
  stripeFeeCents: number;
  taxCents: number;
  totalCents: number;
  taxes: TaxAmounts;
  taxRates: TaxRates | null;
  createdAt: string;
  paidAt: string | null;
  cancelledAt: string | null;
  items: { sku: string; name: string; options: { name: string; value: string }[]; unitPriceCents: number; quantity: number; lineTotalCents: number }[];
}

export interface ReceiptBusiness {
  name: string;
  addressLines: string[];
  email: string | null;
  phone: string | null;
  website: string | null;
  gstNumber: string | null;
  qstNumber: string | null;
  paymentInstructions: string | null;
}

/**
 * Loads an order for its receipt. With `customerId`, only that customer's own order (else null).
 */
export async function getReceiptOrder(id: string, customerId?: string): Promise<ReceiptOrder | null> {
  let req = supabase
    .from('orders')
    .select(
      `order_number, status, payment_status, payment_method, customer_name, customer_email, customer_phone, company,
       shipping_address, subtotal_cents, shipping_cents, stripe_fee_cents, tax_cents, ${TAX_COLUMNS}, total_cents, created_at, paid_at, cancelled_at,
       items:order_items(sku, name, options, unit_price_cents, quantity, line_total_cents)`,
    )
    .eq('id', id);
  if (customerId) req = req.eq('customer_id', customerId);
  const { data: o, error } = await req.maybeSingle();
  if (error) throw error;
  if (!o) return null;
  return {
    orderNumber: o.order_number,
    status: o.status,
    paymentStatus: o.payment_status,
    paymentMethod: o.payment_method,
    customerName: o.customer_name,
    customerEmail: o.customer_email,
    customerPhone: o.customer_phone ?? null,
    company: o.company ?? null,
    shippingAddress: o.shipping_address,
    subtotalCents: o.subtotal_cents,
    shippingCents: o.shipping_cents,
    stripeFeeCents: o.stripe_fee_cents,
    taxCents: o.tax_cents,
    totalCents: o.total_cents,
    ...orderTaxes(o),
    createdAt: o.created_at,
    paidAt: o.paid_at ?? null,
    cancelledAt: o.cancelled_at ?? null,
    items: ((o.items ?? []) as Record<string, unknown>[]).map((i) => ({
      sku: i['sku'] as string,
      name: i['name'] as string,
      options: (i['options'] as { name: string; value: string }[]) ?? [],
      unitPriceCents: i['unit_price_cents'] as number,
      quantity: i['quantity'] as number,
      lineTotalCents: i['line_total_cents'] as number,
    })),
  };
}

export async function getReceiptBusiness(): Promise<ReceiptBusiness> {
  const { data: s, error } = await supabase
    .from('store_settings')
    .select('store_name, support_email, payment_instructions, business_address, business_email, business_phone, business_website, gst_number, qst_number')
    .maybeSingle();
  if (error) throw error;
  return {
    name: s?.store_name || 'TechBridge Studio',
    addressLines: ((s?.business_address as string | null) ?? '').split('\n').map((l) => l.trim()).filter(Boolean),
    email: s?.business_email || s?.support_email || null,
    phone: s?.business_phone || null,
    website: s?.business_website || null,
    gstNumber: s?.gst_number || null,
    qstNumber: s?.qst_number || null,
    paymentInstructions: s?.payment_instructions || null,
  };
}

/** e.g. TechBridge-receipt-BRN-18750-2026-0086.pdf */
export function receiptFileName(o: ReceiptOrder): string {
  return `TechBridge-${isPaid(o) ? 'receipt' : 'invoice'}-${o.orderNumber.replace(/[^A-Za-z0-9-]/g, '')}.pdf`;
}

const isPaid = (o: ReceiptOrder) => o.paymentStatus === 'paid' || o.paymentStatus === 'refunded';

// ── helpers ──────────────────────────────────────────────────────────────────

const PAYMENT_LABELS: Record<string, string> = {
  stripe: 'Stripe',
  interac_etransfer: 'Interac e-Transfer',
  bank_transfer: 'Bank transfer',
  cash_on_delivery: 'Cash on delivery',
};
const PROVINCES: Record<string, string> = {
  AB: 'Alberta', BC: 'British Columbia', MB: 'Manitoba', NB: 'New Brunswick', NL: 'Newfoundland and Labrador',
  NS: 'Nova Scotia', NT: 'Northwest Territories', NU: 'Nunavut', ON: 'Ontario', PE: 'Prince Edward Island',
  QC: 'Quebec', SK: 'Saskatchewan', YT: 'Yukon',
};

/** $1,234.56 (CAD, en-CA). */
export function money(cents: number): string {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  const dollars = Math.floor(abs / 100).toLocaleString('en-CA');
  return `${sign}$${dollars}.${String(abs % 100).padStart(2, '0')}`;
}

/** 2026-11-25 15:49 in the shop's time zone (Montreal), like the existing receipts. */
export function shopDateTime(iso: string, withTime = true): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Toronto',
      year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    })
      .formatToParts(new Date(iso))
      .map((p) => [p.type, p.value]),
  );
  const date = `${parts['year']}-${parts['month']}-${parts['day']}`;
  return withTime ? `${date} ${parts['hour']}:${parts['minute']}` : date;
}

/**
 * Each line's total including its share of the order's tax, so the Total column adds up to the
 * order total to the cent (largest-remainder split of the tax across the lines and shipping).
 */
export function taxInclusiveTotals(bases: number[], taxCents: number): number[] {
  const sum = bases.reduce((a, b) => a + b, 0);
  if (!sum || !taxCents) return [...bases];
  const exact = bases.map((b) => (taxCents * b) / sum);
  const shares = exact.map(Math.floor);
  let left = taxCents - shares.reduce((a, b) => a + b, 0);
  const order = exact.map((e, i) => [e - Math.floor(e), i] as const).sort((a, b) => b[0] - a[0]);
  for (const [, i] of order) {
    if (left <= 0) break;
    shares[i]! += 1;
    left -= 1;
  }
  return bases.map((b, i) => b + shares[i]!);
}

// Standard PDF fonts only cover WinAnsi; swap anything else for a close character or "?".
const WIN_ANSI_EXTRA = new Set('€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ');
function pdfText(s: string): string {
  return [...(s ?? '')]
    .map((c) => {
      if (c === ' ' || c === ' ' || c === '\t' || c === '\n' || c === '\r') return ' ';
      if (c.charCodeAt(0) >= 0x20 && c.charCodeAt(0) <= 0xff && c.charCodeAt(0) !== 0x7f) return c;
      if (WIN_ANSI_EXTRA.has(c)) return c;
      if (c === '−') return '-';
      return '?';
    })
    .join('');
}

function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const words = pdfText(text).split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (font.widthOfTextAtSize(next, size) <= width) {
      line = next;
      continue;
    }
    if (line) lines.push(line);
    // A single word wider than the column: cut it.
    let word = w;
    while (font.widthOfTextAtSize(word, size) > width && word.length > 1) {
      let cut = word.length - 1;
      while (cut > 1 && font.widthOfTextAtSize(word.slice(0, cut), size) > width) cut--;
      lines.push(word.slice(0, cut));
      word = word.slice(cut);
    }
    line = word;
  }
  if (line) lines.push(line);
  return lines.length ? lines : [''];
}

// ── Code 128 (set B) ─────────────────────────────────────────────────────────

// Bar/space module widths for symbol values 0–106 (106 = stop).
const CODE128 = (
  '212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 ' +
  '123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 ' +
  '232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 ' +
  '313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 ' +
  '111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 ' +
  '111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 ' +
  '114311 411113 411311 113141 114131 311141 411131 211412 211214 211232 2331112'
).split(' ');

/** Module widths (bar, space, bar, …) for `text` in Code 128 B, with checksum and stop. */
export function code128(text: string): number[] {
  const values = [...text].map((c) => {
    const v = c.charCodeAt(0) - 32;
    if (v < 0 || v > 94) throw new Error(`Code 128 B can't encode "${c}"`);
    return v;
  });
  const START_B = 104;
  const check = (START_B + values.reduce((sum, v, i) => sum + v * (i + 1), 0)) % 103;
  return [START_B, ...values, check, 106].flatMap((v) => [...CODE128[v]!].map(Number));
}

function drawBarcode(page: PDFPage, text: string, x: number, y: number, width: number, height: number) {
  const modules = code128(text);
  const total = modules.reduce((a, b) => a + b, 0);
  const unit = width / total;
  let cx = x;
  modules.forEach((m, i) => {
    if (i % 2 === 0) page.drawRectangle({ x: cx, y, width: m * unit, height, color: INK });
    cx += m * unit;
  });
}

// ── layout ───────────────────────────────────────────────────────────────────

const INK = rgb(0.1, 0.1, 0.12);
const MUTED = rgb(0.36, 0.37, 0.4);
const RULE = rgb(0.55, 0.56, 0.6);
const HEAD_FILL = rgb(0.88, 0.89, 0.9);
const PAGE_W = 612; // US Letter
const PAGE_H = 792;
const M = 54; // margin
const RIGHT = PAGE_W - M;

// Item table columns (x of each column's left edge) — Description | Qty | Unit Price | Discount | Total
const COLS = [M, 296, 340, 420, 488, RIGHT];

export async function buildReceiptPdf(o: ReceiptOrder, biz: ReceiptBusiness): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const paid = isPaid(o);
  const kind = paid ? 'Receipt' : 'Invoice';
  pdf.setTitle(`${biz.name} ${kind} ${o.orderNumber}`);
  pdf.setAuthor(biz.name);
  pdf.setCreator(biz.name);
  pdf.setLanguage('en-CA');

  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const mono = await pdf.embedFont(StandardFonts.Courier);
  const logo = await pdf.embedPng(Buffer.from(LOGO_PNG_BASE64, 'base64'));

  let page = pdf.addPage([PAGE_W, PAGE_H]);
  const text = (s: string, x: number, y: number, size = 10, font = regular, color: RGB = INK) =>
    page.drawText(pdfText(s), { x, y, size, font, color });
  const textRight = (s: string, xRight: number, y: number, size = 10, font = regular, color: RGB = INK) =>
    text(s, xRight - font.widthOfTextAtSize(pdfText(s), size), y, size, font, color);
  const textCenter = (s: string, xCenter: number, y: number, size = 10, font = regular, color: RGB = INK) =>
    text(s, xCenter - font.widthOfTextAtSize(pdfText(s), size) / 2, y, size, font, color);
  const hline = (x1: number, x2: number, y: number, thickness = 0.75, color: RGB = RULE) =>
    page.drawLine({ start: { x: x1, y }, end: { x: x2, y }, thickness, color });

  // ── Header: logo left, business block right ──
  const top = PAGE_H - M;
  page.drawImage(logo, { x: M, y: top - 72, width: 72, height: 72 });
  let hy = top - 10;
  textRight(biz.name, RIGHT, hy, 11, bold);
  const headerLines = [
    ...biz.addressLines,
    biz.email,
    biz.phone,
    biz.website,
    biz.gstNumber ? `GST/HST No. ${biz.gstNumber}` : null,
    biz.qstNumber ? `QST No. ${biz.qstNumber}` : null,
  ].filter((l): l is string => !!l);
  for (const l of headerLines) {
    hy -= 13;
    textRight(l, RIGHT, hy, 9.5);
  }

  // ── Title + barcode ──
  const titleTop = Math.min(top - 100, hy - 28);
  const titleCenter = 260;
  textCenter(kind.toUpperCase(), titleCenter, titleTop, 22, bold);
  textCenter(`${kind} #: ${o.orderNumber}`, titleCenter, titleTop - 26, 17, bold);
  textCenter(`Date: ${shopDateTime(o.createdAt)}`, titleCenter, titleTop - 50, 15, bold);
  // BRN-18750-YYYY-XXXX is 19 characters, so the barcode gets as much width as the title allows
  // (the title line ends near x≈390) to keep its narrowest bar around 0.23 mm for scanners.
  const barcodeX = 404;
  drawBarcode(page, o.orderNumber, barcodeX, titleTop - 22, RIGHT - barcodeX, 34);
  textCenter(o.orderNumber, (barcodeX + RIGHT) / 2, titleTop - 34, 8, mono);

  // ── Bill to / payment box ──
  const a = o.shippingAddress;
  const billLines = [
    o.customerName,
    o.company,
    a.line1,
    a.line2,
    `${a.city} ${PROVINCES[a.region] ?? a.region} ${a.postalCode}`,
    [o.customerEmail, o.customerPhone].filter(Boolean).join('   '),
  ].filter((l): l is string => !!l && !!l.trim());
  const boxTop = titleTop - 72;
  const boxH = 24 + billLines.length * 12.5;
  page.drawRectangle({ x: M, y: boxTop - boxH, width: RIGHT - M, height: boxH, borderColor: RULE, borderWidth: 0.75 });
  text('BILL TO', M + 8, boxTop - 15, 9.5, bold);
  billLines.forEach((l, i) => text(l, M + 8, boxTop - 28 - i * 12.5, 9.5));
  const rx = 400;
  text('Payment', rx, boxTop - 15, 9.5, bold);
  text(PAYMENT_LABELS[o.paymentMethod] ?? o.paymentMethod, rx, boxTop - 28, 9.5);
  text('Province', rx, boxTop - 48, 9.5, bold);
  text(PROVINCES[a.region] ?? a.region, rx, boxTop - 61, 9.5);

  // ── Items table ──
  let y = boxTop - boxH - 14;
  const rowPad = 6;
  const drawTableHead = () => {
    const h = 22;
    page.drawRectangle({ x: M, y: y - h, width: RIGHT - M, height: h, color: HEAD_FILL, borderColor: RULE, borderWidth: 0.75 });
    const labels = ['Description', 'Qty', 'Unit Price', 'Discount', 'Total'];
    labels.forEach((l, i) => text(l, COLS[i]! + rowPad, y - 15, 9.5, regular));
    for (let i = 1; i < COLS.length - 1; i++) {
      page.drawLine({ start: { x: COLS[i]!, y }, end: { x: COLS[i]!, y: y - h }, thickness: 0.75, color: RULE });
    }
    y -= h;
  };
  const newPage = () => {
    page = pdf.addPage([PAGE_W, PAGE_H]);
    y = PAGE_H - M;
    text(`${kind} #: ${o.orderNumber} (continued)`, M, y - 4, 10, bold, MUTED);
    y -= 20;
  };
  drawTableHead();

  const rows = o.items.map((i) => ({
    lines: wrap(i.name, regular, 9.5, COLS[1]! - COLS[0]! - rowPad * 2),
    sub: i.options.length ? wrap(i.options.map((op) => `${op.name}: ${op.value}`).join(' · '), regular, 8, COLS[1]! - COLS[0]! - rowPad * 2) : [],
    sku: i.sku,
    qty: String(i.quantity),
    unit: money(i.unitPriceCents),
    base: i.lineTotalCents,
  }));
  if (o.shippingCents > 0) {
    rows.push({ lines: ['Shipping'], sub: [], sku: '', qty: '1', unit: money(o.shippingCents), base: o.shippingCents });
  }
  if (o.stripeFeeCents > 0) {
    rows.push({
      lines: ['Stripe payment processing fee'],
      sub: [],
      sku: '',
      qty: '1',
      unit: money(o.stripeFeeCents),
      base: o.stripeFeeCents,
    });
  }
  const totals = taxInclusiveTotals(rows.map((r) => r.base), o.taxCents);

  rows.forEach((r, idx) => {
    const skuLine = r.sku ? [`SKU ${r.sku}`] : [];
    const h = rowPad * 2 + r.lines.length * 12 + (r.sub.length + skuLine.length) * 10;
    if (y - h < M + 40) {
      newPage();
      drawTableHead();
    }
    page.drawRectangle({ x: M, y: y - h, width: RIGHT - M, height: h, borderColor: RULE, borderWidth: 0.75 });
    for (let i = 1; i < COLS.length - 1; i++) {
      page.drawLine({ start: { x: COLS[i]!, y }, end: { x: COLS[i]!, y: y - h }, thickness: 0.75, color: RULE });
    }
    let ly = y - rowPad - 9;
    for (const l of r.lines) {
      text(l, COLS[0]! + rowPad, ly, 9.5);
      ly -= 12;
    }
    for (const l of [...skuLine, ...r.sub]) {
      text(l, COLS[0]! + rowPad, ly + 2, 8, regular, MUTED);
      ly -= 10;
    }
    const firstY = y - rowPad - 9;
    textRight(r.qty, COLS[2]! - rowPad, firstY, 9.5);
    textRight(r.unit, COLS[3]! - rowPad, firstY, 9.5);
    textRight(money(0), COLS[4]! - rowPad, firstY, 9.5);
    textRight(money(totals[idx]!), COLS[5]! - rowPad, firstY, 9.5);
    y -= h;
  });

  // ── Stamp + totals ──
  const totalsRows: [string, number][] = [
    ['Subtotal', o.subtotalCents],
    ['Discount', 0],
    ['Shipping', o.shippingCents],
    ...(o.stripeFeeCents > 0 ? [['Stripe payment processing fee', o.stripeFeeCents] as [string, number]] : []),
    ['GST', o.taxes.gstCents],
    ['PST', o.taxes.pstCents],
    ['QST', o.taxes.qstCents],
    ['HST', o.taxes.hstCents],
  ];
  // Orders placed before tax by province have only a total.
  const breakdown = o.taxes.gstCents + o.taxes.pstCents + o.taxes.qstCents + o.taxes.hstCents;
  if (breakdown === 0 && o.taxCents > 0) totalsRows.push(['Tax', o.taxCents]);

  // Totals in a right-hand column, the stamp beside them on the left.
  const blockH = 24 + totalsRows.length * 17 + 30;
  if (y - blockH < M + 30) newPage();

  const TL = 330; // totals column left edge
  let ty = y - 24;
  const stamp = stampFor(o);
  if (stamp) drawStamp(page, stamp.big, stamp.small, M + 24, ty - 70, bold);

  const rate = (k: keyof TaxRates) => (o.taxRates && o.taxRates[k] > 0 ? ` (${Number(o.taxRates[k].toFixed(3))}%)` : '');
  for (const [label, cents] of totalsRows) {
    const key = label.toLowerCase() as keyof TaxRates;
    const suffix = ['gst', 'pst', 'qst', 'hst'].includes(key) ? rate(key) : '';
    text(label + suffix, TL, ty, 10.5);
    textRight(money(cents), RIGHT - 6, ty, 10.5);
    ty -= 17;
  }
  hline(TL, RIGHT, ty + 8, 1.5, INK);
  ty -= 12;
  text(paid ? 'TOTAL' : 'AMOUNT DUE', TL, ty, 15, bold);
  textRight(money(o.totalCents), RIGHT - 6, ty, 15, bold);

  // ── How to pay + footer ──
  ty -= 34;
  if (!paid && o.paymentMethod === 'interac_etransfer' && o.status !== 'cancelled') {
    text('How to pay', M + 6, ty, 10, bold);
    ty -= 14;
    for (const l of [
      'Send an Interac e-Transfer to sales@techbridgestudio.ca.',
      `Use ${o.orderNumber} as the payment reference.`,
    ]) {
      for (const w of wrap(l, regular, 9.5, RIGHT - M - 12)) {
        if (ty < M + 30) break;
        text(w, M + 6, ty, 9.5);
        ty -= 12;
      }
    }
  } else if (!paid && o.paymentMethod === 'bank_transfer' && biz.paymentInstructions && o.status !== 'cancelled') {
    text('How to pay', M + 6, ty, 10, bold);
    ty -= 14;
    for (const l of [...biz.paymentInstructions.split('\n'), `Use ${o.orderNumber} as the payment reference.`]) {
      for (const w of wrap(l, regular, 9.5, RIGHT - M - 12)) {
        if (ty < M + 30) break;
        text(w, M + 6, ty, 9.5);
        ty -= 12;
      }
    }
  } else if (!paid && o.paymentMethod === 'cash_on_delivery' && o.status !== 'cancelled') {
    text('Pay the courier when your order arrives.', M + 6, ty, 9.5, regular, MUTED);
  }

  const pages = pdf.getPages();
  pages.forEach((p, i) => {
    page = p;
    textCenter('Thank you for your business! / Merci pour votre achat!', PAGE_W / 2, M - 14, 9, regular, MUTED);
    if (pages.length > 1) textRight(`Page ${i + 1} of ${pages.length}`, RIGHT, M - 14, 8, regular, MUTED);
  });

  return pdf.save();
}

function stampFor(o: ReceiptOrder): { big: string; small: string } | null {
  if (o.paymentStatus === 'refunded') return { big: 'REFUNDED', small: 'REFUNDED' };
  if (o.status === 'cancelled') return { big: 'CANCELLED', small: o.cancelledAt ? `CANCELLED ${shopDateTime(o.cancelledAt, false)}` : 'CANCELLED' };
  if (o.paymentStatus === 'paid') return { big: 'PAID', small: o.paidAt ? `PAID ${shopDateTime(o.paidAt, false)}` : 'PAID' };
  return null;
}

/** A tilted rubber-stamp box: big word with a dated line under it. */
function drawStamp(page: PDFPage, big: string, small: string, x: number, y: number, font: PDFFont) {
  const angle = 7; // degrees, counter-clockwise
  const rad = (angle * Math.PI) / 180;
  const bigSize = big.length > 5 ? 30 : 42;
  const w = Math.max(font.widthOfTextAtSize(big, bigSize), font.widthOfTextAtSize(small, 12)) + 36;
  const h = bigSize + 34;
  const at = (lx: number, ly: number) => ({ x: x + lx * Math.cos(rad) - ly * Math.sin(rad), y: y + lx * Math.sin(rad) + ly * Math.cos(rad) });
  const ink = rgb(0.18, 0.18, 0.2);
  const outer = at(0, 0);
  page.drawRectangle({ ...outer, width: w, height: h, borderColor: ink, borderWidth: 2.5, rotate: degrees(angle), opacity: 0, borderOpacity: 0.85 });
  const inner = at(4, 4);
  page.drawRectangle({ ...inner, width: w - 8, height: h - 8, borderColor: ink, borderWidth: 1, rotate: degrees(angle), opacity: 0, borderOpacity: 0.85 });
  const bigW = font.widthOfTextAtSize(big, bigSize);
  page.drawText(big, { ...at((w - bigW) / 2, 26), size: bigSize, font, color: ink, rotate: degrees(angle), opacity: 0.85 });
  const smallW = font.widthOfTextAtSize(small, 12);
  page.drawText(small, { ...at((w - smallW) / 2, 10), size: 12, font, color: ink, rotate: degrees(angle), opacity: 0.85 });
}
