import { invoiceSummaryHtml, invoiceNotesHtml } from './invoiceBrandLayout';
import type { ResolvedPrintStyles } from './unifiedInvoiceBase';
/**
 * Unified Purchase Invoice HTML Generator
 * يستخدم نفس القاعدة الموحدة كفاتورة العقد
 */

import { resolveInvoiceStyles, formatNum, formatDateForPrint, wrapInDocument, generateCustomerHTML } from './unifiedInvoiceBase';
import { numberToArabicWords } from '@/lib/printUtils';
import { fetchInvoiceExtras, generateBankAndStampHTML } from '@/utils/invoiceExtras';
import { fetchInvoiceParty } from '@/lib/invoiceParty';
import { itemLineTotal, fmtAmount, fmtQty, unitCellHtml, printDateHtml, SALES_PURCHASE_INVOICE_CSS } from '@/lib/invoiceItemPrint';

export interface PurchaseInvoiceData {
  invoiceNumber: string;
  invoiceDate: string;
  invoiceName?: string;
  supplierName: string;
  supplierId?: string;
  supplierPhone?: string;
  supplierCompany?: string;
  billboardImage?: string;
  billboardName?: string;
  isFriendRental?: boolean;
  showTotalMeters?: boolean;
  contractInfo?: {
    contractNumber?: number | string;
    adType?: string;
    boardsCount?: number;
    startDate?: string;
    endDate?: string;
  };
  items: Array<{
    description: string;
    quantity: number;
    unit?: string;
    unitPrice: number;
    total: number;
    durationMonths?: number;
    image_url?: string;
    size?: string;
    faces?: number;
    width?: number | null;
    height?: number | null;
    depth?: number | null;
    billboardName?: string;
    locationDetails?: string;
    startDate?: string;
    isContractHeader?: boolean;
    isContractSubRow?: boolean;
  }>;
  discount?: number;
  totalAmount: number;
  notes?: string;
  autoPrint?: boolean;
}

function parseSizeToMeters(size?: string): number {
  if (!size) return 0;
  const match = size.match(/(\d+(?:\.\d+)?)\s*[×xX*]\s*(\d+(?:\.\d+)?)/);
  if (match) return parseFloat(match[1]) * parseFloat(match[2]);
  return 0;
}

function escFriendHtml(s: string): string {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtFriendMoney(n: number): string {
  const v = Number(n) || 0;
  const r = Math.round(v * 100) / 100;
  return r.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

function fmtMonthsAr(months?: number): string {
  const m = Number(months) || 0;
  if (m <= 0) return '—';
  if (m === 1) return 'شهر واحد';
  if (m === 2) return 'شهران';
  if (m >= 3 && m <= 10) return `<span class="num">${m}</span> أشهر`;
  return `<span class="num">${m}</span> شهراً`;
}

const FRIEND_RENTAL_INVOICE_CSS = `
  .invoice-brand .u-header { height: auto !important; min-height: 0 !important; overflow: visible !important; padding-top: 4px !important; }
  .invoice-brand .u-invoice-title { line-height: 1.4 !important; font-size: 22px !important; }
  .invoice-brand .u-invoice-title .inv-title-name { font-size: 13px !important; font-weight: 600; color: #555; }
  .fr-contract-strip {
    display: flex; flex-wrap: wrap; align-items: center; gap: 8px 18px;
    margin: 0 0 12px 0; padding: 9px 14px;
    border-radius: 8px; border: 1px solid #e5e7eb; border-inline-start: 3px solid var(--invoice-gold, #d6ac40);
    background: #faf9f5; font-size: 12px; color: #333;
  }
  .fr-contract-strip .fr-meta-item { display: inline-flex; align-items: center; gap: 5px; }
  .fr-contract-strip .fr-meta-lbl { color: #777; font-weight: 500; }
  .fr-contract-strip .fr-meta-val { color: #111; font-weight: 700; }
  .fr-board-cell { text-align: right; line-height: 1.45; white-space: normal; }
  .fr-board-name { font-size: 12px; font-weight: 700; color: #111; }
  .fr-board-loc { font-size: 10.5px; color: #666; margin-top: 2px; }
`;

export async function generatePurchaseInvoiceHTML(data: PurchaseInvoiceData, previewStyles?: ResolvedPrintStyles): Promise<string> {
  const [t, extras] = await Promise.all([
    previewStyles ?? resolveInvoiceStyles('purchase_invoice', {
      titleAr: 'فاتورة مشتريات',
      titleEn: 'PURCHASE INVOICE',
    }),
    previewStyles ? Promise.resolve({ bankAccounts: [], stampImageUrl: '' }) : fetchInvoiceExtras(),
  ]);
  const party = previewStyles ? null : await fetchInvoiceParty(data.supplierId);
  const partyCompany = data.supplierCompany || party?.company || '';

  const subtotal = data.items.reduce((sum, item) => sum + item.total, 0);
  const discount = data.discount || 0;
  const isFriend = data.isFriendRental === true;

  let bodyContent: string;

  if (isFriend) {
    // Friend rental layout: clean per-board rows with accurate face count and contract strip
    const hasSubRows = data.items.some((i) => i.isContractSubRow);
    const boardItems = hasSubRows ? data.items.filter((i) => !i.isContractHeader) : data.items;
    const totalFaces = boardItems.reduce((s, item) => s + (Number(item.faces) || 0), 0);
    const totalBoards = data.contractInfo?.boardsCount ?? boardItems.length;
    const totalMeters = boardItems.reduce((s, item) => {
      const area = parseSizeToMeters(item.size);
      return s + area * (Number(item.faces) || 1);
    }, 0);

    const ci = data.contractInfo;
    const metaParts: string[] = [];
    if (ci?.contractNumber) {
      metaParts.push(`<span class="fr-meta-item"><span class="fr-meta-lbl">رقم العقد:</span><span class="fr-meta-val num">#${escFriendHtml(String(ci.contractNumber))}</span></span>`);
    }
    if (ci?.adType) {
      metaParts.push(`<span class="fr-meta-item"><span class="fr-meta-lbl">نوع الإعلان:</span><span class="fr-meta-val">${escFriendHtml(ci.adType)}</span></span>`);
    }
    if (totalBoards > 0) {
      metaParts.push(`<span class="fr-meta-item"><span class="fr-meta-lbl">عدد اللوحات:</span><span class="fr-meta-val num">${totalBoards}</span></span>`);
    }
    if (ci?.startDate) {
      const rangeText = ci.endDate
        ? `${printDateHtml(ci.startDate)} — ${printDateHtml(ci.endDate)}`
        : printDateHtml(ci.startDate);
      metaParts.push(`<span class="fr-meta-item"><span class="fr-meta-lbl">الفترة:</span><span class="fr-meta-val">${rangeText}</span></span>`);
    }
    const contractStripHtml = metaParts.length > 0
      ? `<div class="fr-contract-strip">${metaParts.join('')}</div>`
      : '';

    let boardSeq = 0;
    const rowsHtml = data.items.map((item, idx) => {
      const imgUrl = item.image_url || ((data.items.length === 1 && data.billboardImage) ? data.billboardImage : null);
      const formattedStartDate = item.startDate ? printDateHtml(item.startDate) : '—';

      const isHeader = item.isContractHeader === true;
      const isSubRow = item.isContractSubRow === true;
      if (!isHeader) boardSeq += 1;

      const rowStyle = isHeader
        ? `background-color: ${t.primaryColor}10; font-weight: bold;`
        : '';

      const displayTotal = isSubRow && !(Number(item.total) > 0)
        ? '<span style="font-size: 10px; color: #777; font-weight: normal;">مضمن في العقد</span>'
        : `<span class="num">${fmtFriendMoney(item.total)}</span> د.ل`;

      const displayDuration = isHeader ? '—' : fmtMonthsAr(item.durationMonths);
      const displayFaces = isHeader && !item.faces
        ? '—'
        : `<span class="num">${item.faces || 0}</span>`;

      const primaryTitle = item.billboardName && item.billboardName !== '—'
        ? escFriendHtml(item.billboardName)
        : escFriendHtml(item.description || '—');
      const locText = item.locationDetails ? escFriendHtml(item.locationDetails) : '';

      return `
      <tr class="${idx % 2 === 0 ? 'even-row' : 'odd-row'}" style="${rowStyle}">
        <td class="num">${isHeader ? '—' : boardSeq}</td>
        <td style="padding:5px;">
          ${imgUrl ? `<img src="${imgUrl}" alt="" style="width:68px;height:48px;object-fit:cover;border-radius:5px;border:1px solid #e2e8f0;display:block;margin:0 auto;" />` : '<div style="width:68px;height:48px;background:#f5f5f5;border-radius:5px;border:1px dashed #d4d4d8;display:flex;align-items:center;justify-content:center;color:#a1a1aa;font-size:10px;margin:0 auto;">—</div>'}
        </td>
        <td class="fr-board-cell">
          <div class="fr-board-name">${primaryTitle}</div>
          ${locText ? `<div class="fr-board-loc">${locText}</div>` : ''}
        </td>
        <td class="num">${escFriendHtml(item.size || '—')}</td>
        <td>${displayFaces}</td>
        <td style="font-size:11px;">${formattedStartDate}</td>
        <td style="font-size:11px;">${displayDuration}</td>
        <td style="color:${t.primaryColor};font-weight:700;white-space:nowrap;">${displayTotal}</td>
      </tr>
    `;
    }).join('');

    const summaryRows: Array<{ label: string; value: string }> = [
      { label: 'عدد اللوحات', value: String(totalBoards) },
      { label: 'عدد الأوجه', value: String(totalFaces) },
    ];
    if (data.showTotalMeters && totalMeters > 0) {
      summaryRows.push({ label: 'إجمالي الأمتار', value: `${fmtFriendMoney(totalMeters)} م²` });
    }
    if (discount > 0) {
      summaryRows.push({ label: 'المجموع الفرعي', value: `${fmtFriendMoney(subtotal)} د.ل` });
      summaryRows.push({ label: 'الخصم', value: `− ${fmtFriendMoney(discount)} د.ل` });
    }

    bodyContent = `
      ${contractStripHtml}
      <table class="items-table">
        <thead>
          <tr>
            <th style="width:5%">#</th>
            <th style="width:11%">الصورة</th>
            <th style="width:36%">اللوحة والموقع</th>
            <th style="width:9%">المقاس</th>
            <th style="width:7%">الأوجه</th>
            <th style="width:12%">تاريخ البداية</th>
            <th style="width:8%">المدة</th>
            <th style="width:12%">التكلفة</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
        </tbody>
      </table>

      ${invoiceSummaryHtml(summaryRows, `${fmtFriendMoney(data.totalAmount)} د.ل`)}
      ${invoiceNotesHtml(`${numberToArabicWords(data.totalAmount)} دينار ليبي فقط لا غير`, data.notes)}

      ${generateBankAndStampHTML(extras, t.primaryColor)}
    `;
  } else {
    // Original layout for non-friend rentals
    // إجمالي كل بند = الكمية × سعر الوحدة × المعامل (الأبعاد)، والإجمالي = مجموع البنود − الخصم
    const hasDuration = data.items.some(item => item.durationMonths != null);
    const lineTotals = data.items.map(itemLineTotal);
    const itemsSubtotal = Math.round(lineTotals.reduce((sum, v) => sum + v, 0) * 100) / 100;
    const grandTotal = Math.max(0, Math.round((itemsSubtotal - discount) * 100) / 100);

    const rowsHtml = data.items.map((item, idx) => {
      const imgUrl = item.image_url || ((data.items.length === 1 && data.billboardImage) ? data.billboardImage : null);
      const dimParts: string[] = [];
      if (item.width) dimParts.push(`<span class="num">${item.width}</span>`);
      if (item.height) dimParts.push(`<span class="num">${item.height}</span>`);
      if (item.depth) dimParts.push(`<span class="num">${item.depth}</span>`);
      const dimHtml = dimParts.length >= 1 ? `<div style="font-size:11px;color:#666;margin-top:3px;">الأبعاد: ${dimParts.join(' × ')} سم</div>` : '';
      return `
      <tr class="${idx % 2 === 0 ? 'even-row' : 'odd-row'}">
        <td>${idx + 1}</td>
        <td style="text-align:right;font-weight:600;direction:rtl;">
          <div style="display:flex;align-items:center;justify-content:flex-start;gap:10px;text-align:right;direction:rtl;">
            ${imgUrl ? `<img src="${imgUrl}" alt="" style="width:80px;height:55px;object-fit:cover;border-radius:6px;border:1px solid #ddd;flex-shrink:0;" />` : ''}
            <div style="text-align:right;"><span>${item.description || ''}</span>${dimHtml}</div>
          </div>
        </td>
        ${hasDuration ? `<td><span class="num">${item.durationMonths || 0}</span> شهر</td>` : ''}
        <td><span class="num">${fmtQty(item.quantity || 0)}</span></td>
        <td>${unitCellHtml(item)}</td>
        <td><span class="num">${fmtAmount(item.unitPrice)}</span> د.ل</td>
        <td style="color:${t.primaryColor};font-weight:bold;"><span class="num">${fmtAmount(lineTotals[idx])}</span> د.ل</td>
      </tr>
    `;
    }).join('');


    bodyContent = `
      <table class="items-table">
        <thead>
          <tr>
            <th style="width:5%">#</th>
            <th>الوصف</th>
            ${hasDuration ? '<th style="width:10%">المدة (أشهر)</th>' : ''}
            <th style="width:9%">الكمية</th>
            <th style="width:13%">الوحدة</th>
            <th style="width:14%">سعر الوحدة</th>
            <th style="width:16%">الإجمالي</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
        </tbody>
      </table>

      ${invoiceSummaryHtml(discount > 0 ? [{ label: 'المجموع الفرعي', value: `${fmtAmount(itemsSubtotal)} د.ل` }, { label: 'الخصم', value: `− ${fmtAmount(discount)} د.ل` }] : [], `${fmtAmount(grandTotal)} د.ل`)}
      ${invoiceNotesHtml(`${numberToArabicWords(grandTotal)} دينار ليبي فقط لا غير`, data.notes)}

      ${generateBankAndStampHTML(extras, t.primaryColor)}
    `;
  }

  const customerHtml = generateCustomerHTML(t, {
    brandLayout: true,
    label: 'المورد',
    name: data.supplierName || 'غير محدد',
    company: partyCompany,
    // الهاتف لا يُطبع في فواتير المبيعات/المشتريات
    companyFirst: true,
  });

  // عنوان الفاتورة بجانب نوعها: «فاتورة مبيعات | براويز»
  const invName = data.invoiceName?.trim() || '';
  const showName = invName && !['فاتورة مبيعات', 'فاتورة مشتريات', t.invoiceTitleAr].includes(invName);
  const tDoc = showName ? { ...t, invoiceTitleAr: `${t.invoiceTitleAr}<span class="inv-title-name">${invName}</span>` } : t;

  return wrapInDocument(tDoc, {
    brandLayout: true,
    title: `فاتورة مشتريات - ${data.supplierName}`,
    metaInHeader: true,
    extraCSS: isFriend ? `${SALES_PURCHASE_INVOICE_CSS}\n${FRIEND_RENTAL_INVOICE_CSS}` : SALES_PURCHASE_INVOICE_CSS,
    headerMetaHtml: `رقم الفاتورة: <span class="num">${data.invoiceNumber}</span><br/>التاريخ: ${t.showHijriDate ? `<bdi dir="rtl">${formatDateForPrint(data.invoiceDate, true)}</bdi>` : printDateHtml(data.invoiceDate)}`,
    customerHtml,
    bodyContent,
    autoPrint: data.autoPrint,
  });
}
