/**
 * ═══════════════════════════════════════════════════════════════════════════
 * 📄 Unified Account Statement HTML Generator (Simple & Detailed Statements)
 * ═══════════════════════════════════════════════════════════════════════════
 * يولد كشف الحساب بنوعيه (المبسط والتفصيلي) باستخدام المحرك المالي المركزي الموحد:
 * (buildCanonicalCustomerLedger) لضمان تطابق الأرقام 100% مع شاشات النظام.
 */

import { resolveInvoiceStyles, formatNum, formatDateForPrint, wrapInDocument, generateCustomerHTML, type ResolvedPrintStyles } from './unifiedInvoiceBase';
import { numberToArabicWords } from '@/lib/printUtils';
import { isBarterPayment } from '@/lib/customerBarterSummary';
import {
  CanonicalLedgerEntry,
  CanonicalCustomerTotals,
  CanonicalCustomerLedgerResult,
  formatLedgerDate,
} from '@/lib/canonicalCustomerLedger';

export interface CustomerData {
  id: string;
  name: string;
  company?: string;
  phone?: string;
  email?: string;
}

export interface Currency {
  code: string;
  symbol: string;
  writtenName: string;
}

export interface AccountStatementData {
  customerData: CustomerData;
  ledgerResult?: CanonicalCustomerLedgerResult;
  transactions?: any[];
  statistics?: any;
  mode?: 'simple' | 'detailed';
  currency: Currency;
  startDate?: string;
  endDate?: string;
  hidePaymentDistribution?: boolean;
  hideStopAdjustments?: boolean;
  autoPrint?: boolean;
}

function formatDate(dateStr: string): string {
  return formatLedgerDate(dateStr);
}

function fmtNum(num: number): string {
  if (isNaN(num) || num === null || num === undefined) return '0';
  return num.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}


// ─────────────── طريقة الدفع لكل دفعة (نقدي / تحويل / مقايضة ...) ───────────────
type PayKind = 'cash' | 'bank' | 'barter' | 'check' | 'other';

const PAY_KIND_LABEL: Record<PayKind, string> = {
  cash: 'نقدي',
  bank: 'تحويل بنكي',
  barter: 'مقايضة',
  check: 'شيك',
  other: 'أخرى',
};

interface PayInfo { kind: PayKind; label: string }

function classifyStatementPayment(p: Record<string, unknown> | null | undefined): PayInfo {
  if (!p) return { kind: 'other', label: PAY_KIND_LABEL.other };
  if (isBarterPayment(p as Parameters<typeof isBarterPayment>[0])) {
    const notes = String(p.notes || '');
    if (p.purchase_invoice_id || notes.includes('فاتورة مشتريات') || notes.includes('PUR-')) {
      const inv = notes.match(/PUR-[\w-]+/)?.[0];
      return { kind: 'barter', label: `مقايضة — فاتورة مشتريات${inv ? ` ${inv}` : ''}` };
    }
    if (notes.includes('إيجار') || notes.includes('ايجار') || notes.includes('شركة صديقة')) {
      const cNum = notes.match(/عقد\s*#?\s*(\d+)/)?.[1];
      return { kind: 'barter', label: `مقايضة — إيجار لوحات${cNum ? ` (عقد #${cNum})` : ''}` };
    }
    return { kind: 'barter', label: 'مقايضة' };
  }
  const method = String(p.method || '').trim();
  if (!method || method === 'نقدي' || method === 'نقداً' || method === 'نقدا') return { kind: 'cash', label: 'نقدي' };
  if (method.includes('تحويل') || method.includes('بنك')) return { kind: 'bank', label: 'تحويل بنكي' };
  if (method.includes('شيك')) return { kind: 'check', label: 'شيك' };
  return { kind: 'other', label: method };
}

/** دفعات السطر: سطر الدفعة الموزعة المجمّع يحمل بنوده في distributedChildren */
function paymentLinesOf(entry: CanonicalLedgerEntry): CanonicalLedgerEntry[] {
  if (entry.isDistributedPaymentGroupHeader && entry.distributedChildren?.length) return entry.distributedChildren;
  return [entry];
}

function entryPayInfo(entry: CanonicalLedgerEntry): PayInfo | null {
  if (entry.type !== 'cash_payment') return null;
  const infos = paymentLinesOf(entry).map((c) => classifyStatementPayment(c.metadata?.payment));
  return infos.find((i) => i.kind === 'barter') || infos[0] || null;
}

function payChipHtml(info: PayInfo | null): string {
  if (!info) return '';
  return `<span class="pay-method"> — ${info.label}</span>`;
}

/** مجموع المدفوع حسب الطريقة داخل الحركات المعروضة */
function sumPaymentsByKind(entries: CanonicalLedgerEntry[]): Record<PayKind, number> {
  const sums: Record<PayKind, number> = { cash: 0, bank: 0, barter: 0, check: 0, other: 0 };
  entries.forEach((entry) => {
    if (entry.type !== 'cash_payment') return;
    const lines = paymentLinesOf(entry);
    const groupIsBarter = lines.some((c) => classifyStatementPayment(c.metadata?.payment).kind === 'barter');
    lines.forEach((c) => {
      const kind = groupIsBarter ? 'barter' : classifyStatementPayment(c.metadata?.payment).kind;
      sums[kind] += Number(c.cashPaymentEffect) || 0;
    });
  });
  return sums;
}

// ─────────────── مجاميع كل سنة (عند امتداد الكشف لأكثر من سنة) ───────────────
interface YearBreak { year: string; charges: number; reductions: number; balance: number }

function buildYearBreaks(entries: CanonicalLedgerEntry[]): Map<number, YearBreak> {
  const breaks = new Map<number, YearBreak>();
  const yearOf = (e: CanonicalLedgerEntry) => String(e.date || '').slice(0, 4);
  const years = new Set(entries.filter((e) => e.type !== 'opening_balance').map(yearOf).filter(Boolean));
  if (years.size < 2) return breaks;
  let charges = 0;
  let reductions = 0;
  entries.forEach((e, i) => {
    if (e.type === 'opening_balance') return;
    charges += Number(e.displayCharge) || 0;
    reductions += Number(e.displayReduction) || 0;
    const y = yearOf(e);
    const next = entries[i + 1];
    if (y && (!next || yearOf(next) !== y)) {
      breaks.set(i, { year: y, charges, reductions, balance: e.runningBalance });
      charges = 0;
      reductions = 0;
    }
  });
  return breaks;
}

function yearBreakRowHtml(t: ResolvedPrintStyles, b: YearBreak, currency: Currency, leadCols: number): string {
  const bal = b.balance < 0 ? `${fmtNum(Math.abs(b.balance))} ${currency.symbol} (دائن)` : `${fmtNum(b.balance)} ${currency.symbol}`;
  return `
      <tr class="subtotal-row year-break-row" style="background:${t.primaryColor}12 !important;">
        <td colspan="${leadCols}" style="text-align:right;font-weight:800;font-size:9.5px;">مجموع سنة <span class="num">${b.year}</span> — الرصيد في نهاية السنة</td>
        <td style="text-align:center;font-weight:700;color:#b91c1c;"><span class="num">${b.charges > 0 ? `${fmtNum(b.charges)} ${currency.symbol}` : '—'}</span></td>
        <td style="text-align:center;font-weight:700;color:#15803d;"><span class="num">${b.reductions > 0 ? `${fmtNum(b.reductions)} ${currency.symbol}` : '—'}</span></td>
        <td style="text-align:center;font-weight:900;"><span class="num">${bal}</span></td>
      </tr>
    `;
}

/**
 * توليد أسطر الكشف المبسط (Simple Statement Rows)
 * 5 أعمدة واضحة بدون مصطلحات محاسبية معقدة
 */
function generateSimpleStatementRows(
  t: ResolvedPrintStyles,
  entries: CanonicalLedgerEntry[],
  currency: Currency
): string {
  let html = '';
  // صف الرصيد السابق أول صف ولا يُرقَّم، فتبدأ الحركات من 1
  const numOffset = entries[0]?.type === 'opening_balance' ? 0 : 1;
  const yearBreaks = buildYearBreaks(entries);

  entries.forEach((entry, index) => {
    const isEven = index % 2 === 0;
    const rowClass = isEven ? 'even-row' : 'odd-row';

    const displayTitle = entry.description;
    let subtitleHtml = '';
    const payInfo = entryPayInfo(entry);
    const subtitle = entry.subtitle || (payInfo ? '(على الحساب — غير مخصصة لعقد)' : '');

    if (subtitle) {
      subtitleHtml = `<div style="font-size:8.5px;color:#666;margin-top:2px;">${subtitle}</div>`;
    }

    if (entry.type === 'opening_balance') {
      html += `
        <tr class="subtotal-row" style="background:${t.primaryColor}15 !important;font-weight:bold;">
          <td style="text-align:center;">—</td>
          <td style="text-align:center;font-size:9px;"><span class="num" dir="ltr">${formatDate(entry.date)}</span></td>
          <td style="text-align:right;"><strong>${entry.description}</strong></td>
          <td style="text-align:center;">${entry.displayCharge > 0 ? `<span class="num">${fmtNum(entry.displayCharge)} ${currency.symbol}</span>` : '—'}</td>
          <td style="text-align:center;">${entry.displayReduction > 0 ? `<span class="num">${fmtNum(entry.displayReduction)} ${currency.symbol}</span>` : '—'}</td>
          <td style="text-align:center;font-weight:bold;"><span class="num">${entry.runningBalance < 0 ? `${fmtNum(Math.abs(entry.runningBalance))} ${currency.symbol} (دائن)` : `${fmtNum(entry.runningBalance)} ${currency.symbol}`}</span></td>
        </tr>
      `;
      return;
    }

    const chargeText = entry.displayCharge > 0 ? `${fmtNum(entry.displayCharge)} ${currency.symbol}` : '—';
    const reductionText = entry.displayReduction > 0 ? `${fmtNum(entry.displayReduction)} ${currency.symbol}` : '—';

    html += `
      <tr class="${rowClass}">
        <td class="c-idx" style="text-align:center;"><span class="num">${index + numOffset}</span></td>
        <td style="text-align:center;font-size:9px;"><span class="num" dir="ltr">${formatDate(entry.date)}</span></td>
        <td style="text-align:right;">
          <div style="font-weight:600;">${displayTitle}${payChipHtml(payInfo)}</div>
          ${subtitleHtml}
        </td>
        <td style="text-align:center;color:${entry.displayCharge > 0 ? '#b91c1c' : '#333'};font-weight:${entry.displayCharge > 0 ? '600' : 'normal'};">
          ${chargeText !== '—' ? `<span class="num">${chargeText}</span>` : '—'}
        </td>
        <td style="text-align:center;color:${entry.displayReduction > 0 ? '#15803d' : '#333'};font-weight:${entry.displayReduction > 0 ? '600' : 'normal'};">
          ${reductionText !== '—' ? `<span class="num">${reductionText}</span>` : '—'}
        </td>
        <td style="text-align:center;font-weight:bold;color:${entry.runningBalance < 0 ? '#15803d' : '#1e293b'};">
          <span class="num">${entry.runningBalance < 0 ? `${fmtNum(Math.abs(entry.runningBalance))} ${currency.symbol} (دائن)` : `${fmtNum(entry.runningBalance)} ${currency.symbol}`}</span>
        </td>
      </tr>
    `;
    const yb = yearBreaks.get(index);
    if (yb) html += yearBreakRowHtml(t, yb, currency, 3);
  });

  return html;
}

/**
 * توليد أسطر الكشف التفصيلي (Detailed Statement Rows)
 * 6 أعمدة محاسبية أنيقة مع إفصاحات كاملة
 */
function generateDetailedStatementRows(
  t: ResolvedPrintStyles,
  entries: CanonicalLedgerEntry[],
  currency: Currency
): string {
  let html = '';
  // صف الرصيد السابق أول صف ولا يُرقَّم، فتبدأ الحركات من 1
  const numOffset = entries[0]?.type === 'opening_balance' ? 0 : 1;
  const yearBreaks = buildYearBreaks(entries);

  entries.forEach((entry, index) => {
    const isEven = index % 2 === 0;
    const rowClass = isEven ? 'even-row' : 'odd-row';
    const payInfo = entryPayInfo(entry);

    let typeBadgeLabel = 'حركة';
    let typeBadgeColor = '#6b7280';

    if (entry.type === 'contract') {
      typeBadgeLabel = 'عقد إيجار لوحات طرقية';
      typeBadgeColor = '#2563eb';
    } else if (entry.type === 'composite_task') {
      typeBadgeLabel = entry.metadata?.badgeTitle || 'فاتورة طباعة';
      typeBadgeColor = '#7c3aed';
    } else if (entry.type === 'cash_payment') {
      typeBadgeLabel = 'سند قبض';
      typeBadgeColor = '#16a34a';
    } else if (entry.type === 'general_discount') {
      typeBadgeLabel = 'خصم عام';
      typeBadgeColor = '#d97706';
    } else if (entry.type === 'purchase_offset') {
      typeBadgeLabel = 'مقاصة مشتريات';
      typeBadgeColor = '#0891b2';
    } else if (entry.type === 'friend_company_offset') {
      typeBadgeLabel = 'مقاصة شركة صديقة';
      typeBadgeColor = '#059669';
    } else if (entry.type === 'sales_invoice') {
      typeBadgeLabel = 'فاتورة مبيعات';
      typeBadgeColor = '#4f46e5';
    } else if (entry.type === 'printed_invoice') {
      typeBadgeLabel = 'فاتورة طباعة';
      typeBadgeColor = '#9333ea';
    } else if (entry.type === 'opening_balance') {
      typeBadgeLabel = 'رصيد سابق';
      typeBadgeColor = '#475569';
    }

    let subtitleHtml = '';
    if (entry.subtitle) {
      subtitleHtml = `<div style="font-size:8.5px;color:#666;margin-top:2px;">${entry.subtitle}</div>`;
    }

    if (entry.type === 'opening_balance') {
      html += `
        <tr class="subtotal-row" style="background:${t.primaryColor}15 !important;font-weight:bold;">
          <td style="text-align:center;">—</td>
          <td style="text-align:center;font-size:9px;"><span class="num" dir="ltr">${formatDate(entry.date)}</span></td>
          <td style="text-align:center;"><span style="font-size:8px;padding:2px 6px;border-radius:4px;background:#e2e8f0;color:#334155;font-weight:bold;">رصيد سابق</span></td>
          <td style="text-align:right;"><strong>${entry.description}</strong></td>
          <td style="text-align:center;">${entry.displayCharge > 0 ? `<span class="num">${fmtNum(entry.displayCharge)} ${currency.symbol}</span>` : '—'}</td>
          <td style="text-align:center;">${entry.displayReduction > 0 ? `<span class="num">${fmtNum(entry.displayReduction)} ${currency.symbol}</span>` : '—'}</td>
          <td style="text-align:center;font-weight:bold;"><span class="num">${entry.runningBalance < 0 ? `${fmtNum(Math.abs(entry.runningBalance))} ${currency.symbol} (دائن)` : `${fmtNum(entry.runningBalance)} ${currency.symbol}`}</span></td>
        </tr>
      `;
      return;
    }

    const chargeText = entry.displayCharge > 0 ? `${fmtNum(entry.displayCharge)} ${currency.symbol}` : '—';
    const reductionText = entry.displayReduction > 0 ? `${fmtNum(entry.displayReduction)} ${currency.symbol}` : '—';

    html += `
      <tr class="${rowClass}">
        <td class="c-idx" style="text-align:center;"><span class="num">${index + numOffset}</span></td>
        <td style="text-align:center;font-size:9px;"><span class="num" dir="ltr">${formatDate(entry.date)}</span></td>
        <td style="text-align:center;">
          <span style="font-size:8px;padding:2px 5px;border-radius:4px;border:1px solid ${typeBadgeColor}40;color:${typeBadgeColor};font-weight:600;white-space:nowrap;">
            ${typeBadgeLabel}
          </span>
        </td>
        <td style="text-align:right;">
          <div style="font-weight:600;">${entry.description}${payChipHtml(payInfo)}</div>
          <div style="font-size:8.5px;color:#555;">المرجع: ${entry.reference}${entry.notes && entry.notes !== '—' ? ` | ملاحظات: ${entry.notes}` : ''}</div>
          ${subtitleHtml}
        </td>
        <td style="text-align:center;color:${entry.displayCharge > 0 ? '#b91c1c' : '#333'};font-weight:${entry.displayCharge > 0 ? '600' : 'normal'};">
          ${chargeText !== '—' ? `<span class="num">${chargeText}</span>` : '—'}
        </td>
        <td style="text-align:center;color:${entry.displayReduction > 0 ? '#15803d' : '#333'};font-weight:${entry.displayReduction > 0 ? '600' : 'normal'};">
          ${reductionText !== '—' ? `<span class="num">${reductionText}</span>` : '—'}
        </td>
        <td style="text-align:center;font-weight:bold;color:${entry.runningBalance < 0 ? '#15803d' : '#1e293b'};">
          <span class="num">${entry.runningBalance < 0 ? `${fmtNum(Math.abs(entry.runningBalance))} ${currency.symbol} (دائن)` : `${fmtNum(entry.runningBalance)} ${currency.symbol}`}</span>
        </td>
      </tr>
    `;
    const yb = yearBreaks.get(index);
    if (yb) html += yearBreakRowHtml(t, yb, currency, 4);
  });

  return html;
}

/**
 * المولد الموحد لطباعة كشف الحساب
 */
export async function generateAccountStatementHTML(data: AccountStatementData, previewStyles?: ResolvedPrintStyles): Promise<string> {
  const mode = data.mode || 'simple';
  const isSimple = mode === 'simple';

  const t = previewStyles ?? await resolveInvoiceStyles('account_statement', {
    titleAr: isSimple ? 'كشف حساب' : 'كشف حساب تفصيلي',
    titleEn: isSimple ? 'CUSTOMER STATEMENT' : 'DETAILED CUSTOMER STATEMENT',
  });

  const ledgerResult: CanonicalCustomerLedgerResult = data.ledgerResult || {
    allEntries: (data.transactions || []).map((t, idx) => ({
      id: `t-${idx}`,
      date: t.date,
      type: (t.type as any) || (t.debit > 0 ? 'contract' : 'cash_payment'),
      category: t.debit > 0 ? 'charge' : 'cash_payment',
      sourceTable: 'legacy',
      sourceId: String(idx),
      reference: t.reference || '—',
      description: t.description || '—',
      notes: t.notes || '—',
      debitEffect: t.debit || 0,
      cashPaymentEffect: t.credit || 0,
      nonCashAdjustmentEffect: 0,
      balanceEffect: (t.debit || 0) - (t.credit || 0),
      runningBalance: t.balance || 0,
      displayCharge: t.debit || 0,
      displayReduction: t.credit || 0,
      isInformationalOnly: false,
    })),
    displayedEntries: (data.transactions || []).map((t, idx) => ({
      id: `t-${idx}`,
      date: t.date,
      type: (t.type as any) || (t.debit > 0 ? 'contract' : 'cash_payment'),
      category: t.debit > 0 ? 'charge' : 'cash_payment',
      sourceTable: 'legacy',
      sourceId: String(idx),
      reference: t.reference || '—',
      description: t.description || '—',
      notes: t.notes || '—',
      debitEffect: t.debit || 0,
      cashPaymentEffect: t.credit || 0,
      nonCashAdjustmentEffect: 0,
      balanceEffect: (t.debit || 0) - (t.credit || 0),
      runningBalance: t.balance || 0,
      displayCharge: t.debit || 0,
      displayReduction: t.credit || 0,
      isInformationalOnly: false,
    })),
    totals: {
      totalCustomerCharges: data.statistics?.totalDebits || 0,
      cashPayments: data.statistics?.totalCredits || 0,
      generalDiscounts: 0,
      purchaseOffsets: 0,
      friendCompanyOffsets: 0,
      otherNonCashCredits: 0,
      totalNonCashAdjustments: 0,
      finalBalance: data.statistics?.balance || 0,
      repaymentPercentage: 100,
      informationalContractDiscounts: 0,
      informationalStopAdjustments: 0,
      debtBreakdown: {
        contracts: data.statistics?.totalDebits || 0,
        salesInvoices: 0,
        printedInvoices: 0,
        compositeTasks: 0,
        otherDebts: 0,
      },
    },
    openingBalance: 0,
    endingBalance: data.statistics?.balance || 0,
  };

  const entries = ledgerResult.displayedEntries || [];
  // مجاميع الفترة المطبوعة فقط: الرصيد السابق + المستحقات - المدفوع - التسويات = الرصيد النهائي
  const totals = ledgerResult.periodTotals ?? ledgerResult.totals;
  const openingBalance = ledgerResult.openingBalance || 0;
  const isPeriod = openingBalance !== 0 || !!data.endDate;
  const finalBalance = ledgerResult.endingBalance;

  const periodText = data.startDate
    ? `من <span class="num" dir="ltr">${formatDate(data.startDate)}</span> ${data.endDate ? `إلى <span class="num" dir="ltr">${formatDate(data.endDate)}</span>` : 'حتى الآن'}`
    : data.endDate
      ? `من بداية التعامل إلى <span class="num" dir="ltr">${formatDate(data.endDate)}</span>`
      : 'من بداية التعامل حتى الآن';
  // تاريخ اليوم بالتوقيت المحلي (toISOString يعطي تاريخ UTC فيظهر أمس بعد منتصف الليل)
  const now = new Date();
  const printDate = formatDate(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`);

  let tableHeaderHtml = '';
  let tableRowsHtml = '';

  if (isSimple) {
    tableHeaderHtml = `
      <tr>
        <th style="width:5%">#</th>
        <th style="width:12%">التاريخ</th>
        <th style="width:41%">البيان والتفاصيل</th>
        <th style="width:14%">المستحق (+)</th>
        <th style="width:14%">المدفوع (-)</th>
        <th style="width:14%">الرصيد المتبقي</th>
      </tr>
    `;
    tableRowsHtml = generateSimpleStatementRows(t, entries, data.currency);
  } else {
    tableHeaderHtml = `
      <tr>
        <th style="width:4%">#</th>
        <th style="width:11%">التاريخ</th>
        <th style="width:14%">نوع الحركة</th>
        <th style="width:31%">البيان والمرجع</th>
        <th style="width:13%">مستحق (+)</th>
        <th style="width:13%">سداد / تسوية (-)</th>
        <th style="width:14%">الرصيد التراكمي</th>
      </tr>
    `;
    tableRowsHtml = generateDetailedStatementRows(t, entries, data.currency);
  }

  // بطاقات الملخص النهائي
  const balanceStateText = finalBalance > 0
    ? 'المبلغ المتبقي المطلوب من العميل'
    : finalBalance < 0
    ? 'رصيد دائن لصالح العميل'
    : 'الحساب مسدد بالكامل (الرصيد: 0)';

  // تفصيل المدفوع حسب الطريقة (نقدي / تحويل بنكي / مقايضة ...) ومجموعه = إجمالي المدفوع
  const paidByKind = sumPaymentsByKind(entries);
  const kindsTotal = (Object.values(paidByKind) as number[]).reduce((a, b) => a + b, 0);
  const unclassified = Math.round((totals.cashPayments - kindsTotal) * 100) / 100;
  if (Math.abs(unclassified) > 0.01) paidByKind.other += unclassified;
  const paidParts = (Object.keys(paidByKind) as PayKind[])
    .filter((k) => Math.abs(paidByKind[k]) > 0.01)
    .map((k) => `<div style="display:flex;justify-content:space-between;gap:8px;"><span style="color:#475569;">${PAY_KIND_LABEL[k]}</span><span class="num">${fmtNum(paidByKind[k])} ${data.currency.symbol}</span></div>`);
  const paidBreakdownHtml = paidParts.length > 1
    ? `<div style="margin-top:5px;padding-top:5px;border-top:1px dashed #cbd5e1;font-size:9.5px;color:#334155;display:grid;gap:2px;">${paidParts.join('')}</div>`
    : '';

  // عدد البطاقات ثابت في صف واحد (لا تنزل بطاقة الرصيد وحدها لسطر جديد)
  const summaryCardCount = 3 + (openingBalance !== 0 ? 1 : 0) + (totals.totalNonCashAdjustments > 0 ? 1 : 0);
  const summaryBoxesHtml = `
    <div class="statement-summary-box" style="margin-top:16px;border:2px solid ${t.primaryColor};border-radius:8px;overflow:hidden;page-break-inside:avoid;break-inside:avoid;">
      <div style="background:${t.primaryColor};color:${t.totalText};padding:9px 16px;font-weight:bold;font-size:${t.headerFontSize}px;">
        <span>ملخص الحساب المالي</span>
      </div>
      <div style="padding:12px 16px;background:#fff;">
        <div style="display:grid;grid-template-columns:repeat(${summaryCardCount}, minmax(0, 1fr));gap:10px;margin-bottom:6px;align-items:start;">
          ${openingBalance !== 0 ? `
          <div style="background:#f8fafc;padding:9px 12px;border-radius:6px;border:1px solid #e2e8f0;">
            <div style="font-size:10px;color:#64748b;font-weight:600;">رصيد سابق مرحّل</div>
            <div style="font-size:15px;font-weight:bold;color:#475569;margin-top:3px;">
              <span class="num">${fmtNum(Math.abs(openingBalance))} ${data.currency.symbol}${openingBalance < 0 ? ' (دائن)' : ''}</span>
            </div>
          </div>
          ` : ''}

          <div style="background:#f8fafc;padding:9px 12px;border-radius:6px;border:1px solid #e2e8f0;">
            <div style="font-size:10px;color:#64748b;font-weight:600;">${isPeriod ? 'مستحقات الفترة' : 'إجمالي المستحقات'}</div>
            <div style="font-size:15px;font-weight:bold;color:#b91c1c;margin-top:3px;">
              <span class="num">${fmtNum(totals.totalCustomerCharges)} ${data.currency.symbol}</span>
            </div>
          </div>

          <div style="background:#f8fafc;padding:9px 12px;border-radius:6px;border:1px solid #e2e8f0;">
            <div style="font-size:10px;color:#64748b;font-weight:600;">${isPeriod ? 'المدفوع خلال الفترة' : 'إجمالي المدفوع'}</div>
            <div style="font-size:15px;font-weight:bold;color:#15803d;margin-top:3px;">
              <span class="num">${fmtNum(totals.cashPayments)} ${data.currency.symbol}</span>
            </div>
            ${paidBreakdownHtml}
          </div>

          ${totals.totalNonCashAdjustments > 0 ? `
          <div style="background:#f8fafc;padding:9px 12px;border-radius:6px;border:1px solid #e2e8f0;">
            <div style="font-size:10px;color:#64748b;font-weight:600;">التسويات والمقاصة</div>
            <div style="font-size:15px;font-weight:bold;color:#0891b2;margin-top:3px;">
              <span class="num">${fmtNum(totals.totalNonCashAdjustments)} ${data.currency.symbol}</span>
            </div>
          </div>
          ` : ''}

          <div style="background:#f8fafc;padding:9px 12px;border-radius:6px;border:1px solid #e2e8f0;">
            <div style="font-size:10px;color:#64748b;font-weight:600;">${balanceStateText}</div>
            <div style="font-size:16px;font-weight:900;color:#111827;margin-top:3px;">
              <span class="num">${fmtNum(Math.abs(finalBalance))} ${data.currency.symbol}</span>
            </div>
          </div>

        </div>

        <div class="statement-words" style="margin-top:8px;text-align:center;font-size:11px;color:#475569;font-weight:600;border-top:1px solid #e2e8f0;padding-top:6px;">
          المبلغ كتابةً: ${numberToArabicWords(Math.abs(finalBalance))} ${data.currency.writtenName} ${finalBalance < 0 ? '(رصيد دائن لصالح العميل)' : finalBalance === 0 ? '(خالص المسدد)' : '(مستحق السداد)'}
        </div>
        ${t.footerText ? `<div class="statement-thanks">${t.footerText}</div>` : ''}
      </div>
    </div>
  `;

  const bodyContent = `
    <!-- Table -->
    <table class="items-table" style="font-size:${t.bodyFontSize - 1}px;width:100%;border-collapse:collapse;">
      <thead>
        ${tableHeaderHtml}
      </thead>
      <tbody>
        ${tableRowsHtml}
        <!-- الملخص آخر صف في جدول الحركات: الصفوف لا تنقسم، فلا يتوزع الملخص على صفحتين -->
        <tr class="statement-summary-row"><td colspan="${isSimple ? 6 : 7}" style="padding:0 !important;border:none !important;background:#fff !important;">${summaryBoxesHtml}</td></tr>
      </tbody>
    </table>
  `;

  const customerHtml = generateCustomerHTML(t, {
    label: 'بيانات العميل',
    name: data.customerData.name,
    company: data.customerData.company,
    phone: data.customerData.phone,
    statsCards: `
      <div class="stat-card">
        <div class="stat-value">${entries.length}</div>
        <div class="stat-label">حركة مالية</div>
      </div>
      <div class="stat-card">
        <div class="stat-value">${totals.repaymentPercentage}%</div>
        <div class="stat-label">نسبة تسوية الحساب</div>
      </div>
    `,
  });

  const extraCSS = `
    .items-table td { font-size: ${t.bodyFontSize - 1}px; padding: 6px 4px; border: 1px solid #cbd5e1; }
    .items-table th { font-size: ${t.bodyFontSize - 1}px; padding: 8px 4px; background: ${t.primaryColor}; color: ${t.totalText}; }
    .statement-summary-box { page-break-inside: avoid !important; break-inside: avoid !important; }
    .items-table tr { page-break-inside: avoid !important; break-inside: avoid !important; }
    .items-table tr:last-child { page-break-after: avoid !important; break-after: avoid !important; }
    .items-table tr:nth-last-child(-n+2) { page-break-after: avoid !important; break-after: avoid !important; }
    /* رقم الصفحة الصحيح يطبعه المتصفح أسفل كل صفحة؛ التذييل المكرر يحمل نصاً ثابتاً «صفحة 1 من 1» فيُخفى */
    body .print-pagination-shell .u-page-number, body .print-pagination-shell .page-number { display: none !important; }
    .items-table tr.statement-summary-row, .items-table tr.statement-summary-row > td { page-break-inside: avoid !important; break-inside: avoid !important; }
    .statement-summary-box .statement-words { margin-top: 6px !important; padding-top: 5px !important; }
    /* تحسينات بصرية: حدود أخف، محاذاة عمودية، أرقام بخط موحد (html body.os-doc لتتقدم على سمة الطباعة العامة) */
    html body.os-doc .items-table tr:nth-child(n) > td { border: none !important; border-bottom: 1px solid #e5e7eb !important; vertical-align: middle !important; padding: 6px 6px !important; }
    html body.os-doc .items-table tr:nth-child(n) > td + td { border-inline-start: 1px solid #f1f5f9 !important; }
    html body.os-doc .items-table tr:nth-child(n) > th { white-space: nowrap !important; padding: 9px 6px !important; vertical-align: middle !important; letter-spacing: 0 !important; }
    html body.os-doc .items-table tr.statement-summary-row:nth-child(n) > td { border: none !important; padding: 0 !important; }
    html body.os-doc .items-table td.c-idx .num { font-weight: 500 !important; color: #94a3b8 !important; font-size: 9px !important; }
    /* عبارة الشكر تُطبع داخل الملخص فلا تنتقل وحدها إلى صفحة جديدة */
    html body.os-doc .u-closing-message { display: none !important; }
    /* المبالغ: العملة بعد الرقم (على اليسار). .num عامّةً ltr فتقلب الترتيب؛ التواريخ تحمل dir="ltr" صريحاً فلا تتأثر */
    html body.os-doc span.num:not([dir]) { direction: rtl !important; unicode-bidi: isolate !important; }
    html body.os-doc .pay-method { font-size: 8.5px !important; font-weight: 500 !important; color: #64748b !important; }
    /* فراغ 25mm أسفل المحتوى كان يدفع صفحة أخيرة فارغة عند الطباعة */
    @media print { html body.os-doc .main-content { padding-bottom: 0 !important; } }
    html body.os-doc .statement-thanks { text-align: center; font-size: 10px; font-weight: 600; color: #6b7280; margin-top: 6px; }
    html body.os-doc .items-table tr.year-break-row:nth-child(n) > td { border-top: 1px solid #94a3b8 !important; border-bottom: 1px solid #94a3b8 !important; }
  `;

  return wrapInDocument(t, {
    title: `${isSimple ? 'كشف حساب' : 'كشف حساب تفصيلي'} - ${data.customerData.name}`,
    headerMetaHtml: `
      ${!isSimple ? 'نوع الكشف: <strong>كشف حساب تفصيلي</strong><br/>' : ''}
      الفترة: ${periodText}<br/>
      تاريخ الطباعة: <span class="num" dir="ltr">${printDate}</span>
    `,
    customerHtml,
    bodyContent,
    extraCSS,
    autoPrint: data.autoPrint,
  });
}
