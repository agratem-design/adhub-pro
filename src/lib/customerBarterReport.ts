import { formatLedgerDate } from '@/lib/canonicalCustomerLedger';
import {
  printUnifiedDocument,
  escHtml,
  docMoney,
  docDate,
  type DocSection,
  type UnifiedDoc,
} from '@/lib/unifiedDocument';
import type { BarterExecutedRow, CustomerBarterReportData } from '@/lib/customerBarterSummary';

export interface BuildCustomerBarterReportInput {
  customerName: string;
  customerCompany?: string | null;
  customerPhone?: string | null;
  friendCompanyName?: string | null;
  hasFriendCompany?: boolean;
  periodLabel: string;
  report: CustomerBarterReportData;
  reportDate?: Date;
}

interface GroupedExecutedOperation {
  operationId: string;
  date: string;
  sourceLabel: string;
  targets: string[];
  notes: string;
  reference: string;
  amount: number;
}

function groupExecutedOperations(rows: BarterExecutedRow[]): GroupedExecutedOperation[] {
  const map = new Map<string, GroupedExecutedOperation>();
  rows.forEach((r) => {
    const key = r.operationId || r.id;
    let g = map.get(key);
    if (!g) {
      g = {
        operationId: key,
        date: r.date,
        sourceLabel: r.sourceLabel,
        targets: [],
        notes: r.notes,
        reference: r.reference,
        amount: 0,
      };
      map.set(key, g);
    }
    if (r.targetLabel && !g.targets.includes(r.targetLabel)) {
      g.targets.push(r.targetLabel);
    }
    if (g.notes === '—' && r.notes && r.notes !== '—') g.notes = r.notes;
    if (g.reference === '—' && r.reference && r.reference !== '—') g.reference = r.reference;
    g.amount = Math.round((g.amount + r.amount) * 100) / 100;
  });
  return Array.from(map.values()).sort(
    (a, b) => (a.date || '').localeCompare(b.date || '') || a.operationId.localeCompare(b.operationId)
  );
}

function formatBoardsCount(n: number): string {
  if (n === 1) return 'لوحة واحدة';
  if (n === 2) return 'لوحتان';
  if (n >= 3 && n <= 10) return `${n} لوحات`;
  return `${n} لوحة`;
}

function formatBalanceStatusLabel(status: 'balanced' | 'for_us' | 'for_them'): string {
  if (status === 'balanced') return 'متعادل تماماً';
  if (status === 'for_us') return 'لصالحنا (أخذ منا أكثر)';
  return 'لصالحه (أخذنا منه أكثر)';
}

const ORDINALS = ['أولاً', 'ثانياً', 'ثالثاً', 'رابعاً', 'خامساً', 'سادساً'];

/**
 * بناء مستند تقرير المقايضات الموحد (مرتّب هيكلياً بدون تكرار وقابل للطباعة PDF)
 */
export function buildCustomerBarterPrintDoc(input: BuildCustomerBarterReportInput): UnifiedDoc {
  const {
    customerName,
    customerCompany,
    customerPhone,
    friendCompanyName,
    hasFriendCompany = false,
    periodLabel,
    report,
    reportDate = new Date(),
  } = input;
  const { summary, executedRows, purchaseRows, friendRows, friendContracts, customerContracts } = report;
  const groupedOps = groupExecutedOperations(executedRows);
  const statusLabel = formatBalanceStatusLabel(summary.balanceStatus);

  const rawSections: Array<DocSection & { rawTitle: string }> = [];

  // 1. الملخص التنفيذي ومقارنة التوازن (جدول واحد جامع بلا تكرار)
  const overviewRows: Array<Record<string, string | number | boolean>> = [];
  if (hasFriendCompany || summary.friendTotal > 0 || summary.friendCount > 0) {
    overviewRows.push({
      item: 'عقود إيجار الشركة الصديقة <span class="os-muted">(ما أخذناه منه)</span>',
      count: `${summary.friendCount} عقد`,
      used: docMoney(summary.friendUsed),
      available: `<span class="${summary.friendAvailable > 0.01 ? 'os-amt' : 'os-muted'}">${docMoney(summary.friendAvailable)}</span>`,
      total: `<span class="os-amt">${docMoney(summary.friendTotal)}</span>`,
    });
  }
  overviewRows.push({
    item: 'فواتير المشتريات <span class="os-muted">(ما أخذناه منه)</span>',
    count: `${summary.purchaseCount} فاتورة`,
    used: docMoney(summary.purchaseUsed),
    available: `<span class="${summary.purchaseAvailable > 0.01 ? 'os-amt' : 'os-muted'}">${docMoney(summary.purchaseAvailable)}</span>`,
    total: `<span class="os-amt">${docMoney(summary.purchaseTotal)}</span>`,
  });
  if (summary.executedOther > 0) {
    overviewRows.push({
      item: 'مقايضات مباشرة دون مصدر <span class="os-muted">(ما أخذناه منه)</span>',
      count: '—',
      used: docMoney(summary.executedOther),
      available: '<span class="os-muted">0 د.ل</span>',
      total: `<span class="os-amt">${docMoney(summary.executedOther)}</span>`,
    });
  }
  overviewRows.push({
    item: 'العقود التي أخذها منا العميل <span class="os-muted">(ما أخذه منا)</span>',
    count: `${summary.customerContractsCount} عقد`,
    used: '—',
    available: '—',
    total: `<strong>${docMoney(summary.customerContractsTotal)}</strong>`,
    _isGroupHeader: true,
  });

  rawSections.push({
    rawTitle: `ملخص المقايضات ومقارنة التوازن — ${statusLabel}`,
    aside:
      summary.balanceStatus === 'balanced'
        ? 'متعادل (0 د.ل)'
        : `الفرق: ${docMoney(Math.abs(summary.balanceDiff))}`,
    columns: [
      { key: 'item', header: 'البند', align: 'right' },
      { key: 'count', header: 'العدد', width: '13%' },
      { key: 'used', header: 'المستخدم', width: '16%' },
      { key: 'available', header: 'المتاح', width: '16%' },
      { key: 'total', header: 'الإجمالي', width: '17%' },
    ],
    rows: overviewRows,
    footer: [
      {
        label: `إجمالي ما أخذناه منه (مستخدم ${docMoney(summary.totalUsed)} · متاح ${docMoney(summary.totalAvailable)})`,
        value: docMoney(summary.combinedTotal),
        labelSpan: 4,
      },
      {
        label: `إجمالي ما أخذه منا (${summary.customerContractsCount} عقد)`,
        value: docMoney(summary.customerContractsTotal),
        labelSpan: 4,
      },
      {
        label: `صافي التوازن — ${statusLabel}${summary.barterCoveragePct != null ? ` (نسبة التغطية ${summary.barterCoveragePct}%)` : ''}`,
        value: docMoney(Math.abs(summary.balanceDiff)),
        labelSpan: 4,
      },
    ],
  });

  // 2. إيجارات الشركة الصديقة — بالعقود الكاملة
  if (hasFriendCompany || friendContracts.length > 0) {
    rawSections.push({
      rawTitle: `عقود إيجار الشركة الصديقة (${summary.friendCount} عقد${friendRows.length ? ` · ${formatBoardsCount(friendRows.length)}` : ''})`,
      aside: docMoney(summary.friendTotal),
      empty: 'لا توجد عقود إيجار شركة صديقة خلال هذه الفترة.',
      columns: [
        { key: 'idx', header: '#', width: '5%' },
        { key: 'date', header: 'التاريخ', width: '12%' },
        { key: 'contract', header: 'العقد / نوع الإعلان', width: '28%' },
        { key: 'details', header: 'العميل وعدد اللوحات', align: 'right' },
        { key: 'cost', header: 'قيمة العقد', width: '13%' },
        { key: 'used', header: 'المستخدم', width: '13%' },
        { key: 'available', header: 'المتاح', width: '13%' },
      ],
      rows: friendContracts.map((c, idx) => {
        const contractTitle = c.contractNumber
          ? `<strong>#${c.contractNumber}</strong>${c.adType ? ` <span class="os-muted">— ${escHtml(c.adType)}</span>` : ''}`
          : '—';
        const boardsInfo = formatBoardsCount(c.boardsCount);
        const detailLine = c.contractCustomer
          ? `${escHtml(c.contractCustomer)} <span class="os-muted">(${escHtml(boardsInfo)})</span>`
          : escHtml(boardsInfo);
        return {
          idx: idx + 1,
          date: `<bdi dir="ltr">${escHtml(formatLedgerDate(c.date))}</bdi>`,
          contract: contractTitle,
          details: detailLine,
          cost: docMoney(c.cost),
          used: docMoney(c.used),
          available: `<span class="${c.available > 0.01 ? 'os-amt' : 'os-muted'}">${docMoney(c.available)}</span>`,
        };
      }),
      footer: friendContracts.length
        ? [
            {
              label: `إجمالي عقود الصديقة (مستخدم ${docMoney(summary.friendUsed)} · متاح ${docMoney(summary.friendAvailable)})`,
              value: docMoney(summary.friendTotal),
              labelSpan: 6,
            },
          ]
        : undefined,
    });
  }

  // 3. فواتير المشتريات
  if (purchaseRows.length > 0 || (!hasFriendCompany && friendContracts.length === 0)) {
    rawSections.push({
      rawTitle: `فواتير المشتريات (${summary.purchaseCount} فاتورة)`,
      aside: docMoney(summary.purchaseTotal),
      empty: 'لا توجد فواتير مشتريات خلال هذه الفترة.',
      columns: [
        { key: 'idx', header: '#', width: '6%' },
        { key: 'date', header: 'التاريخ', width: '13%' },
        { key: 'title', header: 'الفاتورة والبيان', align: 'right' },
        { key: 'total', header: 'الإجمالي', width: '15%' },
        { key: 'used', header: 'المستخدم', width: '15%' },
        { key: 'available', header: 'المتاح', width: '15%' },
      ],
      rows: purchaseRows.map((r, idx) => ({
        idx: idx + 1,
        date: `<bdi dir="ltr">${escHtml(formatLedgerDate(r.date))}</bdi>`,
        title: `${escHtml(r.title)}${r.invoiceNumber !== '—' ? ` <span class="os-muted">(#${escHtml(r.invoiceNumber)})</span>` : ''}`,
        total: docMoney(r.total),
        used: docMoney(r.used),
        available: `<span class="${r.available > 0.01 ? 'os-amt' : 'os-muted'}">${docMoney(r.available)}</span>`,
      })),
      footer: purchaseRows.length
        ? [
            {
              label: `إجمالي المشتريات (مستخدم ${docMoney(summary.purchaseUsed)} · متاح ${docMoney(summary.purchaseAvailable)})`,
              value: docMoney(summary.purchaseTotal),
              labelSpan: 5,
            },
          ]
        : undefined,
    });
  }

  // 4. العقود التي أخذها منا العميل خلال الفترة
  if (customerContracts.length > 0) {
    rawSections.push({
      rawTitle: `العقود التي أخذها منا العميل (${summary.customerContractsCount} عقد)`,
      aside: docMoney(summary.customerContractsTotal),
      columns: [
        { key: 'idx', header: '#', width: '6%' },
        { key: 'date', header: 'التاريخ', width: '15%' },
        { key: 'contract', header: 'رقم العقد / نوع الإعلان', align: 'right' },
        { key: 'total', header: 'قيمة العقد', width: '20%' },
      ],
      rows: customerContracts.map((c, idx) => ({
        idx: idx + 1,
        date: `<bdi dir="ltr">${escHtml(formatLedgerDate(c.date))}</bdi>`,
        contract: c.contractNumber
          ? `<strong>#${c.contractNumber}</strong>${c.adType ? ` <span class="os-muted">— ${escHtml(c.adType)}</span>` : ''}`
          : '—',
        total: `<span class="os-amt">${docMoney(c.total)}</span>`,
      })),
      footer: [
        {
          label: `إجمالي العقود التي أخذها منا (${summary.customerContractsCount} عقد)`,
          value: docMoney(summary.customerContractsTotal),
          labelSpan: 3,
        },
      ],
    });
  }

  // 5. دفعات المقايضة المسجلة بالفترة (تُعرض فقط عند وجود عمليات)
  if (groupedOps.length > 0) {
    rawSections.push({
      rawTitle: `دفعات المقايضة المسجلة خلال الفترة (${groupedOps.length} عملية)`,
      aside: docMoney(summary.executedPaymentsTotal),
      columns: [
        { key: 'idx', header: '#', width: '5%' },
        { key: 'date', header: 'التاريخ', width: '13%' },
        { key: 'source', header: 'المصدر', width: '15%' },
        { key: 'target', header: 'الوجهة', width: '20%' },
        { key: 'notes', header: 'البيان / الملاحظات', align: 'right' },
        { key: 'amount', header: 'المبلغ', width: '15%' },
      ],
      rows: groupedOps.map((op, idx) => ({
        idx: idx + 1,
        date: `<bdi dir="ltr">${escHtml(formatLedgerDate(op.date))}</bdi>`,
        source: escHtml(op.sourceLabel),
        target: escHtml(op.targets.join('، ') || 'على الحساب'),
        notes: escHtml(
          op.reference && op.reference !== '—' && !op.notes.includes(op.reference)
            ? `${op.notes} (مرجع: ${op.reference})`
            : op.notes
        ),
        amount: `<span class="os-amt">${docMoney(op.amount)}</span>`,
      })),
      footer: [
        {
          label: `إجمالي دفعات المقايضة المسجلة بالفترة (${groupedOps.length} عملية)`,
          value: docMoney(summary.executedPaymentsTotal),
          labelSpan: 5,
        },
      ],
    });
  }

  const sections: DocSection[] = rawSections.map(({ rawTitle, ...sec }, idx) => ({
    ...sec,
    title: `${ORDINALS[idx] || `${idx + 1}`}: ${rawTitle}`,
  }));

  return {
    title: 'تقرير المقايضات والتوازن',
    subtitle: `${periodLabel}`,
    pageTitle: `تقرير المقايضات - ${customerName} (${periodLabel})`,
    meta: [
      { label: 'فترة التقرير', value: escHtml(periodLabel) },
      { label: 'تاريخ الإصدار', value: docDate(reportDate) },
    ],
    info: [
      { label: 'العميل', value: escHtml(customerName) },
      ...(customerCompany && customerCompany !== customerName
        ? [{ label: 'الشركة', value: escHtml(customerCompany) }]
        : []),
      ...(friendCompanyName ? [{ label: 'الشركة الصديقة', value: escHtml(friendCompanyName) }] : []),
      { label: 'نطاق الفترة', value: escHtml(periodLabel) },
      {
        label: 'حالة التوازن',
        value:
          summary.balanceStatus === 'balanced'
            ? 'متعادل تماماً'
            : `${statusLabel} (${docMoney(Math.abs(summary.balanceDiff))})`,
      },
    ],
    total: {
      label: `إجمالي المقايضات (${escHtml(periodLabel)})`,
      value: docMoney(summary.combinedTotal),
    },
    sections,
    notes:
      'يعرض التقرير جميع بنود المقايضة خلال الفترة المحددة فقط دون تكرار، مع مقارنة مباشرة بين العقود التي أخذها العميل منا وما أخذناه منه (عقود الشركة الصديقة مجمّعة بالعقد الكامل + فواتير المشتريات).',
    signatures: [{ label: 'إعداد المحاسبة' }, { label: 'اعتماد الإدارة' }],
  };
}

/**
 * فتح معاينة الطباعة الموحدة وتصدير PDF لتقرير المقايضات
 */
export async function printCustomerBarterReport(input: BuildCustomerBarterReportInput): Promise<void> {
  const doc = buildCustomerBarterPrintDoc(input);
  await printUnifiedDocument('account_statement', doc, {
    driveFolder: 'billing-statements',
    phone: input.customerPhone || undefined,
  });
}
