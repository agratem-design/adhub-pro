/**
 * أدوات طباعة بنود فواتير المبيعات/المشتريات:
 * المعامل = حاصل ضرب الأبعاد المفعّلة بالمتر (سم / 100)، وإجمالي البند = الكمية × سعر الوحدة × المعامل.
 * (نفس منطق calculateItemTotalPrice في InvoiceItemExtras)
 */

export interface PrintableInvoiceItem {
  quantity: number;
  unitPrice: number;
  total: number;
  width?: number | null;
  height?: number | null;
  depth?: number | null;
}

export function itemDimFactor(item: Pick<PrintableInvoiceItem, 'width' | 'height' | 'depth'>): { factor: number; dims: number; suffix: string } {
  const active = [item.width, item.height, item.depth]
    .filter((d): d is number => d != null && Number(d) > 0)
    .map((d) => Number(d) / 100);
  if (active.length === 0) return { factor: 1, dims: 0, suffix: '' };
  const factor = active.reduce((a, v) => a * v, 1);
  const suffix = active.length === 1 ? 'م' : active.length === 2 ? 'م²' : 'م³';
  return { factor, dims: active.length, suffix };
}

/** إجمالي البند = الكمية × سعر الوحدة × المعامل (حاصل ضرب الأبعاد بالمتر)؛ بدون سعر يُستخدم المحفوظ */
export function itemLineTotal(item: PrintableInvoiceItem): number {
  const p = Number(item.unitPrice) || 0;
  if (p <= 0) return Number(item.total) || 0;
  const { factor } = itemDimFactor(item);
  return Math.round((Number(item.quantity) || 0) * p * factor * 100) / 100;
}

/** الكمية بدون ".0" للأعداد الصحيحة */
export function fmtQty(n: number): string {
  const v = Number(n) || 0;
  return v.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 3 });
}

/** تنسيق مبلغ بخانتين عشريتين عند الحاجة فقط (12.75 → 12.75، 1250 → 1,250.0) */
export function fmtAmount(n: number): string {
  const v = Number(n);
  if (!isFinite(v)) return '0';
  const r = Math.round(v * 100) / 100;
  // نفس نمط الفواتير: عدد صحيح → "1,250.0"، وإلا حتى خانتين "12.75"
  return Number.isInteger(r)
    ? `${r.toLocaleString('en-US')}.0`
    : r.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 2 });
}

/** تنسيق المعامل (حتى 4 خانات) */
export function fmtFactor(n: number): string {
  return Number(n).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 4 });
}


/** خلية الوحدة في الطباعة: المعامل (رقم) ثم الوحدة المكتوبة، مثل «1.5 متر مربع» */
export function unitCellHtml(item: { unit?: string } & PrintableInvoiceItem): string {
  const unit = item.unit || '';
  const f = itemDimFactor(item);
  if (!f.dims) return unit || '—';
  return `<span class="num">${fmtFactor(f.factor)}</span>${unit ? ` ${unit}` : ''}`;
}

/** تاريخ للطباعة بترتيب عربي صحيح (5 ديسمبر 2026): الأرقام فقط داخل .num (التي تفرض ltr) */
export function printDateHtml(dateStr: string): string {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return dateStr;
  const parts = new Intl.DateTimeFormat('ar-LY-u-nu-latn', { year: 'numeric', month: 'long', day: 'numeric' }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value || '';
  return `<span dir="rtl" style="direction:rtl;unicode-bidi:isolate;"><span class="num">${get('day')}</span> ${get('month')} <span class="num">${get('year')}</span></span>`;
}

/** تنسيقات خاصة بفواتير المبيعات/المشتريات (الرأس، عنوان الفاتورة، بيانات العميل) */
export const SALES_PURCHASE_INVOICE_CSS = `
    .invoice-brand .u-header .u-invoice-details { margin-top:10px; font-size:12px; color:#555; line-height:1.9; text-align:right; gap:2px; }
    .invoice-brand .u-header .u-invoice-details > div > span, .invoice-brand .u-header .u-invoice-details .num { font-size:12px; color:#222; }
    .invoice-brand .u-invoice-title .inv-title-name { display:inline-block; font-size:0.72em; font-weight:600; color:#555; margin-inline-start:12px; padding-inline-start:12px; border-inline-start:2px solid var(--invoice-gold,#d6ac40); line-height:1.2; vertical-align:middle; }
    .invoice-brand .customer-section { display:block !important; padding:12px 16px !important; }
    .invoice-brand .invoice-customer-heading { display:block !important; }
    .invoice-brand .invoice-customer-heading .customer-label { display:block; margin-bottom:3px; }
    .invoice-brand .invoice-customer-heading .customer-name-text { display:block; font-size:17px !important; line-height:1.4; }
    .invoice-brand .invoice-customer-details { display:flex !important; justify-content:flex-start !important; gap:2px 18px !important; margin-top:3px !important; font-size:12.5px !important; color:#444; }
    .invoice-brand .invoice-customer-details > span:first-child { font-weight:600; color:#333; }
`;
