import { formatLedgerDate } from '@/lib/canonicalCustomerLedger';
import { isBarterPayment, toIsoDay } from '@/lib/customerBarterSummary';
import {
  docDate,
  docMoney,
  escHtml,
  printUnifiedDocument,
  type DocSection,
  type UnifiedDoc,
} from '@/lib/unifiedDocument';

const round2 = (n: number): number => Math.round((Number(n) || 0) * 100) / 100;

export type InventoryPeriodPreset =
  | 'all'
  | 'year'
  | 'last_2_years'
  | 'last_6_months'
  | 'last_3_months'
  | 'this_month'
  | 'custom';

export type InventoryMethodFilter = 'all' | 'non_barter' | 'barter';
export type InventoryViewMode = 'grouped' | 'detailed';

export interface InventoryPaymentInput {
  id: string;
  customer_name?: string | null;
  amount?: number | string | null;
  paid_at?: string | null;
  created_at?: string | null;
  method?: string | null;
  reference?: string | null;
  notes?: string | null;
  entry_type?: string | null;
  contract_number?: number | string | null;
  distributed_payment_id?: string | null;
  composite_task_id?: string | null;
  sales_invoice_id?: string | null;
  printed_invoice_id?: string | null;
  purchase_invoice_id?: string | null;
  collector_name?: string | null;
}

export interface InventoryContractRef {
  Contract_Number: number | string;
  'Ad Type'?: string | null;
  ad_type?: string | null;
}

export interface InventoryFriendRentalRef {
  id?: string | number;
  contract_number?: number | string | null;
  used_as_payment?: number | string | null;
  updated_at?: string | null;
}

export interface InventoryDateRange {
  startDate: string;
  endDate: string;
  label: string;
}

export interface InventoryRow {
  id: string;
  date: string;
  isDistributed: boolean;
  itemsCount: number;
  entryTypeLabel: string;
  method: string;
  isBarter: boolean;
  targetSummary: string;
  reference: string;
  notes: string;
  amount: number;
  kind: 'receipt' | 'debt' | 'credit';
}

export interface MethodBreakdownItem {
  method: string;
  count: number;
  total: number;
  pct: number;
}

export interface YearlyBreakdownItem {
  year: string;
  count: number;
  total: number;
}

export interface PaymentsInventoryResult {
  rows: InventoryRow[];
  rawCount: number;
  operationsCount: number;
  distributedGroupsCount: number;
  totalReceipts: number;
  totalBarterReceipts: number;
  totalCashAndBankReceipts: number;
  totalDebts: number;
  totalCredits: number;
  methodBreakdown: MethodBreakdownItem[];
  yearlyBreakdown: YearlyBreakdownItem[];
}

const RECEIPT_ENTRY_TYPES = new Set(['receipt', 'payment', 'account_payment', 'general_debit']);
const EXCLUDED_INVOICE_TYPES = new Set([
  'invoice',
  'purchase_invoice',
  'sales_invoice',
  'printed_invoice',
]);

const dmy = (iso: string) => (iso ? iso.split('-').reverse().join('/') : '—');

const pad2 = (n: number) => String(n).padStart(2, '0');

function shiftMonthsIso(base: Date, monthsDelta: number): string {
  const d = new Date(base.getFullYear(), base.getMonth() + monthsDelta, base.getDate());
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/**
 * استخراج السنوات المتاحة من سجل الدفعات
 */
export function extractPaymentsAvailableYears(payments: InventoryPaymentInput[]): number[] {
  const years = new Set<number>([new Date().getFullYear()]);
  (payments || []).forEach((p) => {
    const day = toIsoDay(p.paid_at || p.created_at);
    if (!day) return;
    const y = Number(day.slice(0, 4));
    if (y >= 1990 && y <= 2100) years.add(y);
  });
  return Array.from(years).sort((a, b) => b - a);
}

/**
 * حساب نطاق التواريخ والعنوان المقروء لأي خيار فترة جرد
 */
export function resolveInventoryPeriodRange(
  preset: InventoryPeriodPreset,
  options: {
    selectedYear?: number;
    customFrom?: string;
    customTo?: string;
    now?: Date;
  } = {}
): InventoryDateRange {
  const now = options.now ?? new Date();
  const curYear = now.getFullYear();
  const todayIso = `${curYear}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;

  if (preset === 'year') {
    const y = options.selectedYear ?? curYear;
    return { startDate: `${y}-01-01`, endDate: `${y}-12-31`, label: `سنة ${y}` };
  }
  if (preset === 'last_2_years') {
    const startYear = curYear - 1;
    return {
      startDate: `${startYear}-01-01`,
      endDate: `${curYear}-12-31`,
      label: `سنتان (${startYear} – ${curYear})`,
    };
  }
  if (preset === 'last_6_months') {
    const from = shiftMonthsIso(now, -6);
    return {
      startDate: from,
      endDate: todayIso,
      label: `آخر 6 أشهر (${dmy(from)} – ${dmy(todayIso)})`,
    };
  }
  if (preset === 'last_3_months') {
    const from = shiftMonthsIso(now, -3);
    return {
      startDate: from,
      endDate: todayIso,
      label: `آخر 3 أشهر (${dmy(from)} – ${dmy(todayIso)})`,
    };
  }
  if (preset === 'this_month') {
    const from = `${curYear}-${pad2(now.getMonth() + 1)}-01`;
    return {
      startDate: from,
      endDate: todayIso,
      label: `الشهر الحالي (${pad2(now.getMonth() + 1)}/${curYear})`,
    };
  }
  if (preset === 'custom') {
    const from = (options.customFrom || '').trim();
    const to = (options.customTo || '').trim();
    if (from && to) return { startDate: from, endDate: to, label: `من ${dmy(from)} إلى ${dmy(to)}` };
    if (from) return { startDate: from, endDate: '', label: `من ${dmy(from)}` };
    if (to) return { startDate: '', endDate: to, label: `حتى ${dmy(to)}` };
    return { startDate: '', endDate: '', label: 'فترة مخصصة (كل الفترات)' };
  }
  return { startDate: '', endDate: '', label: 'كل الفترات' };
}

function inRange(isoDay: string, startDate: string, endDate: string): boolean {
  if (!startDate && !endDate) return true;
  if (!isoDay) return false;
  if (startDate && isoDay < startDate) return false;
  if (endDate && isoDay > endDate) return false;
  return true;
}

function resolveTarget(
  p: InventoryPaymentInput,
  adTypeMap: Map<number, string>
): string {
  if (p.composite_task_id) {
    return p.contract_number ? `أمر عمل (عقد #${p.contract_number})` : 'أمر عمل';
  }
  if (p.sales_invoice_id) return 'فاتورة مبيعات';
  if (p.printed_invoice_id) return 'فاتورة طباعة';
  if (p.purchase_invoice_id) return 'فاتورة مشتريات';
  const cNum = Number(p.contract_number);
  if (cNum > 0) {
    const ad = adTypeMap.get(cNum);
    return ad ? `عقد #${cNum} (${ad})` : `عقد #${cNum}`;
  }
  return 'على الحساب';
}

function classifyKind(p: InventoryPaymentInput): 'receipt' | 'debt' | 'credit' {
  const et = String(p.entry_type || 'payment').trim().toLowerCase();
  const amt = Number(p.amount) || 0;
  if (et === 'debt') return 'debt';
  if (et === 'general_credit' || amt < 0) return 'credit';
  return 'receipt';
}

function entryTypeArabic(p: InventoryPaymentInput): string {
  const et = String(p.entry_type || 'payment').trim().toLowerCase();
  switch (et) {
    case 'receipt':
      return 'إيصال';
    case 'account_payment':
      return 'دفعة حساب';
    case 'debt':
      return 'دين سابق';
    case 'general_credit':
      return 'صادر / مسترد';
    case 'general_debit':
      return 'وارد عام';
    default:
      return 'دفعة';
  }
}

const isInventoryBarter = (p: InventoryPaymentInput): boolean =>
  isBarterPayment({
    method: p.method,
    entry_type: p.entry_type,
    amount: p.amount,
    purchase_invoice_id: p.purchase_invoice_id,
    notes: p.notes,
  });

/**
 * اكتشاف الدفعات الموزعة التي مصدرها مقايضة (حتى لو سُجّلت تاريخياً بطريقة «نقدي» دون ملاحظات)
 * عبر:
 * 1) وجود أي بند داخل نفس الدفعة الموزعة يحمل طريقة/ملاحظة مقايضة أو فاتورة مشتريات.
 * 2) تطابق المبلغ الإجمالي وتوقيت الإنشاء (created_at) مع تحديث إيجارات الشركة الصديقة (updated_at) ضمن نافذة زمنية قصيرة.
 */
function detectBarterOperationIds(
  payments: InventoryPaymentInput[],
  friendRentals: InventoryFriendRentalRef[] = []
): Map<string, string> {
  const barterReasons = new Map<string, string>();
  const opGroups = new Map<
    string,
    { items: InventoryPaymentInput[]; total: number; createdMs: number | null; explicitBarter: boolean }
  >();

  payments.forEach((p, idx) => {
    const et = String(p.entry_type || 'payment').trim().toLowerCase();
    if (EXCLUDED_INVOICE_TYPES.has(et)) return;
    const opKey = p.distributed_payment_id
      ? `d-${String(p.distributed_payment_id).trim()}`
      : `s-${p.id || idx}`;
    const amt = Number(p.amount) || 0;
    const createdMs = p.created_at ? Date.parse(String(p.created_at)) : Number.NaN;
    const g = opGroups.get(opKey) || {
      items: [],
      total: 0,
      createdMs: null,
      explicitBarter: false,
    };
    g.items.push(p);
    if (amt > 0) g.total = round2(g.total + amt);
    if (!Number.isNaN(createdMs) && (g.createdMs === null || createdMs < g.createdMs)) {
      g.createdMs = createdMs;
    }
    if (isInventoryBarter(p)) g.explicitBarter = true;
    opGroups.set(opKey, g);
  });

  // 1. أي دفعة موزعة يحتوي أي بند منها على مقايضة تُعد مقايضة بالكامل
  opGroups.forEach((g, opKey) => {
    if (g.explicitBarter) {
      barterReasons.set(opKey, '');
    }
  });

  // 2. مطابقة عقود إيجارات الشركة الصديقة المستخدمة مع الدفعات الموزعة المسجلة بالتوقيت والمبلغ نفسه
  if (friendRentals.length > 0) {
    const contractUsedMap = new Map<number, { used: number; updatedMs: number }>();
    friendRentals.forEach((r) => {
      const cNum = Number(r.contract_number);
      const used = Number(r.used_as_payment) || 0;
      const updMs = r.updated_at ? Date.parse(String(r.updated_at)) : Number.NaN;
      if (used <= 0 || Number.isNaN(updMs)) return;
      const key = cNum > 0 ? cNum : -1;
      const prev = contractUsedMap.get(key) || { used: 0, updatedMs: updMs };
      prev.used = round2(prev.used + used);
      if (updMs > prev.updatedMs) prev.updatedMs = updMs;
      contractUsedMap.set(key, prev);
    });

    const MAX_MATCH_WINDOW_MS = 120_000; // دقيقتان كحد أقصى بين تحديث الإيجار وإنشاء سطور الدفعة
    contractUsedMap.forEach((info, cNum) => {
      // البحث عن أقرب دفعة لم تُصنَّف بعد كمقايضة وتطابق المبلغ والتوقيت
      let bestKey: string | null = null;
      let bestDelta = Infinity;
      let alreadyMatchedExplicit = false;

      opGroups.forEach((g, opKey) => {
        if (Math.abs(g.total - info.used) > 0.01) return;
        if (g.createdMs === null) return;
        const delta = Math.abs(g.createdMs - info.updatedMs);
        if (delta > MAX_MATCH_WINDOW_MS) return;
        if (barterReasons.has(opKey)) {
          alreadyMatchedExplicit = true;
          return;
        }
        if (delta < bestDelta) {
          bestDelta = delta;
          bestKey = opKey;
        }
      });

      if (!alreadyMatchedExplicit && bestKey) {
        barterReasons.set(
          bestKey,
          cNum > 0 ? `مقايضة من إيجار شركة صديقة (عقد #${cNum})` : 'مقايضة من إيجار شركة صديقة'
        );
      }
    });
  }

  return barterReasons;
}

/**
 * حساب بيانات جرد وكشف الدفعات والإيصالات خلال الفترة المحددة
 */
export function computePaymentsInventory(
  payments: InventoryPaymentInput[],
  options: {
    startDate?: string;
    endDate?: string;
    methodFilter?: InventoryMethodFilter;
    viewMode?: InventoryViewMode;
    sortAscending?: boolean;
    contracts?: InventoryContractRef[];
    friendRentals?: InventoryFriendRentalRef[];
  } = {}
): PaymentsInventoryResult {
  const {
    startDate = '',
    endDate = '',
    methodFilter = 'all',
    viewMode = 'grouped',
    sortAscending = true,
    contracts = [],
    friendRentals = [],
  } = options;

  const adTypeMap = new Map<number, string>();
  contracts.forEach((c) => {
    const num = Number(c.Contract_Number);
    const ad = String(c['Ad Type'] || c.ad_type || '').trim();
    if (num > 0 && ad && !adTypeMap.has(num)) adTypeMap.set(num, ad);
  });

  // اكتشاف عمليات المقايضة على مستوى كامل السجل قبل التصفية حتى لا يُفقد أي ربط بين البنود
  const barterOpReasons = detectBarterOperationIds(payments || [], friendRentals);
  const getOpKey = (p: InventoryPaymentInput, idx: number) =>
    p.distributed_payment_id
      ? `d-${String(p.distributed_payment_id).trim()}`
      : `s-${p.id || idx}`;

  // 1. تصفية السجلات ضمن النطاق ونوع الدفع
  const filteredEntries: Array<{ p: InventoryPaymentInput; opKey: string; isBarter: boolean; barterHint: string }> = [];
  (payments || []).forEach((p, idx) => {
    const et = String(p.entry_type || 'payment').trim().toLowerCase();
    if (EXCLUDED_INVOICE_TYPES.has(et)) return;
    const day = toIsoDay(p.paid_at || p.created_at);
    if (!inRange(day, startDate, endDate)) return;

    const opKey = getOpKey(p, idx);
    const barter = barterOpReasons.has(opKey) || isInventoryBarter(p);
    if (methodFilter === 'barter' && !barter) return;
    if (methodFilter === 'non_barter' && barter) return;
    filteredEntries.push({
      p,
      opKey,
      isBarter: barter,
      barterHint: barterOpReasons.get(opKey) || '',
    });
  });

  // 2. بناء الصفوف (مجمّعة حسب distributed_payment_id أو تفصيلية)
  const groupedMap = new Map<string, typeof filteredEntries>();
  const standalone: typeof filteredEntries = [];

  filteredEntries.forEach((entry) => {
    const distId = entry.p.distributed_payment_id
      ? String(entry.p.distributed_payment_id).trim()
      : '';
    if (viewMode === 'grouped' && distId) {
      const list = groupedMap.get(distId) || [];
      list.push(entry);
      groupedMap.set(distId, list);
    } else {
      standalone.push(entry);
    }
  });

  const rows: InventoryRow[] = [];

  groupedMap.forEach((entries, distId) => {
    const first = entries[0].p;
    const day = toIsoDay(first.paid_at || first.created_at);
    const sumAmount = round2(entries.reduce((s, x) => s + (Number(x.p.amount) || 0), 0));
    const targets: string[] = [];
    entries.forEach((x) => {
      const t = resolveTarget(x.p, adTypeMap);
      if (t && !targets.includes(t)) targets.push(t);
    });
    const barter = entries.some((x) => x.isBarter);
    const method = barter ? 'مقايضة' : String(first.method || 'نقدي').trim() || 'نقدي';
    const ref = entries.map((x) => String(x.p.reference || '').trim()).find(Boolean) || '—';
    const existingNote = entries.map((x) => String(x.p.notes || '').trim()).find(Boolean) || '';
    const hint = entries.map((x) => x.barterHint).find(Boolean) || '';
    const note = existingNote || hint || '—';
    rows.push({
      id: `dist-${distId}`,
      date: day,
      isDistributed: true,
      itemsCount: entries.length,
      entryTypeLabel: `دفعة موزعة (${entries.length})`,
      method,
      isBarter: barter,
      targetSummary: targets.join('، ') || 'على الحساب',
      reference: ref,
      notes: note,
      amount: sumAmount,
      kind: classifyKind(first),
    });
  });

  standalone.forEach(({ p, isBarter: barter, barterHint }, idx) => {
    const day = toIsoDay(p.paid_at || p.created_at);
    const method = barter ? 'مقايضة' : String(p.method || 'نقدي').trim() || 'نقدي';
    const note = String(p.notes || '').trim() || barterHint || '—';
    rows.push({
      id: String(p.id || `row-${idx}`),
      date: day,
      isDistributed: Boolean(p.distributed_payment_id),
      itemsCount: 1,
      entryTypeLabel: entryTypeArabic(p),
      method,
      isBarter: barter,
      targetSummary: resolveTarget(p, adTypeMap),
      reference: String(p.reference || '').trim() || '—',
      notes: note,
      amount: round2(Number(p.amount) || 0),
      kind: classifyKind(p),
    });
  });

  rows.sort((a, b) => {
    const cmp = (a.date || '').localeCompare(b.date || '') || a.id.localeCompare(b.id);
    return sortAscending ? cmp : -cmp;
  });

  // 3. حساب إجماليات الجرد (دائماً متطابقة بغض النظر عن وضع العرض)
  let totalReceipts = 0;
  let totalBarterReceipts = 0;
  let totalCashAndBankReceipts = 0;
  let totalDebts = 0;
  let totalCredits = 0;

  const opIds = new Set<string>();
  const distIds = new Set<string>();
  const methodMap = new Map<string, { opIds: Set<string>; total: number }>();
  const yearMap = new Map<string, { opIds: Set<string>; total: number }>();

  filteredEntries.forEach(({ p, opKey, isBarter: barter }) => {
    const et = String(p.entry_type || 'payment').trim().toLowerCase();
    const amt = Number(p.amount) || 0;
    opIds.add(opKey);
    if (p.distributed_payment_id) distIds.add(String(p.distributed_payment_id));

    if (et === 'debt') {
      totalDebts += Math.abs(amt);
      return;
    }
    if (et === 'general_credit' || amt < 0) {
      totalCredits += Math.abs(amt);
      return;
    }
    if (RECEIPT_ENTRY_TYPES.has(et) || amt > 0) {
      totalReceipts += amt;
      if (barter) totalBarterReceipts += amt;
      else totalCashAndBankReceipts += amt;

      const methodLabel = barter ? 'مقايضة' : String(p.method || 'نقدي').trim() || 'نقدي';
      const mEntry = methodMap.get(methodLabel) || { opIds: new Set<string>(), total: 0 };
      mEntry.opIds.add(opKey);
      mEntry.total += amt;
      methodMap.set(methodLabel, mEntry);

      const day = toIsoDay(p.paid_at || p.created_at);
      const yr = day ? day.slice(0, 4) : 'غير محدد';
      const yEntry = yearMap.get(yr) || { opIds: new Set<string>(), total: 0 };
      yEntry.opIds.add(opKey);
      yEntry.total += amt;
      yearMap.set(yr, yEntry);
    }
  });

  const roundedReceipts = round2(totalReceipts);
  const methodBreakdown: MethodBreakdownItem[] = Array.from(methodMap.entries())
    .map(([method, v]) => ({
      method,
      count: v.opIds.size,
      total: round2(v.total),
      pct: roundedReceipts > 0 ? round2((v.total / roundedReceipts) * 100) : 0,
    }))
    .sort((a, b) => b.total - a.total);

  const yearlyBreakdown: YearlyBreakdownItem[] = Array.from(yearMap.entries())
    .map(([year, v]) => ({
      year,
      count: v.opIds.size,
      total: round2(v.total),
    }))
    .sort((a, b) => a.year.localeCompare(b.year));

  return {
    rows,
    rawCount: filteredEntries.length,
    operationsCount: opIds.size,
    distributedGroupsCount: distIds.size,
    totalReceipts: roundedReceipts,
    totalBarterReceipts: round2(totalBarterReceipts),
    totalCashAndBankReceipts: round2(totalCashAndBankReceipts),
    totalDebts: round2(totalDebts),
    totalCredits: round2(totalCredits),
    methodBreakdown,
    yearlyBreakdown,
  };
}

export interface BuildPaymentsInventoryDocInput {
  customerName: string;
  customerPhone?: string | null;
  periodLabel: string;
  methodFilterLabel: string;
  viewMode: InventoryViewMode;
  inventory: PaymentsInventoryResult;
  reportDate?: Date;
}

/**
 * بناء مستند طباعة كشف وجرد الدفعات والإيصالات الموحد
 */
export function buildCustomerPaymentsInventoryDoc(
  input: BuildPaymentsInventoryDocInput
): UnifiedDoc {
  const {
    customerName,
    customerPhone,
    periodLabel,
    methodFilterLabel,
    viewMode,
    inventory,
    reportDate = new Date(),
  } = input;

  const sections: DocSection[] = [];

  // 1. ملخص الجرد حسب طريقة الدفع
  if (inventory.methodBreakdown.length > 0) {
    sections.push({
      title: 'ملخص الجرد حسب طريقة الدفع',
      aside: docMoney(inventory.totalReceipts),
      columns: [
        { key: 'method', header: 'طريقة الدفع', align: 'right' },
        { key: 'count', header: 'عدد العمليات', width: '18%' },
        { key: 'pct', header: 'النسبة', width: '16%' },
        { key: 'total', header: 'الإجمالي', width: '22%' },
      ],
      rows: inventory.methodBreakdown.map((m) => ({
        method: escHtml(m.method),
        count: m.count,
        pct: `${m.pct}%`,
        total: `<span class="os-amt">${docMoney(m.total)}</span>`,
      })),
      footer: [
        {
          label: `إجمالي المقبوضات (${inventory.operationsCount} عملية)`,
          value: docMoney(inventory.totalReceipts),
          labelSpan: 3,
        },
      ],
    });
  }

  // 2. التوزيع السنوي عند وجود أكثر من سنة
  if (inventory.yearlyBreakdown.length > 1) {
    sections.push({
      title: 'الجرد السنوي للمقبوضات',
      aside: `${inventory.yearlyBreakdown.length} سنوات`,
      columns: [
        { key: 'year', header: 'السنة', width: '25%' },
        { key: 'count', header: 'عدد العمليات', width: '25%' },
        { key: 'total', header: 'إجمالي المقبوضات', align: 'right' },
      ],
      rows: inventory.yearlyBreakdown.map((y) => ({
        year: `<strong>${escHtml(y.year)}</strong>`,
        count: y.count,
        total: `<span class="os-amt">${docMoney(y.total)}</span>`,
      })),
      footer: [
        {
          label: 'الإجمالي الكلي للسنوات',
          value: docMoney(inventory.totalReceipts),
          labelSpan: 2,
        },
      ],
    });
  }

  // 3. كشف الدفعات والإيصالات
  sections.push({
    title:
      viewMode === 'grouped'
        ? `كشف الدفعات والإيصالات — مجمّع (${inventory.rows.length} عملية)`
        : `كشف الدفعات والإيصالات — تفصيلي (${inventory.rows.length} بند)`,
    aside: docMoney(inventory.totalReceipts),
    empty: 'لا توجد دفعات أو إيصالات خلال الفترة المحددة.',
    columns: [
      { key: 'idx', header: '#', width: '5%' },
      { key: 'date', header: 'التاريخ', width: '12%' },
      { key: 'type', header: 'النوع / الطريقة', width: '17%' },
      { key: 'target', header: 'الوجهة / العقود', width: '26%' },
      { key: 'notes', header: 'المرجع / الملاحظات', align: 'right' },
      { key: 'amount', header: 'المبلغ', width: '15%' },
    ],
    rows: inventory.rows.map((r, idx) => {
      const noteText =
        r.reference !== '—' && !r.notes.includes(r.reference)
          ? r.notes !== '—'
            ? `${r.notes} (مرجع: ${r.reference})`
            : `مرجع: ${r.reference}`
          : r.notes;
      return {
        idx: idx + 1,
        date: `<bdi dir="ltr">${escHtml(formatLedgerDate(r.date))}</bdi>`,
        type: `${escHtml(r.entryTypeLabel)}<br/><span class="os-muted">${escHtml(r.method)}</span>`,
        target: escHtml(r.targetSummary),
        notes: escHtml(noteText),
        amount: `<span class="os-amt">${docMoney(r.amount)}</span>`,
      };
    }),
    footer: inventory.rows.length
      ? [
          {
            label: `إجمالي المقبوضات (${inventory.operationsCount} عملية · ${inventory.rawCount} بند)`,
            value: docMoney(inventory.totalReceipts),
            labelSpan: 5,
          },
        ]
      : undefined,
  });

  return {
    title: 'كشف وجرد الدفعات والإيصالات',
    subtitle: `${periodLabel} — ${methodFilterLabel}`,
    pageTitle: `كشف الدفعات والإيصالات - ${customerName} (${periodLabel})`,
    meta: [
      { label: 'فترة الجرد', value: escHtml(periodLabel) },
      { label: 'التصفية', value: escHtml(methodFilterLabel) },
      { label: 'تاريخ الطباعة', value: docDate(reportDate) },
    ],
    info: [
      { label: 'العميل', value: escHtml(customerName) },
      ...(customerPhone
        ? [{ label: 'الهاتف', value: `<bdi dir="ltr">${escHtml(customerPhone)}</bdi>` }]
        : []),
    ],
    total: {
      label: `إجمالي المقبوضات (${escHtml(periodLabel)})`,
      value: docMoney(inventory.totalReceipts),
    },
    summary: [
      { label: 'عدد العمليات / الإيصالات', value: `${inventory.operationsCount} عملية (${inventory.rawCount} بند)` },
      { label: 'نقدي وتحويلات وبنك', value: docMoney(inventory.totalCashAndBankReceipts) },
      { label: 'دفعات المقايضة', value: docMoney(inventory.totalBarterReceipts) },
      ...(inventory.totalDebts > 0
        ? [{ label: 'الديون السابقة بالفترة', value: docMoney(inventory.totalDebts) }]
        : []),
      ...(inventory.totalCredits > 0
        ? [{ label: 'الصادرات والمسترد', value: docMoney(inventory.totalCredits) }]
        : []),
      { label: 'إجمالي المقبوضات', value: docMoney(inventory.totalReceipts) },
    ],
    sections,
    notes:
      'يعرض هذا الكشف جرداً كاملاً للدفعات والإيصالات المسجّلة للعميل خلال الفترة المحددة مع تجميع الدفعات الموزعة وتفصيلها حسب طريقة الدفع والسنة.',
    signatures: [{ label: 'إعداد المحاسبة' }, { label: 'اعتماد الإدارة' }],
  };
}

/**
 * فتح معاينة الطباعة الموحدة وتصدير PDF لكشف وجرد الدفعات والإيصالات
 */
export async function printCustomerPaymentsInventoryReport(
  input: BuildPaymentsInventoryDocInput
): Promise<void> {
  const doc = buildCustomerPaymentsInventoryDoc(input);
  await printUnifiedDocument('account_statement', doc, {
    driveFolder: 'billing-statements',
    phone: input.customerPhone || undefined,
  });
}
