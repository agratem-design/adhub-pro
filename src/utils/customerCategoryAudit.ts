import { money, parsePriceSnapshot, priceId, storedRental } from './contractEditMoney';
import { durationName, durationPrice, type PricingDuration } from './pricingDuration';

/**
 * جرد الفئة السعرية: كم تتغير قيمة عقود الزبون لو طُبقت عليها فئة أخرى، كلٌّ حسب مدته.
 * السعر الجديد يُؤخذ من الفئة المختارة فقط — لا رجوع للفئة الافتراضية أو لأسعار ثابتة،
 * وإلا ظهر نقص وهمي عندما لا يوجد المقاس في الفئة.
 */

export interface AuditBillboard {
  ID: number | string;
  Billboard_Name?: string | null;
  Size?: string | null;
  size_id?: number | null;
  Level?: string | null;
  friend_company_id?: string | null;
}

export interface AuditPricingRow {
  size?: string | null;
  size_id?: number | null;
  billboard_level?: string | null;
  customer_category?: string | null;
  one_month?: number | null;
  one_day?: number | null;
  [key: string]: unknown;
}

export interface AuditQuote { amount: number; source: string; }

export interface AuditBoardRow {
  billboardId: string;
  name: string;
  size: string;
  level: string;
  /** أيام اللوحة إن كان لها تاريخ خاص داخل العقد */
  customDays: number | null;
  /** المستوى المحفوظ في العقد وقت الحفظ */
  contractLevel: string;
  /** ok | changed | missing | not-in-category */
  levelStatus: 'ok' | 'changed' | 'missing' | 'not-in-category';
  levelNote: string;
  currentRental: number | null;
  newRental: number | null;
  newSource: string;
  isFriend: boolean;
  currentFriendCost: number | null;
  newFriendCost: number | null;
}

export interface AuditContractRow {
  contractNumber: number;
  adType: string;
  levelIssues: number;
  startDate: string;
  endDate: string;
  durationLabel: string;
  currentCategory: string;
  currency: string;
  exchangeRate: number;
  currentSource: string;
  currentRental: number;
  newRental: number;
  diff: number;
  discount: number;
  currentTotal: number;
  estimatedTotal: number;
  currentFriendCost: number;
  newFriendCost: number;
  missingPrices: number;
  boards: AuditBoardRow[];
}

const norm = (v: unknown) => String(v ?? '').trim().toUpperCase();
const sizeKey = (v: unknown) => String(v ?? '').toLowerCase().replace(/[×*]/g, 'x').replace(/\s/g, '').split('x').sort().join('x');
const num = (v: unknown): number | null => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
const fmt = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 });

export const daysBetween = (a: string, b: string) => {
  const s = Date.parse(`${String(a).slice(0, 10)}T00:00:00Z`);
  const e = Date.parse(`${String(b).slice(0, 10)}T00:00:00Z`);
  return Number.isFinite(s) && Number.isFinite(e) && e >= s ? Math.round((e - s) / 86400000) + 1 : 0;
};

/** صف الفئة المطابق للوحة: نفس الفئة ونفس المستوى، بمعرّف المقاس ثم باسمه (12x4 = 4x12). */
export function findCategoryRow(rows: AuditPricingRow[], bb: AuditBillboard, category: string): AuditPricingRow | null {
  const candidates = rows.filter(r => norm(r.customer_category) === norm(category) && norm(r.billboard_level) === norm(bb.Level));
  const byId = bb.size_id ? candidates.filter(r => r.size_id != null && Number(r.size_id) === Number(bb.size_id)) : [];
  if (byId.length) return byId[0];
  const byName = bb.Size ? candidates.filter(r => sizeKey(r.size) === sizeKey(bb.Size)) : [];
  return byName[0] ?? null;
}

/** سعر اللوحة في الفئة للمدة، مع شرح مصدره. */
export function quoteCategoryPrice(rows: AuditPricingRow[], bb: AuditBillboard, category: string, mode: 'months' | 'days', months: number, days: number, durations: PricingDuration[] = []): AuditQuote | null {
  const row = findCategoryRow(rows, bb, category);
  if (!row) return null;
  if (mode === 'months' && months > 0) {
    const exact = durationPrice(row, months, durations);
    if (exact != null && exact > 0) return { amount: exact, source: `سعر ${durationName(months, durations)} في جدول «${category}»` };
    const monthly = num(row.one_month);
    if (monthly != null && monthly > 0) return { amount: monthly * months, source: `سعر الشهر ${fmt(monthly)} × ${months}` };
    return null;
  }
  if (days > 0) {
    const daily = num(row.one_day);
    if (daily != null && daily > 0) return { amount: daily * days, source: `سعر اليوم ${fmt(daily)} × ${days} يوم` };
    const monthly = num(row.one_month);
    if (monthly != null && monthly > 0) return { amount: (monthly / 30) * days, source: `سعر الشهر ${fmt(monthly)} ÷ 30 × ${days} يوم` };
  }
  return null;
}

/** مدة العقد المحفوظة؛ وإن لم تُحفظ تُستنتج من التاريخين */
export function contractDuration(c: any, durations: PricingDuration[] = []): { mode: 'months' | 'days'; months: number; days: number; label: string } {
  const spanDays = daysBetween(c['Contract Date'] || '', c['End Date'] || '');
  if (c.pricing_mode === 'days') {
    const days = Number(c.duration_days) || spanDays;
    return { mode: 'days', months: 0, days, label: `${days} يوم` };
  }
  const months = Number(c.duration_months) || Math.max(1, Math.round(spanDays / 30));
  return { mode: 'months', months, days: spanDays || Math.round(months * 30), label: durationName(months, durations) || `${months} شهر` };
}

export function contractBoardIds(c: any): string[] {
  const snapshot = parsePriceSnapshot(c.billboard_prices).map(priceId).filter(Boolean);
  if (snapshot.length) return snapshot;
  const raw = c.billboard_ids;
  const list = Array.isArray(raw) ? raw : String(raw || '').split(',');
  return list.map(v => String(v).trim()).filter(Boolean);
}

export function inPeriod(c: any, from: string, to: string): boolean {
  const start = String(c['Contract Date'] || '').slice(0, 10);
  if (from && (!start || start < from)) return false;
  if (to && (!start || start > to)) return false;
  return true;
}

function contractLevels(c: any): Map<string, string> {
  try {
    const list = typeof c.billboards_data === 'string' ? JSON.parse(c.billboards_data) : c.billboards_data;
    return new Map((Array.isArray(list) ? list : []).map((b: any) => [String(b.id ?? b.ID ?? ''), String(b.level ?? b.Level ?? '').trim()]));
  } catch { return new Map(); }
}

/** هل مستوى اللوحة سليم: موجود، لم يتغير منذ العقد، وله سعر في الفئة المختارة. */
export function checkLevel(rows: AuditPricingRow[], bb: AuditBillboard | undefined, contractLevel: string, category: string): { status: AuditBoardRow['levelStatus']; note: string } {
  const current = String(bb?.Level ?? '').trim();
  if (!current) return { status: 'missing', note: 'اللوحة بلا مستوى' };
  const sameSize = rows.filter(r => norm(r.customer_category) === norm(category)
    && ((bb?.size_id && Number(r.size_id) === Number(bb.size_id)) || sizeKey(r.size) === sizeKey(bb?.Size)));
  if (sameSize.length && !sameSize.some(r => norm(r.billboard_level) === norm(current))) {
    const levels = Array.from(new Set(sameSize.map(r => String(r.billboard_level || '').trim()).filter(Boolean))).join('، ');
    return { status: 'not-in-category', note: `المستوى ${current} غير مسعّر لهذا المقاس في الفئة (المتاح: ${levels})` };
  }
  if (contractLevel && norm(contractLevel) !== norm(current)) return { status: 'changed', note: `كان ${contractLevel} في العقد وأصبح ${current}` };
  return { status: 'ok', note: '' };
}

export function auditContract(
  c: any,
  category: string,
  billboards: Map<string, AuditBillboard>,
  friendCosts: Map<string, number>,
  pricingRows: AuditPricingRow[],
  durations: PricingDuration[] = [],
): AuditContractRow {
  const duration = contractDuration(c, durations);
  const rate = Number(c.exchange_rate) > 0 ? Number(c.exchange_rate) : 1;
  const snapshot = new Map(parsePriceSnapshot(c.billboard_prices).map(row => [priceId(row), row]));
  const savedLevels = contractLevels(c);
  let missingPrices = 0;
  const boards: AuditBoardRow[] = contractBoardIds(c).map(id => {
    const bb = billboards.get(id);
    const snap: any = snapshot.get(id);
    const current = storedRental(snap);
    // لوحة بتاريخ خاص داخل العقد: سعر الفئة للمدة كاملة × (أيام اللوحة ÷ أيام العقد)
    const customDays = snap?.startDate || snap?.endDate
      ? daysBetween(snap.startDate || c['Contract Date'], snap.endDate || c['End Date']) || null
      : null;
    let quote: AuditQuote | null = bb ? quoteCategoryPrice(pricingRows, bb, category, duration.mode, duration.months, duration.days, durations) : null;
    if (quote && customDays && duration.days > 0 && customDays !== duration.days) {
      quote = { amount: quote.amount * customDays / duration.days, source: `${quote.source} × ${customDays}/${duration.days} يوم (تاريخ خاص للوحة)` };
    }
    if (quote && rate !== 1) quote = { amount: quote.amount * rate, source: `${quote.source} × سعر الصرف ${rate}` };
    if (!quote) missingPrices++;
    const key = `${c.Contract_Number}:${id}`;
    const contractLevel = savedLevels.get(id) || '';
    const level = checkLevel(pricingRows, bb, contractLevel, category);
    const isFriend = friendCosts.has(key) || !!bb?.friend_company_id;
    return {
      billboardId: id,
      name: String(bb?.Billboard_Name || `لوحة ${id}`),
      size: String(bb?.Size || ''),
      level: String(bb?.Level || ''),
      customDays,
      contractLevel,
      levelStatus: level.status,
      levelNote: level.note,
      currentRental: current != null ? money(current) : null,
      newRental: quote ? money(quote.amount) : null,
      newSource: quote ? quote.source : !bb ? 'اللوحة غير موجودة' : `لا يوجد سعر للمقاس ${bb.Size || ''} مستوى ${bb.Level || '—'} في «${category}» — بقي السعر السابق`,
      isFriend,
      currentFriendCost: friendCosts.has(key) ? money(friendCosts.get(key)!) : null,
      // إيجار الصديق بنفس الفئة ونفس المقاس = نفس سعر اللوحة الجديد
      newFriendCost: isFriend && quote ? money(quote.amount) : null,
    };
  });

  const hasSnapshot = boards.some(b => b.currentRental != null);
  const currentRental = money(hasSnapshot ? boards.reduce((s, b) => s + (b.currentRental ?? 0), 0) : Number(c.base_rent || 0));
  const newRental = money(boards.reduce((s, b) => s + (b.newRental ?? b.currentRental ?? 0), 0));
  const currentTotal = money(Number(c.Total || 0));
  const discount = money(Number(c.Discount || 0));
  const discountRatio = currentRental > 0 ? Math.min(1, Math.max(0, discount / currentRental)) : 0;
  const services = Math.max(0, currentTotal - (currentRental - discount));
  return {
    contractNumber: Number(c.Contract_Number),
    adType: String(c['Ad Type'] || '').trim(),
    levelIssues: boards.filter(b => b.levelStatus !== 'ok').length,
    startDate: String(c['Contract Date'] || '').slice(0, 10),
    endDate: String(c['End Date'] || '').slice(0, 10),
    durationLabel: duration.label,
    currentCategory: String(c.customer_category || '—'),
    currency: String(c.contract_currency || 'LYD'),
    exchangeRate: rate,
    currentSource: hasSnapshot ? 'أسعار اللوحات المحفوظة في العقد قبل الخصم' : 'الإيجار الأساسي المحفوظ للعقد (لا توجد أسعار لوحات محفوظة)',
    currentRental,
    newRental,
    diff: money(newRental - currentRental),
    discount,
    currentTotal,
    estimatedTotal: money(newRental * (1 - discountRatio) + services),
    currentFriendCost: money(boards.reduce((s, b) => s + (b.currentFriendCost ?? 0), 0)),
    newFriendCost: money(boards.reduce((s, b) => s + (b.isFriend ? (b.newFriendCost ?? b.currentFriendCost ?? 0) : 0), 0)),
    missingPrices,
    boards,
  };
}

export interface PeriodPreset { key: string; label: string; from: string; to: string; }

/** فترات جاهزة: كل الفترات، كل سنة فيها عقود، هذه السنة، آخر 3/6/12 شهراً. */
export function periodPresets(contracts: any[], today = new Date()): PeriodPreset[] {
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const back = (m: number) => { const d = new Date(today); d.setMonth(d.getMonth() - m); return iso(d); };
  const years = Array.from(new Set(contracts.map(c => String(c['Contract Date'] || '').slice(0, 4)).filter(y => /^\d{4}$/.test(y)))).sort().reverse();
  return [
    { key: 'all', label: 'كل الفترات', from: '', to: '' },
    ...years.map(y => ({ key: `y${y}`, label: `سنة ${y}`, from: `${y}-01-01`, to: `${y}-12-31` })),
    { key: 'm3', label: 'آخر 3 أشهر', from: back(3), to: iso(today) },
    { key: 'm6', label: 'آخر 6 أشهر', from: back(6), to: iso(today) },
    { key: 'm12', label: 'آخر 12 شهراً', from: back(12), to: iso(today) },
  ];
}

// ─────────── إيجاراتنا من الزبون نفسه كشركة صديقة (تبديل: نفس الفئة لنفس المقاس) ───────────

export interface AuditFriendRentalRow {
  contractNumber: number;
  billboardId: string;
  name: string;
  size: string;
  level: string;
  levelStatus: AuditBoardRow['levelStatus'];
  levelNote: string;
  startDate: string;
  endDate: string;
  durationLabel: string;
  currentCost: number;
  newCost: number | null;
  source: string;
}

/** مدة الإيجار: مدة العقد الذي استُعملت فيه اللوحة، متناسبة مع أيام الإيجار إن اختلفت؛ وإلا من تاريخي الإيجار. */
export function auditFriendRental(
  rental: any,
  contract: any | undefined,
  category: string,
  billboards: Map<string, AuditBillboard>,
  pricingRows: AuditPricingRow[],
  durations: PricingDuration[] = [],
): AuditFriendRentalRow {
  const id = String(rental.billboard_id);
  const bb = billboards.get(id);
  const start = String(rental.start_date || contract?.['Contract Date'] || '').slice(0, 10);
  const end = String(rental.end_date || contract?.['End Date'] || '').slice(0, 10);
  const rentalDays = daysBetween(start, end);
  let duration: { mode: 'months' | 'days'; months: number; days: number; label: string };
  let rate = 1;
  if (contract) {
    duration = contractDuration(contract, durations);
    rate = Number(contract.exchange_rate) > 0 ? Number(contract.exchange_rate) : 1;
  } else {
    duration = rentalDays >= 28
      ? { mode: 'months', months: Math.round(rentalDays / 30), days: rentalDays, label: durationName(Math.round(rentalDays / 30), durations) }
      : { mode: 'days', months: 0, days: rentalDays, label: `${rentalDays} يوم` };
  }
  let quote = bb ? quoteCategoryPrice(pricingRows, bb, category, duration.mode, duration.months, duration.days, durations) : null;
  if (quote && contract && rentalDays > 0 && duration.days > 0 && rentalDays !== duration.days) {
    quote = { amount: quote.amount * rentalDays / duration.days, source: `${quote.source} × ${rentalDays}/${duration.days} يوم` };
  }
  if (quote && rate !== 1) quote = { amount: quote.amount * rate, source: `${quote.source} × سعر الصرف ${rate}` };
  const level = checkLevel(pricingRows, bb, '', category);
  return {
    contractNumber: Number(rental.contract_number),
    billboardId: id,
    name: String(bb?.Billboard_Name || rental.billboards?.Billboard_Name || `لوحة ${id}`),
    size: String(bb?.Size || rental.billboards?.Size || ''),
    level: String(bb?.Level || ''),
    levelStatus: level.status,
    levelNote: level.note,
    startDate: start,
    endDate: end,
    durationLabel: duration.label,
    currentCost: money(Number(rental.friend_rental_cost || 0)),
    newCost: quote ? money(quote.amount) : null,
    source: quote ? quote.source : !bb ? 'اللوحة غير موجودة' : `لا يوجد سعر للمقاس ${bb.Size || ''} مستوى ${bb.Level || '—'} في «${category}» — بقيت التكلفة الحالية`,
  };
}

export function rentalInPeriod(rental: any, from: string, to: string): boolean {
  const start = String(rental.start_date || '').slice(0, 10);
  if (from && (!start || start < from)) return false;
  if (to && (!start || start > to)) return false;
  return true;
}

/** المقاصة: ما يزيد على الزبون في عقوده مقابل ما يزيد علينا في إيجاراته. */
export function nettingVerdict(customerDiff: number, friendDiff: number): { net: number; cancels: boolean; text: string } {
  const net = money(customerDiff - friendDiff);
  const scale = Math.max(Math.abs(customerDiff), Math.abs(friendDiff), 1);
  const cancels = Math.abs(net) <= Math.max(1, scale * 0.05);
  const n = Math.abs(net).toLocaleString('en-US', { maximumFractionDigits: 2 });
  const text = cancels ? 'الفرقان يلغيان بعضهما تقريباً' : net > 0 ? `لا يلغي: يبقى لصالحك ${n}` : `لا يلغي: يبقى لصالح الزبون ${n}`;
  return { net, cancels, text };
}
