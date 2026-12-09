import {
  computeFriendRentalsWithEffectiveUsed,
} from '@/lib/canonicalCustomerLedger';

const CREDIT_ENTRY_TYPES = new Set([
  'receipt',
  'payment',
  'account_payment',
  'general_credit',
]);

const round2 = (n: number): number => Math.round((Number(n) || 0) * 100) / 100;

export type BarterRawRecord = Record<string, unknown>;

export interface BarterPaymentInput extends BarterRawRecord {
  id?: string | number;
  method?: string | null;
  entry_type?: string | null;
  amount?: number | string | null;
  paid_at?: string | null;
  created_at?: string | null;
  distributed_payment_id?: string | null;
  purchase_invoice_id?: string | null;
  composite_task_id?: string | null;
  sales_invoice_id?: string | null;
  printed_invoice_id?: string | null;
  contract_number?: number | string | null;
  notes?: string | null;
  reference?: string | null;
}

export interface BarterPurchaseInvoiceInput extends BarterRawRecord {
  id?: string | number;
  invoice_number?: string | null;
  invoice_name?: string | null;
  invoice_date?: string | null;
  created_at?: string | null;
  total_amount?: number | string | null;
  used_as_payment?: number | string | null;
  notes?: string | null;
  is_deleted?: boolean | null;
  status?: string | null;
}

export interface BarterFriendRentalInput extends BarterRawRecord {
  id?: string | number;
  contract_number?: number | string | null;
  billboard_id?: number | string | null;
  billboard_name?: string | null;
  friend_rental_cost?: number | string | null;
  customer_rental_price?: number | string | null;
  used_as_payment?: number | string | null;
  start_date?: string | null;
  created_at?: string | null;
  billboards?: { Billboard_Name?: string | null } | null;
}

export interface BarterContractInput extends BarterRawRecord {
  Contract_Number?: number | string | null;
  'Contract Date'?: string | null;
  'Ad Type'?: string | null;
  'Customer Name'?: string | null;
  ad_type?: string | null;
  Total?: number | string | null;
  'Total Rent'?: number | string | null;
  start_date?: string | null;
  created_at?: string | null;
  friend_rental_data?: unknown;
}

/**
 * استخراج تاريخ بصيغة YYYY-MM-DD مع مراعاة فروق التوقيت المحلي عند وجود طابع زمني UTC
 */
export function toIsoDay(raw: unknown): string {
  if (!raw) return '';
  const s = String(raw).trim();
  const bareMatch = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (bareMatch) {
    return `${bareMatch[1]}-${bareMatch[2].padStart(2, '0')}-${bareMatch[3].padStart(2, '0')}`;
  }
  // صيغة Postgres «2026-01-01 10:00:00+00» لا يقرأها Date مباشرة: نكمل الإزاحة إلى ±HH:00
  const parsed = new Date(s.replace(' ', 'T').replace(/([+-]\d{2})$/, '$1:00'));
  if (!Number.isNaN(parsed.getTime())) {
    const hasExplicitTz = /(Z|[+-]\d{2}(:?\d{2})?)$/i.test(s);
    if (hasExplicitTz) {
      // حقول التاريخ (بداية الإيجار/تاريخ الفاتورة) تُخزَّن كمنتصف ليل محلي محوّل إلى UTC
      // (مثل 21:00Z من متصفح +03 أو 22:00Z من +02)؛ هذه القيم تعني اليوم التالي دائماً.
      if (
        parsed.getUTCMinutes() === 0 &&
        parsed.getUTCSeconds() === 0 &&
        parsed.getUTCMilliseconds() === 0 &&
        parsed.getUTCHours() >= 20
      ) {
        const next = new Date(parsed.getTime() + (24 - parsed.getUTCHours()) * 3_600_000);
        return next.toISOString().slice(0, 10);
      }
      // الطوابع الزمنية الفعلية تُحوَّل دائماً إلى توقيت طرابلس بغض النظر عن توقيت الجهاز
      try {
        const parts = new Intl.DateTimeFormat('en-CA', {
          timeZone: 'Africa/Tripoli',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
        }).formatToParts(parsed);
        const y = parts.find((p) => p.type === 'year')?.value;
        const m = parts.find((p) => p.type === 'month')?.value;
        const d = parts.find((p) => p.type === 'day')?.value;
        if (y && m && d) return `${y}-${m}-${d}`;
      } catch {
        // fallback to local calendar getters
      }
    }
    const y = parsed.getFullYear();
    const m = String(parsed.getMonth() + 1).padStart(2, '0');
    const d = String(parsed.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  const match = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (!match) return '';
  return `${match[1]}-${match[2].padStart(2, '0')}-${match[3].padStart(2, '0')}`;
}

function inDateRange(dateStr: string, startDate?: string, endDate?: string): boolean {
  const from = toIsoDay(startDate);
  const to = toIsoDay(endDate);
  if (!from && !to) return true;
  if (!dateStr) return false;
  if (from && dateStr < from) return false;
  if (to && dateStr > to) return false;
  return true;
}

/**
 * التحقق من أن السطر يمثل دفعة مقايضة دائنة صالحة (بطريقة المقايضة أو مرتبطة بمصدر مقايضة)
 */
export function isBarterPayment(payment: BarterPaymentInput | null | undefined): boolean {
  if (!payment) return false;
  const entryType = String(payment.entry_type || 'payment').trim().toLowerCase();
  if (!CREDIT_ENTRY_TYPES.has(entryType)) return false;
  if ((Number(payment.amount) || 0) <= 0) return false;

  const method = String(payment.method || '').trim().toLowerCase();
  const notes = String(payment.notes || '');
  return (
    method === 'مقايضة' ||
    method === 'barter' ||
    Boolean(payment.purchase_invoice_id) ||
    notes.includes('مقايضة')
  );
}

function classifyBarterPaymentSource(payment: BarterPaymentInput): 'purchase' | 'friend' | 'other' {
  const notes = String(payment?.notes || '');
  if (
    payment?.purchase_invoice_id ||
    notes.includes('فاتورة مشتريات') ||
    notes.includes('PUR-')
  ) {
    return 'purchase';
  }
  if (
    notes.includes('مقايضة من إيجار') ||
    notes.includes('إيجار لوحة') ||
    notes.includes('ايجار لوحة') ||
    notes.includes('شركة صديقة')
  ) {
    return 'friend';
  }
  return 'other';
}

const SOURCE_LABELS: Record<'purchase' | 'friend' | 'other', string> = {
  purchase: 'فاتورة مشتريات',
  friend: 'إيجار شركة صديقة',
  other: 'مقايضة',
};

function resolvePaymentTargetLabel(payment: BarterPaymentInput): string {
  if (payment?.composite_task_id) {
    return payment?.contract_number ? `أمر عمل (عقد #${payment.contract_number})` : 'أمر عمل';
  }
  if (payment?.sales_invoice_id) return 'فاتورة مبيعات';
  if (payment?.printed_invoice_id) return 'فاتورة طباعة';
  if (payment?.contract_number) return `عقد #${payment.contract_number}`;
  if (payment?.purchase_invoice_id) return 'فاتورة مشتريات';
  return 'على الحساب';
}

export interface CustomerBarterSummaryOptions {
  startDate?: string;
  endDate?: string;
}

export interface CustomerBarterSources {
  payments?: BarterPaymentInput[];
  purchaseInvoices?: BarterPurchaseInvoiceInput[];
  friendRentals?: BarterFriendRentalInput[];
  contracts?: BarterContractInput[];
  /** عقود إضافية مرتبطة بإيجارات الشركة الصديقة لعرض نوع الإعلان (لا يُستخرج منها friend_rental_data) */
  extraContracts?: BarterContractInput[];
  linkedFriendCompanyName?: string | null;
}

export type BarterBalanceStatus = 'balanced' | 'for_us' | 'for_them';

export interface CustomerBarterSummary {
  /** إجمالي المقايضات بدون تكرار: مصادر المقايضة (مشتريات + صديقة) + الدفعات المباشرة دون مصدر */
  combinedTotal: number;
  /** دفعات المقايضة المسجلة في سجل المدفوعات خلال الفترة */
  executedPaymentsTotal: number;
  /** عدد عمليات المقايضة المسجلة (بحسب distributed_payment_id أو id) */
  executedOperationsCount: number;
  /** تفصيل الدفعات المسجلة حسب المصدر */
  executedFromPurchase: number;
  executedFromFriend: number;
  executedOther: number;

  /** فواتير المشتريات خلال الفترة */
  purchaseTotal: number;
  purchaseUsed: number;
  purchaseAvailable: number;
  purchaseCount: number;

  /** إيجارات الشركة الصديقة خلال الفترة */
  friendTotal: number;
  friendUsed: number;
  friendAvailable: number;
  friendCount: number;

  /** إجمالي قيمة مصادر المقايضة (فواتير المشتريات + إيجارات الشركة الصديقة) */
  sourcesTotal: number;
  /** إجمالي المستخدم فعلياً في التسويات خلال الفترة (مستخدم المشتريات + مستخدم الصديقة + المباشر) */
  totalUsed: number;
  /** إجمالي الرصيد المتاح للمقايضة من فواتير المشتريات والإيجارات الصديقة */
  totalAvailable: number;

  /** إجمالي العقود التي أخذها العميل منا خلال الفترة */
  customerContractsTotal: number;
  /** عدد العقود التي أخذها العميل منا خلال الفترة */
  customerContractsCount: number;
  /** الفرق بين ما أخذه منا وما أخذناه منه (عقوده لدينا - إجمالي المقايضات والمشتريات) */
  balanceDiff: number;
  /** حالة التوازن بين الطرفين */
  balanceStatus: BarterBalanceStatus;
  /** نسبة تغطية المقايضات والمشتريات لقيمة العقود التي أخذها منا */
  barterCoveragePct: number | null;
}

export interface BarterExecutedRow {
  id: string;
  operationId: string;
  date: string;
  amount: number;
  sourceKind: 'purchase' | 'friend' | 'other';
  sourceLabel: string;
  targetLabel: string;
  notes: string;
  reference: string;
}

export interface BarterPurchaseRow {
  id: string;
  date: string;
  invoiceNumber: string;
  title: string;
  total: number;
  used: number;
  available: number;
  notes: string;
}

export interface BarterFriendRow {
  id: string;
  date: string;
  contractNumber: number | null;
  adType?: string;
  billboardLabel: string;
  cost: number;
  used: number;
  available: number;
}

/** إيجار شركة صديقة مجمّع على مستوى العقد الكامل (جميع لوحات العقد في سطر واحد) */
export interface BarterFriendContractRow {
  id: string;
  date: string;
  contractNumber: number | null;
  adType?: string;
  contractCustomer?: string;
  boardsCount: number;
  billboardLabels: string[];
  cost: number;
  used: number;
  available: number;
}

/** عقد أخذه العميل منا خلال الفترة (للمقارنة مع ما أخذناه منه) */
export interface BarterCustomerContractRow {
  id: string;
  date: string;
  contractNumber: number | null;
  adType?: string;
  total: number;
}

export interface CustomerBarterReportData {
  summary: CustomerBarterSummary;
  executedRows: BarterExecutedRow[];
  purchaseRows: BarterPurchaseRow[];
  /** تفصيل إيجارات الشركة الصديقة على مستوى اللوحة */
  friendRows: BarterFriendRow[];
  /** إيجارات الشركة الصديقة مجمّعة على مستوى العقد */
  friendContracts: BarterFriendContractRow[];
  /** العقود التي أخذها العميل منا خلال الفترة */
  customerContracts: BarterCustomerContractRow[];
}

/**
 * تجميع صفوف إيجارات اللوحات في عقود كاملة (عقد واحد = سطر واحد)
 */
export function groupFriendRowsByContract(
  rows: BarterFriendRow[],
  contractCustomerMap: Map<number, string> = new Map()
): BarterFriendContractRow[] {
  const groups = new Map<string, BarterFriendContractRow>();
  rows.forEach((r) => {
    const key = r.contractNumber ? `c-${r.contractNumber}` : `r-${r.id}`;
    let g = groups.get(key);
    if (!g) {
      g = {
        id: key,
        date: r.date,
        contractNumber: r.contractNumber,
        adType: r.adType,
        contractCustomer: r.contractNumber ? contractCustomerMap.get(r.contractNumber) : undefined,
        boardsCount: 0,
        billboardLabels: [],
        cost: 0,
        used: 0,
        available: 0,
      };
      groups.set(key, g);
    }
    g.boardsCount += 1;
    if (r.billboardLabel && r.billboardLabel !== '—' && !g.billboardLabels.includes(r.billboardLabel)) {
      g.billboardLabels.push(r.billboardLabel);
    }
    if (r.date && (!g.date || r.date < g.date)) g.date = r.date;
    if (!g.adType && r.adType) g.adType = r.adType;
    g.cost = round2(g.cost + r.cost);
    g.used = round2(g.used + r.used);
    g.available = round2(g.available + r.available);
  });
  return Array.from(groups.values()).sort(
    (a, b) =>
      (a.date || '').localeCompare(b.date || '') ||
      (a.contractNumber || 0) - (b.contractNumber || 0) ||
      a.id.localeCompare(b.id)
  );
}

function parseFriendRentalData(raw: unknown): BarterRawRecord[] {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw.filter((item): item is BarterRawRecord => !!item && typeof item === 'object');
  if (typeof raw === 'string') {
    try {
      const parsed: unknown = JSON.parse(raw);
      return Array.isArray(parsed)
        ? parsed.filter((item): item is BarterRawRecord => !!item && typeof item === 'object')
        : [];
    } catch {
      return [];
    }
  }
  return [];
}

/**
 * استخراج السنوات المتاحة لاختيار فترة المقايضات من جميع مصادر الزبون
 */
export function extractBarterAvailableYears(sources: CustomerBarterSources): number[] {
  const years = new Set<number>([new Date().getFullYear()]);
  const addYear = (raw: unknown) => {
    const day = toIsoDay(raw);
    if (!day) return;
    const y = Number(day.slice(0, 4));
    if (y >= 1990 && y <= 2100) years.add(y);
  };

  (sources.payments || []).forEach((p) => {
    if (isBarterPayment(p)) addYear(p.paid_at || p.created_at);
  });
  (sources.purchaseInvoices || []).forEach((inv) => {
    if (inv?.is_deleted || inv?.status === 'deleted' || inv?.status === 'cancelled') return;
    addYear(inv.invoice_date || inv.created_at);
  });
  (sources.friendRentals || []).forEach((r) => {
    addYear(r.start_date || r.created_at);
  });
  const normalizedLinked = sources.linkedFriendCompanyName?.trim();
  (sources.contracts || []).forEach((c) => {
    const cTotal = Math.max(0, Number(c?.Total ?? c?.['Total Rent'] ?? 0) || 0);
    if (cTotal > 0) {
      addYear(c?.['Contract Date'] || c?.start_date || c?.created_at);
    }
    parseFriendRentalData(c?.friend_rental_data).forEach((item) => {
      const cost = Number(item.friendRentalCost ?? item.friend_rental_cost ?? 0);
      const name = item.friendCompanyName || item.friend_company_name || null;
      if (cost <= 0) return;
      if (normalizedLinked && (!name || String(name).trim() !== normalizedLinked)) return;
      addYear(item.startDate || item.start_date || c?.['Contract Date'] || c?.created_at);
    });
  });

  return Array.from(years).sort((a, b) => b - a);
}

/**
 * حساب ملخص المقايضات مع صفوفها التفصيلية (المنفذة + فواتير المشتريات + إيجارات الشركة الصديقة)
 * خلال سنة أو فترة زمنية محددة دون احتساب مزدوج.
 */
export function computeCustomerBarterReport(
  sources: CustomerBarterSources,
  options: CustomerBarterSummaryOptions = {}
): CustomerBarterReportData {
  const { startDate, endDate } = options;
  const payments = sources.payments || [];
  const purchaseInvoices = sources.purchaseInvoices || [];
  const friendRentals = sources.friendRentals || [];
  const contracts = sources.contracts || [];
  const extraContracts = sources.extraContracts || [];
  const linkedFriendCompanyName = sources.linkedFriendCompanyName || null;

  const contractAdTypeMap = new Map<number, string>();
  const contractCustomerMap = new Map<number, string>();
  [...contracts, ...extraContracts].forEach((c) => {
    const num = Number(c?.Contract_Number);
    const adType = String(c?.['Ad Type'] || c?.ad_type || '').trim();
    if (num > 0 && adType && !contractAdTypeMap.has(num)) {
      contractAdTypeMap.set(num, adType);
    }
    const custName = String(c?.['Customer Name'] || '').trim();
    if (num > 0 && custName && !contractCustomerMap.has(num)) {
      contractCustomerMap.set(num, custName);
    }
  });

  // 1. دفعات المقايضة المنفذة فعلاً في الفترة
  let executedPaymentsTotal = 0;
  let executedFromPurchase = 0;
  let executedFromFriend = 0;
  let executedOther = 0;
  const operationIds = new Set<string>();
  const executedRows: BarterExecutedRow[] = [];

  payments.forEach((p, idx) => {
    if (!isBarterPayment(p)) return;
    const pDate = toIsoDay(p.paid_at || p.created_at);
    if (!inDateRange(pDate, startDate, endDate)) return;

    const amt = Number(p.amount) || 0;
    executedPaymentsTotal += amt;
    const rowId = String(p.id || `exec-${idx}`);
    const operationId = String(p.distributed_payment_id || rowId);
    operationIds.add(operationId);

    const kind = classifyBarterPaymentSource(p);
    if (kind === 'purchase') executedFromPurchase += amt;
    else if (kind === 'friend') executedFromFriend += amt;
    else executedOther += amt;

    executedRows.push({
      id: rowId,
      operationId,
      date: pDate,
      amount: round2(amt),
      sourceKind: kind,
      sourceLabel: SOURCE_LABELS[kind],
      targetLabel: resolvePaymentTargetLabel(p),
      notes: String(p.notes || '').trim() || '—',
      reference: String(p.reference || '').trim() || '—',
    });
  });

  // 2. فواتير المشتريات في الفترة
  let purchaseTotal = 0;
  let purchaseUsed = 0;
  let purchaseAvailable = 0;
  const purchaseRows: BarterPurchaseRow[] = [];

  // المستخدم الفعلي من كل فاتورة مشتريات حسب الدفعات المرتبطة بها (من كامل السجل)
  // لتغطية الحالات التي لم يُحدَّث فيها used_as_payment
  const linkedPurchaseUsed = new Map<string, number>();
  payments.forEach((p) => {
    if (!p?.purchase_invoice_id || !isBarterPayment(p)) return;
    const key = String(p.purchase_invoice_id);
    linkedPurchaseUsed.set(key, (linkedPurchaseUsed.get(key) || 0) + (Number(p.amount) || 0));
  });

  purchaseInvoices.forEach((inv, idx) => {
    if (inv?.is_deleted || inv?.status === 'deleted' || inv?.status === 'cancelled') return;
    const invDate = toIsoDay(inv.invoice_date || inv.created_at);
    if (!inDateRange(invDate, startDate, endDate)) return;

    const total = Math.max(0, Number(inv.total_amount) || 0);
    const dbUsed = Math.max(0, Number(inv.used_as_payment) || 0);
    const linkedUsed = inv.id != null ? linkedPurchaseUsed.get(String(inv.id)) || 0 : 0;
    const used = Math.min(total, Math.max(dbUsed, linkedUsed));
    const available = Math.max(0, round2(total - used));

    purchaseTotal += total;
    purchaseUsed += used;
    purchaseAvailable += available;

    const invNum = String(inv.invoice_number || '').trim() || '—';
    purchaseRows.push({
      id: String(inv.id || `pur-${idx}`),
      date: invDate,
      invoiceNumber: invNum,
      title: String(inv.invoice_name || '').trim() || (invNum !== '—' ? `فاتورة مشتريات #${invNum}` : 'فاتورة مشتريات'),
      total: round2(total),
      used: round2(used),
      available,
      notes: String(inv.notes || '').trim() || '—',
    });
  });

  // 3. إيجارات الشركة الصديقة (مع احتساب الدفعات التاريخية من كامل السجل قبل التصفية الزمنية)
  let friendTotal = 0;
  let friendUsed = 0;
  let friendAvailable = 0;
  const friendRows: BarterFriendRow[] = [];

  const addedFriendBillboardRentals = new Set<string>();
  const addedFriendRentalGroups = new Set<string>();

  computeFriendRentalsWithEffectiveUsed(friendRentals, payments).forEach(
    ({ rental, rentalCost, effectiveUsed, remainingAmount }, idx) => {
      const contractNum = Number(rental.contract_number);
      // تطبيع التاريخ لضمان تطابق مفتاح التكرار مع friend_rental_data مهما اختلفت صيغة التخزين
      const startDateStr = toIsoDay(rental.start_date);
      const billboardId = rental.billboard_id;

      if (contractNum && billboardId) {
        addedFriendBillboardRentals.add(`${contractNum}_${String(billboardId).trim()}`);
      }
      if (contractNum && !Number.isNaN(contractNum)) {
        addedFriendRentalGroups.add(`${contractNum}_${startDateStr}`);
      }

      const rDate = toIsoDay(rental.start_date || rental.created_at);
      if (!inDateRange(rDate, startDate, endDate)) return;
      if (rentalCost <= 0) return;

      friendTotal += rentalCost;
      friendUsed += effectiveUsed;
      friendAvailable += remainingAmount;

      const bbLabel = String(
        rental.billboards?.Billboard_Name ||
          rental.billboard_name ||
          (billboardId ? `لوحة #${billboardId}` : '—')
      ).trim();

      friendRows.push({
        id: String(rental.id || `fr-${idx}`),
        date: rDate,
        contractNumber: contractNum > 0 ? contractNum : null,
        adType: contractNum > 0 ? contractAdTypeMap.get(contractNum) : undefined,
        billboardLabel: bbLabel,
        cost: round2(rentalCost),
        used: round2(effectiveUsed),
        available: round2(remainingAmount),
      });
    }
  );

  // مسار احتياطي للعقود التي تحوي friend_rental_data متطابق مع اسم الشركة الصديقة ولم تُسجل في friend_billboard_rentals
  if (linkedFriendCompanyName) {
    const normalizedLinked = linkedFriendCompanyName.trim();
    contracts.forEach((contract, cIdx) => {
      const items = parseFriendRentalData(contract?.friend_rental_data);
      items.forEach((item, iIdx: number) => {
        const cost = Number(item.friendRentalCost ?? item.friend_rental_cost ?? 0);
        const name = item.friendCompanyName || item.friend_company_name || null;
        if (cost <= 0 || !name || String(name).trim() !== normalizedLinked) return;

        const rawStart = item.startDate || item.start_date || contract?.['Contract Date'] || '';
        const bId = item.billboardId || item.billboard_id || null;
        const contractNum = Number(contract?.Contract_Number);
        const groupKey = `${contractNum}_${toIsoDay(rawStart)}`;

        if (bId && addedFriendBillboardRentals.has(`${contractNum}_${String(bId).trim()}`)) return;
        if (addedFriendRentalGroups.has(groupKey)) return;

        addedFriendRentalGroups.add(groupKey);
        const sDate = toIsoDay(rawStart || contract?.created_at);
        if (!inDateRange(sDate, startDate, endDate)) return;

        friendTotal += cost;
        friendAvailable += cost;

        const bbLabel = String(
          item.billboardName || item.billboard_name || (bId ? `لوحة #${String(bId)}` : '—')
        ).trim();

        friendRows.push({
          id: `fr-contract-${contractNum || cIdx}-${iIdx}`,
          date: sDate,
          contractNumber: contractNum > 0 ? contractNum : null,
          adType: contractNum > 0 ? contractAdTypeMap.get(contractNum) : undefined,
          billboardLabel: bbLabel,
          cost: round2(cost),
          used: 0,
          available: round2(cost),
        });
      });
    });
  }

  // 4. العقود التي أخذها العميل منا خلال الفترة (للمقارنة والتوازن)
  let customerContractsTotal = 0;
  const customerContracts: BarterCustomerContractRow[] = [];
  const seenCustomerContracts = new Set<number>();

  contracts.forEach((c, idx) => {
    const cNum = Number(c?.Contract_Number);
    if (cNum > 0 && seenCustomerContracts.has(cNum)) return;
    const total = Math.max(0, Number(c?.Total ?? c?.['Total Rent'] ?? 0) || 0);
    if (total <= 0) return;
    const cDate = toIsoDay(c?.['Contract Date'] || c?.start_date || c?.created_at);
    if (!inDateRange(cDate, startDate, endDate)) return;
    if (cNum > 0) seenCustomerContracts.add(cNum);

    customerContractsTotal += total;
    const adType = String(c?.['Ad Type'] || c?.ad_type || '').trim() || undefined;
    customerContracts.push({
      id: cNum > 0 ? `cc-${cNum}` : `cc-idx-${idx}`,
      date: cDate,
      contractNumber: cNum > 0 ? cNum : null,
      adType,
      total: round2(total),
    });
  });

  const byDateAsc = (a: { date: string; id: string }, b: { date: string; id: string }) =>
    (a.date || '').localeCompare(b.date || '') || a.id.localeCompare(b.id);
  executedRows.sort(byDateAsc);
  purchaseRows.sort(byDateAsc);
  friendRows.sort(byDateAsc);
  customerContracts.sort(byDateAsc);
  const friendContracts = groupFriendRowsByContract(friendRows, contractCustomerMap);

  const roundedExecuted = round2(executedPaymentsTotal);
  const roundedPurchaseTotal = round2(purchaseTotal);
  const roundedPurchaseUsed = round2(purchaseUsed);
  const roundedPurchaseAvailable = round2(purchaseAvailable);
  const roundedFriendTotal = round2(friendTotal);
  const roundedFriendUsed = round2(friendUsed);
  const roundedFriendAvailable = round2(friendAvailable);
  const roundedExecutedOther = round2(executedOther);
  const roundedCustomerContractsTotal = round2(customerContractsTotal);

  const totalAvailable = round2(roundedPurchaseAvailable + roundedFriendAvailable);
  const sourcesTotal = round2(roundedPurchaseTotal + roundedFriendTotal);
  const totalUsed = round2(roundedPurchaseUsed + roundedFriendUsed + roundedExecutedOther);
  const combinedTotal = round2(sourcesTotal + roundedExecutedOther);

  const balanceDiff = round2(roundedCustomerContractsTotal - combinedTotal);
  const balanceStatus: BarterBalanceStatus =
    Math.abs(balanceDiff) <= 0.01 ? 'balanced' : balanceDiff > 0 ? 'for_us' : 'for_them';
  const barterCoveragePct =
    roundedCustomerContractsTotal > 0
      ? round2((combinedTotal / roundedCustomerContractsTotal) * 100)
      : null;

  return {
    summary: {
      combinedTotal,
      executedPaymentsTotal: roundedExecuted,
      executedOperationsCount: operationIds.size,
      executedFromPurchase: round2(executedFromPurchase),
      executedFromFriend: round2(executedFromFriend),
      executedOther: roundedExecutedOther,
      purchaseTotal: roundedPurchaseTotal,
      purchaseUsed: roundedPurchaseUsed,
      purchaseAvailable: roundedPurchaseAvailable,
      purchaseCount: purchaseRows.length,
      friendTotal: roundedFriendTotal,
      friendUsed: roundedFriendUsed,
      friendAvailable: roundedFriendAvailable,
      friendCount: friendContracts.length,
      sourcesTotal,
      totalUsed,
      totalAvailable,
      customerContractsTotal: roundedCustomerContractsTotal,
      customerContractsCount: customerContracts.length,
      balanceDiff,
      balanceStatus,
      barterCoveragePct,
    },
    executedRows,
    purchaseRows,
    friendRows,
    friendContracts,
    customerContracts,
  };
}

/**
 * حساب إجمالي المقايضات وتفصيلها فقط (واجهة مختصرة)
 */
export function computeCustomerBarterSummary(
  sources: CustomerBarterSources,
  options: CustomerBarterSummaryOptions = {}
): CustomerBarterSummary {
  return computeCustomerBarterReport(sources, options).summary;
}
