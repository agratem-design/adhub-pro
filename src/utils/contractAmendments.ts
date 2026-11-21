export type AmendmentChange = { field: string; before: unknown; after: unknown };
export type ContractAmendment = {
  id: string;
  contract_number: number;
  amendment_number: number;
  created_at: string;
  changes: AmendmentChange[];
  total_before: number;
  total_after: number;
  currency?: string;
};
export type AmendmentStatus = { enabled: boolean; fullyInstalled: boolean; latestNumber: number; originalSaved: boolean };
export type AmendmentFormatOptions = { billboardNames?: Record<string, string> };

type NormalizedBoardPrice = {
  id: string;
  price: number;
  startDate: string;
  endDate: string;
  printCost: number;
  installationCost: number;
  hasReplacementMeta: boolean;
};

const INTERNAL_NOISE_FIELDS = new Set([
  'design_data',
  'friend_rental_data',
  'base_rent',
  'fee',
  'operating_fee_rate',
  'partnership_operating_fee_rate',
]);

export const escapeDocumentText = (value: unknown): string =>
  String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]!));

export function contractDocumentHeading(contractNumber: string | number, amendmentNumber?: number): string {
  return amendmentNumber && amendmentNumber > 0
    ? `ملحق العقد رقم: ${amendmentNumber} للعقد رقم: ${contractNumber}`
    : `عقد إيجار مواقع إعلانية رقم: ${contractNumber}`;
}

const labels: Record<string, string> = {
  'Customer Name': 'اسم الزبون', customer_id: 'بيانات الزبون', 'Ad Type': 'نوع الإعلان',
  'Contract Date': 'تاريخ بداية العقد', 'End Date': 'تاريخ نهاية العقد', Duration: 'مدة العقد',
  Total: 'إجمالي العقد', 'Total Rent': 'صافي الإيجار', Discount: 'الخصم', base_rent: 'قيمة الإيجار',
  billboard_ids: 'لوحات العقد', billboards_count: 'عدد اللوحات', billboard_prices: 'أسعار اللوحات ومددها',
  installments_data: 'جدول الدفعات', design_data: 'تصاميم اللوحات', contract_currency: 'عملة العقد',
  exchange_rate: 'سعر الصرف', installation_cost: 'تكلفة التركيب', installation_enabled: 'تفعيل التركيب',
  print_cost: 'تكلفة الطباعة', print_cost_enabled: 'تفعيل الطباعة', print_price_per_meter: 'سعر متر الطباعة',
  include_installation_in_price: 'شمول التركيب بالسعر', include_print_in_billboard_price: 'شمول الطباعة بالسعر',
  single_face_billboards: 'اللوحات ذات الوجه الواحد', customer_category: 'فئة التسعير',
  friend_rental_data: 'إيجارات الشركات الصديقة', level_discounts: 'خصومات المستويات', fee: 'رسوم التشغيل',
  operating_fee_rate: 'نسبة التشغيل', partnership_operating_fee_rate: 'تشغيل الشراكات',
};

export function amendmentChangeLabel(field: string): string {
  if (labels[field]) return labels[field];
  if (field.startsWith('installment_') || /^Payment [123]$/.test(field)) return 'توزيع الدفعات';
  if (field.startsWith('duration_') || field === 'pricing_mode' || field === 'use_30_day_month') return 'طريقة احتساب المدة';
  if (field.includes('operating')) return 'إعدادات رسوم التشغيل';
  if (field.startsWith('friend_rental_')) return 'إعدادات الشركات الصديقة';
  return 'إعدادات إضافية بالعقد';
}

const formatNum = (value: number): string => value.toLocaleString('ar-LY', { maximumFractionDigits: 2 });

/** Format a billboard reference using its display name when available. */
export function formatBillboardRef(id: string | number, billboardNames?: Record<string, string>): string {
  const key = String(id).trim();
  if (!key) return '';
  const name = billboardNames?.[key]?.trim();
  return name && name !== key ? `${name} (#${key})` : `#${key}`;
}

const parseIdList = (value: unknown): string[] =>
  String(value ?? '')
    .split(',')
    .map(part => part.trim())
    .filter(Boolean);

const parseJsonArray = (value: unknown): Record<string, unknown>[] | null => {
  if (Array.isArray(value)) return value as Record<string, unknown>[];
  if (typeof value === 'string' && value.trim().startsWith('[')) {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? (parsed as Record<string, unknown>[]) : null;
    } catch {
      return null;
    }
  }
  return null;
};

const normalizeDurationText = (value: unknown): string => {
  const text = String(value ?? '').trim();
  return ['12 شهر', '12 شهراً', '12 شهرا'].includes(text) ? 'سنة كاملة' : text;
};

const toBoardPriceMap = (raw: unknown): Map<string, NormalizedBoardPrice> | null => {
  const arr = parseJsonArray(raw);
  if (!arr) return null;
  const map = new Map<string, NormalizedBoardPrice>();
  for (const item of arr) {
    const id = String(item?.billboardId ?? '').trim();
    if (!id) continue;
    const rawPrice = item.finalPrice ?? item.totalBillboardPrice ?? item.contractPrice ?? 0;
    const price = Number(rawPrice) || 0;
    map.set(id, {
      id,
      price,
      startDate: String(item.startDate ?? ''),
      endDate: String(item.endDate ?? ''),
      printCost: Number(item.printCost ?? 0) || 0,
      installationCost: Number(item.installationCost ?? 0) || 0,
      hasReplacementMeta: Boolean(item._replacement_of || item.carriedFromBillboardId || item.consumedCarryover),
    });
  }
  return map;
};

const boardEntriesEqual = (a: NormalizedBoardPrice | undefined, b: NormalizedBoardPrice | undefined): boolean => {
  if (!a || !b) return false;
  return (
    a.price === b.price &&
    a.startDate === b.startDate &&
    a.endDate === b.endDate &&
    a.printCost === b.printCost &&
    a.installationCost === b.installationCost
  );
};

const formatBoardPriceEntry = (entry: NormalizedBoardPrice, billboardNames?: Record<string, string>): string => {
  const ref = formatBillboardRef(entry.id, billboardNames);
  const dateRange = entry.startDate || entry.endDate ? ` (${entry.startDate || '—'} ← ${entry.endDate || '—'})` : '';
  return `${ref}: ${formatNum(entry.price)}${dateRange}`;
};

const buildBillboardPricesLine = (
  beforeRaw: unknown,
  afterRaw: unknown,
  billboardNames?: Record<string, string>,
): { skip: true } | { label: string; before: string; after: string } | null => {
  const beforeMap = toBoardPriceMap(beforeRaw);
  const afterMap = toBoardPriceMap(afterRaw);
  if (!beforeMap || !afterMap) return null;

  const allIds = Array.from(new Set([...beforeMap.keys(), ...afterMap.keys()]));
  const changedIds = allIds.filter(id => !boardEntriesEqual(beforeMap.get(id), afterMap.get(id)));

  if (changedIds.length === 0) return { skip: true };

  const removed = changedIds.filter(id => beforeMap.has(id) && !afterMap.has(id));
  const added = changedIds.filter(id => !beforeMap.has(id) && afterMap.has(id));
  const modified = changedIds.filter(id => beforeMap.has(id) && afterMap.has(id));

  const beforeParts = [...modified, ...removed].map(id => formatBoardPriceEntry(beforeMap.get(id)!, billboardNames));
  const afterParts = [...modified, ...added].map(id => formatBoardPriceEntry(afterMap.get(id)!, billboardNames));

  return {
    label: amendmentChangeLabel('billboard_prices'),
    before: beforeParts.length ? beforeParts.join(' · ') : 'لا يوجد',
    after: afterParts.length ? afterParts.join(' · ') : 'تمت الإزالة',
  };
};

const formatObjectValue = (obj: Record<string, unknown>): string => {
  const keys = Object.keys(obj);
  if (!keys.length) return 'لا يوجد';
  if ('amount' in obj || 'type' in obj) {
    const amt = obj.amount != null ? formatNum(Number(obj.amount) || 0) : '';
    const type = typeof obj.type === 'string' && obj.type ? obj.type : '';
    if (amt && type) return `${amt} (${type})`;
    if (amt) return amt;
    if (type) return type;
  }
  if (typeof obj.name === 'string' && obj.name) return obj.name;
  if (typeof obj.description === 'string' && obj.description) return obj.description;
  return 'بيانات محفوظة';
};

export function amendmentChangeValue(field: string, value: unknown, options?: AmendmentFormatOptions): string {
  if (value == null || value === '') return '—';
  if (typeof value === 'boolean' || ['installation_enabled', 'print_cost_enabled'].includes(field)) {
    return ['true', '1'].includes(String(value)) ? 'مفعّل' : 'غير مفعّل';
  }
  if (typeof value === 'number') return formatNum(value);
  if (field === 'billboard_ids') {
    const ids = parseIdList(value);
    const refs = ids.slice(0, 12).map(id => formatBillboardRef(id, options?.billboardNames));
    return ids.length <= 12 ? refs.join('، ') : `${ids.length} لوحة (${refs.slice(0, 10).join('، ')}…)`;
  }
  if (Array.isArray(value)) {
    return value.length ? `${value.length} ${field === 'installments_data' ? 'دفعات' : field === 'billboard_prices' ? 'لوحات' : 'بنود'}` : 'لا يوجد';
  }
  if (typeof value === 'object') return formatObjectValue(value as Record<string, unknown>);
  const text = String(value);
  return text.length > 160 ? `${text.slice(0, 157)}…` : text;
}

/** Build filtered, human-readable change rows for screen display and print tables. */
export function amendmentChangeLines(
  changes: AmendmentChange[],
  options?: AmendmentFormatOptions,
): Array<{ label: string; before: string; after: string }> {
  const fields = new Set(changes.map(c => c.field));
  const hasInstallments = fields.has('installments_data');
  const hasBillboardIds = fields.has('billboard_ids');
  const hasSubstantive = changes.some(c => !INTERNAL_NOISE_FIELDS.has(c.field));

  const rawLines: Array<{ label: string; before: string; after: string }> = [];

  for (const change of changes) {
    if (hasSubstantive && INTERNAL_NOISE_FIELDS.has(change.field)) continue;
    if (hasInstallments && /^Payment [123]$/.test(change.field)) continue;
    if (hasBillboardIds && change.field === 'billboards_count') continue;
    if (change.field === 'Duration' && normalizeDurationText(change.before) === normalizeDurationText(change.after)) continue;

    if (change.field === 'billboard_prices') {
      const priceLine = buildBillboardPricesLine(change.before, change.after, options?.billboardNames);
      if (priceLine) {
        if (!('skip' in priceLine)) rawLines.push(priceLine);
        continue;
      }
    }

    rawLines.push({
      label: amendmentChangeLabel(change.field),
      before: amendmentChangeValue(change.field, change.before, options),
      after: amendmentChangeValue(change.field, change.after, options),
    });
  }

  return rawLines.filter((line, i) =>
    rawLines.findIndex(other => other.label === line.label && other.before === line.before && other.after === line.after) === i,
  );
}

/** Infer a concise, human-readable cause explaining why this addendum was issued. */
export function inferAmendmentReason(
  amendment: Pick<ContractAmendment, 'changes' | 'total_before' | 'total_after'>,
  options?: AmendmentFormatOptions,
): string {
  const changes = amendment.changes || [];
  const names = options?.billboardNames;
  const reasons: string[] = [];

  const idsChange = changes.find(c => c.field === 'billboard_ids');
  const pricesChange = changes.find(c => c.field === 'billboard_prices');
  const beforePriceMap = pricesChange ? toBoardPriceMap(pricesChange.before) : null;
  const afterPriceMap = pricesChange ? toBoardPriceMap(pricesChange.after) : null;

  let addedSet = new Set<string>();
  let removedSet = new Set<string>();

  if (idsChange) {
    const oldIds = parseIdList(idsChange.before);
    const newIds = parseIdList(idsChange.after);
    const oldSet = new Set(oldIds);
    const newSet = new Set(newIds);
    removedSet = new Set(oldIds.filter(id => !newSet.has(id)));
    addedSet = new Set(newIds.filter(id => !oldSet.has(id)));

    const removedRefs = [...removedSet].map(id => formatBillboardRef(id, names)).join('، ');
    const addedRefs = [...addedSet].map(id => formatBillboardRef(id, names)).join('، ');
    const hasReplacementMeta = afterPriceMap ? [...addedSet].some(id => afterPriceMap.get(id)?.hasReplacementMeta) : false;

    if (removedSet.size > 0 && addedSet.size > 0) {
      const kind = hasReplacementMeta ? 'استبدال لوحة موقوفة' : 'استبدال لوحات';
      reasons.push(`${kind}: ${removedRefs} ← ${addedRefs}`);
    } else if (addedSet.size > 0) {
      reasons.push(`إضافة ${addedSet.size === 1 ? 'لوحة' : `${addedSet.size} لوحات`} (${addedRefs})`);
    } else if (removedSet.size > 0) {
      reasons.push(`إزالة ${removedSet.size === 1 ? 'لوحة' : `${removedSet.size} لوحات`} (${removedRefs})`);
    }
  }

  if (beforePriceMap && afterPriceMap) {
    const rePriced = [...afterPriceMap.keys()].filter(id => {
      if (addedSet.has(id) || removedSet.has(id)) return false;
      const b = beforePriceMap.get(id);
      const a = afterPriceMap.get(id);
      return b != null && a != null && !boardEntriesEqual(b, a);
    });
    if (rePriced.length > 0) {
      const refs = rePriced.slice(0, 4).map(id => formatBillboardRef(id, names)).join('، ');
      reasons.push(`تعديل أسعار/مدد اللوحات (${refs}${rePriced.length > 4 ? '…' : ''})`);
    }
  }

  if (changes.some(c => c.field === 'installments_data' || /^Payment [123]$/.test(c.field))) {
    reasons.push('تعديل جدول الدفعات');
  }
  if (changes.some(c => c.field === 'Discount')) {
    reasons.push('تعديل الخصم');
  }
  if (changes.some(c => c.field === 'Contract Date' || c.field === 'End Date' || (c.field === 'Duration' && normalizeDurationText(c.before) !== normalizeDurationText(c.after)))) {
    reasons.push('تعديل مدة وتواريخ العقد');
  }
  if (changes.some(c => c.field === 'Customer Name' || c.field === 'Ad Type')) {
    reasons.push('تعديل بيانات العقد');
  }
  if (changes.some(c => ['print_cost', 'print_cost_enabled', 'installation_cost', 'installation_enabled'].includes(c.field))) {
    reasons.push('تعديل تكاليف الطباعة/التركيب');
  }

  const delta = Number(amendment.total_after || 0) - Number(amendment.total_before || 0);
  if (reasons.length === 0) {
    if (delta !== 0) return `تعديل مالي على إجمالي العقد (${delta > 0 ? `+${formatNum(delta)}` : formatNum(delta)})`;
    return 'تحديث بيانات داخلية بالعقد (دون أثر مالي)';
  }

  const summary = reasons.join(' · ');
  return delta !== 0 ? `${summary} (${delta > 0 ? `+${formatNum(delta)}` : formatNum(delta)})` : summary;
}

/** Separate A4 pages use the existing contract background and print scaling. */
export function buildAmendmentHistoryPages(
  history: ContractAmendment[],
  background: string,
  contractNumber: string | number,
  options?: AmendmentFormatOptions,
): string {
  const entries = history.filter(row => row.amendment_number > 0).flatMap(row => {
    const lines = amendmentChangeLines(row.changes, options);
    const reason = inferAmendmentReason(row, options);
    return (lines.length ? lines : [{ label: reason, before: formatNum(Number(row.total_before || 0)), after: formatNum(Number(row.total_after || 0)) }]).map(line => ({
      ...line,
      number: row.amendment_number,
      date: new Date(row.created_at).toLocaleDateString('ar-LY', { timeZone: 'Africa/Tripoli' }),
    }));
  });
  const groups: typeof entries[] = [];
  let group: typeof entries = [];
  let units = 0;
  for (const entry of entries) {
    const weight = Math.max(1, Math.ceil(Math.max(entry.label.length, entry.before.length, entry.after.length) / 16)) + 1;
    if (group.length && (group.length >= 10 || units + weight > 24)) { groups.push(group); group = []; units = 0; }
    group.push(entry); units += weight;
  }
  if (group.length) groups.push(group);
  const pages: string[] = [];
  for (const [pageIndex, groupEntries] of groups.entries()) {
    const rows = groupEntries.map(entry => `<tr>${[entry.number, entry.date, entry.label, entry.before, entry.after].map(value => `<td style="padding:24px 18px;border:2px solid #ccc;overflow-wrap:anywhere;vertical-align:top">${escapeDocumentText(value)}</td>`).join('')}</tr>`).join('');
    pages.push(`<div class="print-page contract-amendment-history"><div class="contract-preview-container" style="position:relative;width:2480px;height:3508px;overflow:hidden;background:transparent;direction:rtl;font-family:ContractDoran,Doran,Tajawal,sans-serif;color:#111">
      ${background ? `<img src="${escapeDocumentText(background)}" alt="" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover" />` : ''}
      <div style="position:relative;padding:650px 150px 300px"><h2 style="font-size:64px;margin:0 0 24px">سجل تعديلات العقد رقم ${escapeDocumentText(contractNumber)}</h2>
      <p style="font-size:38px;margin:0 0 40px">الأصل محفوظ، وكل ملحق يمثل نسخة العقد بعد التعديل.</p>
      <table style="width:100%;table-layout:fixed;border-collapse:collapse;font-size:34px;line-height:1.6;background:transparent"><thead><tr>${['الملحق', 'التاريخ', 'التغيير', 'قبل', 'بعد'].map(label => `<th style="padding:22px 12px;border:2px solid #ccc;background:#f5eedb">${label}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>
      <p style="font-size:30px;margin-top:32px">سجل التعديلات · صفحة ${pageIndex + 1}</p></div></div></div>`);
  }
  return pages.join('');
}

/** A signed amendment sheet for each saved change, following the original contract. */
export function buildFormalAmendmentPages(
  history: ContractAmendment[],
  background: string,
  contractNumber: string | number,
  currency: string,
  options?: AmendmentFormatOptions & { includeSigningFields?: boolean },
): string {
  const e = escapeDocumentText;
  return [...history].filter(row => row.amendment_number > 0).sort((a, b) => a.amendment_number - b.amendment_number).map(row => {
    const money = (value: number) => `${Number(value || 0).toLocaleString('ar-LY', { maximumFractionDigits: 2 })} ${row.currency || currency}`;
    const lines = amendmentChangeLines(row.changes, options);
    const reason = inferAmendmentReason(row, options);
    const groups: typeof lines[] = [];
    let group: typeof lines = []; let weight = 0;
    for (const line of lines) {
      const size = Math.max(1, Math.ceil(Math.max(line.before.length, line.after.length, line.label.length) / 24)) + 1;
      if (group.length && (group.length >= 6 || weight + size > 16)) { groups.push(group); group = []; weight = 0; }
      group.push(line); weight += size;
    }
    if (group.length || !groups.length) groups.push(group);
    return groups.map((items, index) => `<div class="print-page contract-formal-amendment" data-amendment="${row.amendment_number}"><div class="contract-preview-container" style="position:relative;width:2480px;height:3508px;overflow:hidden;background:transparent;direction:rtl;font-family:ContractDoran,Doran,Tajawal,sans-serif;color:#171717">
      ${background ? `<img src="${e(background)}" alt="" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover" />` : ''}
      <div style="position:relative;padding:600px 170px 170px;font-size:38px;line-height:1.65">
        <div style="border-bottom:5px solid #b8860b;padding-bottom:24px;margin-bottom:28px"><h1 style="font-size:58px;margin:0">${e(contractDocumentHeading(contractNumber, row.amendment_number))}</h1>
        <p style="margin:12px 0 0;font-size:32px">تاريخ تحرير الملحق: ${e(new Date(row.created_at).toLocaleDateString('ar-LY', { timeZone: 'Africa/Tripoli' }))} · صفحة ${index + 1} من ${groups.length}</p>
        <p style="margin:10px 0 0;font-size:32px"><strong>سبب الملحق:</strong> ${e(reason)}</p></div>
        ${index === 0 ? `<p style="margin:0 0 28px;text-align:justify">إلحاقاً بالعقد رقم ${e(contractNumber)}، ونظراً لما استجد من متطلبات تنفيذ الإعلان وما اقتضاه ذلك من تعديل نطاق الأعمال، يُحرّر هذا الملحق بين طرفي العقد لتوثيق التعديلات المبينة أدناه، ويُعتمد بتوقيعه من الطرفين.</p>
        <h2 style="font-size:42px;margin:18px 0">أولاً: القيمة المالية للعقد بعد التعديل</h2>
        <div style="display:flex;gap:22px;margin:20px 0 32px">${[['القيمة السابقة للعقد', money(row.total_before)], ['القيمة الجديدة للعقد', money(row.total_after)], ['فرق التعديل', money(row.total_after - row.total_before)]].map(([label, value]) => `<div style="flex:1;border:2px solid #b8860b;padding:24px;background:#faf6e9"><div style="font-size:30px">${label}</div><strong style="font-size:44px">${e(value)}</strong></div>`).join('')}</div>
        <p style="font-size:30px;margin:0 0 28px">القيمة الجديدة تحل محل إجمالي العقد السابق؛ ولا تُضاف إليه مرة أخرى. فرق التعديل لا يمثل الرصيد المتبقي للسداد.</p>` : '<p>تابع تفاصيل التغييرات الخاصة بهذا الملحق.</p>'}
        <h2 style="font-size:42px;margin:20px 0">${index === 0 ? 'ثانياً: ' : ''}بيان التغييرات</h2>
        <table style="width:100%;table-layout:fixed;border-collapse:collapse;font-size:32px;line-height:1.5;background:transparent"><thead><tr>${['البند المعدّل', 'قبل التعديل', 'بعد التعديل'].map(t => `<th style="border:2px solid #ccc;background:#f5eedb;padding:18px">${t}</th>`).join('')}</tr></thead><tbody>${items.map(line => `<tr>${[line.label, line.before, line.after].map(v => `<td style="border:2px solid #ccc;padding:18px;vertical-align:top;overflow-wrap:anywhere">${e(v)}</td>`).join('')}</tr>`).join('') || '<tr><td colspan="3" style="padding:24px">تحديث بيانات العقد وفق النسخة المحفوظة.</td></tr>'}</tbody></table>
        ${index === groups.length - 1 ? `<h2 style="font-size:42px;margin:32px 0 12px">ثالثاً: استمرار أحكام العقد</h2><p style="margin:0">يُعد هذا الملحق جزءاً مكملاً للعقد الأصلي، وتبقى البنود التي لم يرد تعديلها سارية. وعند تعارض بند معدّل مع نسخة سابقة، يُعمل بالتعديل الأحدث المعتمد من الطرفين في حدود ذلك البند.</p>
        ${options?.includeSigningFields === false ? '' : `<div style="display:flex;justify-content:space-between;border-top:2px solid #b8860b;margin-top:42px;padding-top:24px;font-size:34px"><div>الطرف الأول: الشركة<br/>الاسم: ................................<br/>التوقيع: ..............................</div><div>الطرف الثاني: الزبون<br/>الاسم: ................................<br/>التوقيع: ..............................</div></div>`}` : '<p style="font-size:30px">يتبع في الصفحة التالية من الملحق نفسه.</p>'}
      </div></div></div>`).join('');
  }).join('');
}
