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
    // Friend rental layout: # | Image | Description | Size | Faces | Duration | Total
    const totalFaces = data.items.reduce((s, item) => s + (item.faces || 0), 0);
    const totalMeters = data.items.reduce((s, item) => {
      const area = parseSizeToMeters(item.size);
      return s + area * (item.faces || 1);
    }, 0);

    const rowsHtml = data.items.map((item, idx) => {
      const imgUrl = item.image_url || ((data.items.length === 1 && data.billboardImage) ? data.billboardImage : null);
      const formattedStartDate = item.startDate ? formatDateForPrint(item.startDate) : '—';
      
      const isHeader = item.isContractHeader === true;
      const isSubRow = item.isContractSubRow === true;
      
      const rowStyle = isHeader 
        ? `background-color: ${t.primaryColor}10; font-weight: bold;` 
        : isSubRow 
          ? `font-size: 10px; opacity: 0.95;` 
          : ``;
          
      const displayTotal = isSubRow 
        ? '<span style="font-size: 10px; color: #777; font-weight: normal;">مضمن في العقد</span>' 
        : `<span class="num">${formatNum(item.total)}</span> د.ل`;
        
      const displayDuration = isHeader 
        ? '—' 
        : `<span class="num">${item.durationMonths || 0}</span> شهر`;

      const displayFaces = isHeader && !item.faces
        ? '—'
        : `<span class="num">${item.faces || 0}</span>`;

      return `
      <tr class="${idx % 2 === 0 ? 'even-row' : 'odd-row'}" style="${rowStyle}">
        <td>${isSubRow ? `↳` : idx + 1}</td>
        <td style="padding:4px;">
          ${imgUrl ? `<img src="${imgUrl}" alt="" style="width:70px;height:50px;object-fit:cover;border-radius:4px;border:1px solid #ddd;" />` : '<div style="width:70px;height:50px;background:#f0f0f0;border-radius:4px;display:flex;align-items:center;justify-content:center;color:#999;font-size:10px;">—</div>'}
        </td>
        <td style="text-align:right;font-size:11px;line-height:1.3;white-space:normal;">${item.locationDetails || '—'}</td>
        <td>${item.size || '—'}</td>
        <td>${displayFaces}</td>
        <td>${formattedStartDate}</td>
        <td>${displayDuration}</td>
        <td style="color:${t.primaryColor};font-weight:bold;">${displayTotal}</td>
      </tr>
    `;
    }).join('');

    bodyContent = `
      <table class="items-table">
        <thead>
          <tr>
            <th style="width:4%">#</th>
            <th style="width:10%">الصورة</th>
            <th style="width:42%">الموقع</th>
            <th style="width:10%">المقاس</th>
            <th style="width:8%">الأوجه</th>
            <th style="width:11%">تاريخ البداية</th>
            <th style="width:6%">المدة</th>
            <th style="width:9%">الإجمالي</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
        </tbody>
      </table>

      ${invoiceSummaryHtml([{ label: 'عدد الأوجه', value: String(totalFaces) }, ...(discount > 0 ? [{ label: 'المجموع الفرعي', value: `${formatNum(subtotal)} د.ل` }, { label: 'الخصم', value: `− ${formatNum(discount)} د.ل` }] : [])], `${formatNum(data.totalAmount)} د.ل`)}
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
    extraCSS: SALES_PURCHASE_INVOICE_CSS,
    headerMetaHtml: `رقم الفاتورة: <span class="num">${data.invoiceNumber}</span><br/>التاريخ: ${t.showHijriDate ? `<bdi dir="rtl">${formatDateForPrint(data.invoiceDate, true)}</bdi>` : printDateHtml(data.invoiceDate)}`,
    customerHtml,
    bodyContent,
    autoPrint: data.autoPrint,
  });
}
