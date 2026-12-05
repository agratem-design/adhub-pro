import { invoiceSummaryHtml, invoiceNotesHtml } from './invoiceBrandLayout';
import type { ResolvedPrintStyles } from './unifiedInvoiceBase';
/**
 * Unified Sales Invoice HTML Generator
 * يستخدم نفس القاعدة الموحدة كفاتورة العقد
 */

import { resolveInvoiceStyles, formatDateForPrint, wrapInDocument, generateCustomerHTML } from './unifiedInvoiceBase';
import { numberToArabicWords } from '@/lib/printUtils';
import { fetchInvoiceExtras, generateBankAndStampHTML } from '@/utils/invoiceExtras';
import { fetchInvoiceParty } from '@/lib/invoiceParty';
import { itemLineTotal, fmtAmount, fmtQty, unitCellHtml, printDateHtml, SALES_PURCHASE_INVOICE_CSS } from '@/lib/invoiceItemPrint';

export interface SalesInvoiceData {
  invoiceNumber: string;
  invoiceDate: string;
  invoiceName?: string;
  customerName: string;
  customerId?: string;
  customerPhone?: string;
  customerCompany?: string;
  items: Array<{
    description: string;
    quantity: number;
    unit?: string;
    unitPrice: number;
    total: number;
    image_url?: string;
    width?: number | null;
    height?: number | null;
    depth?: number | null;
  }>;
  discount?: number;
  totalAmount: number;
  notes?: string;
  autoPrint?: boolean;
}

export async function generateSalesInvoiceHTML(data: SalesInvoiceData, previewStyles?: ResolvedPrintStyles): Promise<string> {
  const [t, extras] = await Promise.all([
    previewStyles ?? resolveInvoiceStyles('sales_invoice', {
      titleAr: 'فاتورة مبيعات',
      titleEn: 'SALES INVOICE',
    }),
    previewStyles ? Promise.resolve({ bankAccounts: [], stampImageUrl: '' }) : fetchInvoiceExtras(),
  ]);
  const party = previewStyles ? null : await fetchInvoiceParty(data.customerId);
  const partyCompany = data.customerCompany || party?.company || '';

  // إجمالي كل بند = الكمية × سعر الوحدة × المعامل (الأبعاد)، والإجمالي = مجموع البنود − الخصم
  const lineTotals = data.items.map(itemLineTotal);
  const subtotal = Math.round(lineTotals.reduce((sum, v) => sum + v, 0) * 100) / 100;
  const discount = Number(data.discount) || 0;
  const grandTotal = Math.max(0, Math.round((subtotal - discount) * 100) / 100);

  // Items table
  const hasAnyImage = data.items.some(item => item.image_url);

  const rowsHtml = data.items.map((item, idx) => {
    const imgUrl = item.image_url || null;
    const dimParts: string[] = [];
    if (item.width) dimParts.push(`<span class="num">${item.width}</span>`);
    if (item.height) dimParts.push(`<span class="num">${item.height}</span>`);
    if (item.depth) dimParts.push(`<span class="num">${item.depth}</span>`);
    const dimHtml = dimParts.length >= 1 ? `<div style="font-size:11px;color:#666;margin-top:3px;direction:rtl;">الأبعاد: ${dimParts.join(' × ')} سم</div>` : '';
    return `
    <tr class="${idx % 2 === 0 ? 'even-row' : 'odd-row'}">
      <td style="text-align:right;font-weight:600;direction:rtl;">${item.description}${dimHtml}</td>
      ${hasAnyImage ? `<td style="text-align:center;">${imgUrl ? `<img src="${imgUrl}" alt="" style="width:70px;height:50px;object-fit:cover;border-radius:6px;border:1px solid #ddd;" />` : ''}</td>` : ''}
      <td style="direction:rtl;"><span class="num">${fmtQty(item.quantity)}</span></td>
      <td style="direction:rtl;">${unitCellHtml(item)}</td>
      <td style="direction:rtl;"><span class="num">${fmtAmount(item.unitPrice)}</span> د.ل</td>
      <td style="color:${t.primaryColor};font-weight:bold;direction:rtl;"><span class="num">${fmtAmount(lineTotals[idx])}</span> د.ل</td>
    </tr>
  `;
  }).join('');
  

  const bodyContent = `
    <table class="items-table">
      <thead>
        <tr>
          <th>البيان</th>
          ${hasAnyImage ? '<th style="width:10%">الصورة</th>' : ''}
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

    ${invoiceSummaryHtml(discount > 0 ? [{ label: 'المجموع الفرعي', value: `${fmtAmount(subtotal)} د.ل` }, { label: 'الخصم', value: `− ${fmtAmount(discount)} د.ل` }] : [], `${fmtAmount(grandTotal)} د.ل`)}
    ${invoiceNotesHtml(`${numberToArabicWords(grandTotal)} دينار ليبي فقط لا غير`, data.notes)}

    ${generateBankAndStampHTML(extras, t.primaryColor)}
  `;

  const customerHtml = generateCustomerHTML(t, {
    brandLayout: true,
    label: 'العميل',
    name: data.customerName,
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
    title: `فاتورة مبيعات - ${data.customerName}`,
    metaInHeader: true,
    extraCSS: SALES_PURCHASE_INVOICE_CSS,
    headerMetaHtml: `رقم الفاتورة: <span class="num">${data.invoiceNumber}</span><br/>التاريخ: ${t.showHijriDate ? `<bdi dir="rtl">${formatDateForPrint(data.invoiceDate, true)}</bdi>` : printDateHtml(data.invoiceDate)}`,
    customerHtml,
    bodyContent,
    autoPrint: data.autoPrint,
  });
}
