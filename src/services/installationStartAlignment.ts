import { supabase } from '@/integrations/supabase/client';
import { resolveBillboardAvailability } from '@/services/billboardAvailabilityService';

/**
 * بداية إيجار اللوحة من تاريخ تركيبها.
 * تُحفظ تواريخ كل لوحة في Contract.billboard_prices (startDate/endDate) — وهو مصدر الحقيقة للمتاح —
 * مع حفظ التواريخ الأصلية في installAlignment لإمكانية الاستعادة.
 */

export interface AlignmentRow {
  billboardId: number;
  name: string;
  size: string;
  installDate: string | null;
  currentStart: string;
  currentEnd: string;
  /** تواريخ العقد الأصلية لهذه اللوحة قبل أي محاذاة */
  baseStart: string;
  baseEnd: string;
  /** مدة اللوحة بالأيام (نهاية − بداية) وتبقى ثابتة */
  durationDays: number;
  aligned: boolean;
  offsetDays: number | null;
  /** رقم العقد السابق إن كانت اللوحة مجددة منه (بلا تركيب جديد في هذا العقد) */
  renewedFrom: number | null;
}

export interface AlignmentContext {
  contractNumber: number;
  revision: number;
  rows: AlignmentRow[];
  /** صفوف اللوحات كاملة + العقود ذات الصلة — لمعاينة الحالة في «المتاح» بنفس محرك التصدير */
  boards: Record<number, any>;
  contracts: any[];
}

export type AvailabilityTone = 'available' | 'upcoming' | 'future' | 'booked';
export interface AvailabilityPreview { tone: AvailabilityTone; label: string; end: string | null }

const EXPORT_CONTRACT_COLUMNS = 'Contract_Number, "Contract Date", "End Date", "Customer Name", "Ad Type", billboard_id, billboard_ids, billboard_prices, billboards_released, is_visible_in_available';

async function fetchRelevantContracts() {
  // العقود المنتهية قبل سنة لا تؤثر على المتاح (حتى مع تمديد لوحة داخلها)
  const since = addDaysStr(new Date().toISOString().slice(0, 10), -365);
  const out: any[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from('Contract').select(EXPORT_CONTRACT_COLUMNS)
      .gte('End Date', since).order('Contract_Number', { ascending: false }).range(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return out;
}

function toPreview(r: ReturnType<typeof resolveBillboardAvailability>): AvailabilityPreview {
  switch (r.classification) {
    case 'AVAILABLE_WITHOUT_CONTRACT':
    case 'EXPLICIT_CONTRACT_SHOW':
    case 'EXPLICIT_BILLBOARD_SHOW':
      return { tone: 'available', label: 'متاحة الآن', end: r.currentRentEndDate };
    case 'UPCOMING':
      return { tone: 'upcoming', label: 'ستتاح قريباً', end: r.currentRentEndDate };
    case 'FUTURE_RESERVED':
      return { tone: 'future', label: 'محجوزة لعقد قادم', end: r.currentRentEndDate };
    default:
      return { tone: 'booked', label: r.statusLabelArabic || 'محجوز', end: r.currentRentEndDate };
  }
}

/**
 * حالة اللوحة في تصدير «المتاحة والقادمة» الآن وبعد الحفظ (نفس المحرك، في الذاكرة دون أي حفظ).
 * start/end = null يعني بلا تغيير.
 */
export function previewAvailability(ctx: AlignmentContext, billboardId: number, start: string | null, end: string | null, months: number) {
  const board = ctx.boards[billboardId];
  // بلا عقود محمّلة لا يمكن الحكم على المتاح، فلا نعرض معاينة مضللة
  if (!board || !ctx.contracts.length) return null;
  const opts = { upcomingMonthsWindow: months };
  const now = toPreview(resolveBillboardAvailability(board, ctx.contracts, opts));
  if (!start || !end) return { now, after: now };
  const patched = ctx.contracts.map((c) => {
    if (Number(c.Contract_Number) !== ctx.contractNumber) return c;
    const prices = parsePrices(c.billboard_prices);
    const idx = prices.findIndex((p) => idOf(p) === String(billboardId));
    const entry = { ...(idx >= 0 ? prices[idx] : { billboardId: String(billboardId) }), startDate: start, endDate: end };
    if (idx >= 0) prices[idx] = entry; else prices.push(entry);
    return { ...c, billboard_prices: JSON.stringify(prices) };
  });
  const after = toPreview(resolveBillboardAvailability(
    { ...board, Rent_Start_Date: start, Rent_End_Date: end }, patched, opts));
  return { now, after };
}

export interface AlignmentChange {
  billboardId: number;
  /** null = استعادة تاريخ العقد الأصلي */
  newStart: string | null;
  installDate: string | null;
  offsetDays: number;
}

const DAY = 86400000;
const toUtc = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
export const normDate = (v: any): string | null => {
  if (!v) return null;
  const s = String(v).slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
};
export const addDaysStr = (d: string, n: number) => new Date(toUtc(d) + n * DAY).toISOString().slice(0, 10);
export const diffDays = (a: string, b: string) => Math.round((toUtc(a) - toUtc(b)) / DAY);

const idOf = (p: any) => String(p?.billboardId ?? p?.billboard_id ?? '').trim();
const parsePrices = (raw: any): any[] => {
  try {
    const v = typeof raw === 'string' ? JSON.parse(raw || '[]') : raw;
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
};
const parseIds = (raw: any) => String(raw || '').split(',').map((s) => s.trim()).filter(Boolean);

async function fetchContract(contractNumber: number) {
  const { data, error } = await supabase
    .from('Contract')
    .select('Contract_Number, "Contract Date", "End Date", "Customer Name", previous_contract_number, billboard_ids, billboard_prices, billboards_released, edit_revision')
    .eq('Contract_Number', contractNumber)
    .single();
  if (error || !data) throw new Error('تعذر تحميل العقد');
  return data as any;
}

/** أول تاريخ تركيب لكل لوحة من مهام التركيب الجديد للعقد (دون إعادة التركيب). */
async function fetchInstallDates(contractNumber: number, ids: number[]) {
  const map = new Map<number, string>();
  if (!ids.length) return map;
  const [{ data: direct }, { data: composite }] = await Promise.all([
    supabase.from('installation_tasks').select('id').eq('contract_id', contractNumber)
      .or('task_type.is.null,task_type.neq.reinstallation'),
    supabase.from('composite_tasks').select('installation_task_id').eq('contract_id', contractNumber)
      .not('installation_task_id', 'is', null),
  ]);
  const taskIds = new Set<string>();
  (direct || []).forEach((t: any) => taskIds.add(t.id));
  (composite || []).forEach((t: any) => t.installation_task_id && taskIds.add(t.installation_task_id));
  if (!taskIds.size) return map;
  const { data: items } = await supabase
    .from('installation_task_items')
    .select('billboard_id, installation_date, replaces_item_id')
    .in('task_id', Array.from(taskIds))
    .in('billboard_id', ids)
    .not('installation_date', 'is', null);
  (items || []).forEach((it: any) => {
    const d = normDate(it.installation_date);
    if (!d) return;
    const prev = map.get(it.billboard_id);
    if (!prev || d < prev) map.set(it.billboard_id, d);
  });
  return map;
}

export async function loadAlignmentContext(contractNumber: number): Promise<AlignmentContext> {
  const c = await fetchContract(contractNumber);
  const cStart = normDate(c['Contract Date']);
  const cEnd = normDate(c['End Date']);
  if (!cStart || !cEnd) throw new Error('العقد بلا تاريخ بداية أو نهاية');
  const ids = parseIds(c.billboard_ids).map(Number).filter(Number.isFinite);
  const prices = parsePrices(c.billboard_prices);
  const [{ data: boards }, installs, contracts] = await Promise.all([
    ids.length
      ? supabase.from('billboards').select('*').in('ID', ids)
      : Promise.resolve({ data: [] as any[] }),
    fetchInstallDates(contractNumber, ids),
    fetchRelevantContracts().catch(() => [] as any[]),
  ]);
  // اللوحات المجددة: موجودة في عقد سابق لنفس الزبون ينتهي (للوحة) خلال شهر من بداية هذا العقد
  const customer = String(c['Customer Name'] || '').trim();
  const prevNum = Number(c.previous_contract_number) || null;
  const renewedFromOf = (id: number): number | null => {
    let best: number | null = null;
    for (const o of contracts) {
      const n = Number(o.Contract_Number);
      if (n === contractNumber || o.billboards_released) continue;
      const linked = prevNum === n;
      if (!linked && (n > contractNumber || String(o['Customer Name'] || '').trim() !== customer || !customer)) continue;
      if (!parseIds(o.billboard_ids).includes(String(id))) continue;
      const op = parsePrices(o.billboard_prices).find((x) => idOf(x) === String(id));
      const oEnd = normDate(op?.endDate) || normDate(o['End Date']);
      if (!oEnd) continue;
      const gap = diffDays(cStart, oEnd);
      if (linked || (gap >= -31 && gap <= 31)) { if (!best || n > best) best = n; }
    }
    return best;
  };

  const rows: AlignmentRow[] = ids.map((id) => {
    const p = prices.find((x) => idOf(x) === String(id));
    const b = (boards || []).find((x: any) => x.ID === id);
    const currentStart = normDate(p?.startDate) || cStart;
    const currentEnd = normDate(p?.endDate) || cEnd;
    const al = p?.installAlignment;
    const baseStart = normDate(al?.originalStartDate) || currentStart;
    const baseEnd = normDate(al?.originalEndDate) || currentEnd;
    return {
      billboardId: id,
      name: b?.Billboard_Name || `#${id}`,
      size: b?.Size || '',
      installDate: installs.get(id) || null,
      currentStart,
      currentEnd,
      baseStart,
      baseEnd,
      durationDays: Math.max(0, diffDays(baseEnd, baseStart)),
      aligned: !!al,
      offsetDays: al ? Number(al.offsetDays ?? 0) : null,
      renewedFrom: installs.get(id) ? null : renewedFromOf(id),
    };
  });
  const boardMap: Record<number, any> = {};
  (boards || []).forEach((b: any) => { boardMap[b.ID] = b; });
  return { contractNumber, revision: Number(c.edit_revision ?? 0), rows, boards: boardMap, contracts };
}

/** يتحقق أن الفترة الجديدة لا تتعارض مع عقد آخر نشط على نفس اللوحة. */
async function findConflicts(contractNumber: number, periods: { id: number; start: string; end: string; name: string }[]) {
  const conflicts: string[] = [];
  for (const p of periods) {
    const { data } = await supabase
      .from('Contract')
      .select('Contract_Number, "Contract Date", "End Date", billboard_ids, billboard_prices, billboards_released')
      .neq('Contract_Number', contractNumber)
      .ilike('billboard_ids', `%${p.id}%`);
    for (const o of data || []) {
      if ((o as any).billboards_released) continue;
      if (!parseIds((o as any).billboard_ids).includes(String(p.id))) continue;
      const op = parsePrices((o as any).billboard_prices).find((x) => idOf(x) === String(p.id));
      const s = normDate(op?.startDate) || normDate((o as any)['Contract Date']);
      const e = normDate(op?.endDate) || normDate((o as any)['End Date']);
      if (!s || !e) continue;
      if (s <= p.end && e >= p.start) {
        conflicts.push(`${p.name}: تتعارض مع العقد #${(o as any).Contract_Number} (${s} → ${e})`);
      }
    }
  }
  return conflicts;
}

export async function applyAlignment(ctx: AlignmentContext, changes: AlignmentChange[]) {
  if (!changes.length) throw new Error('لا توجد تغييرات');
  const c = await fetchContract(ctx.contractNumber);
  if (Number(c.edit_revision ?? 0) !== ctx.revision) throw new Error('تغير العقد. أعد فتح النافذة');
  if (c.billboards_released) throw new Error('لوحات هذا العقد محررة');

  const byId = new Map(ctx.rows.map((r) => [r.billboardId, r]));
  const planned = changes.map((ch) => {
    const r = byId.get(ch.billboardId);
    if (!r) throw new Error(`اللوحة ${ch.billboardId} ليست في العقد`);
    const start = ch.newStart ? normDate(ch.newStart) : r.baseStart;
    if (!start) throw new Error(`تاريخ غير صحيح للوحة ${r.name}`);
    const end = ch.newStart ? addDaysStr(start, r.durationDays) : r.baseEnd;
    return { ch, r, start, end };
  });

  const conflicts = await findConflicts(
    ctx.contractNumber,
    planned.map((x) => ({ id: x.r.billboardId, start: x.start, end: x.end, name: x.r.name })),
  );
  if (conflicts.length) throw new Error(conflicts.join('\n'));

  const prices = parsePrices(c.billboard_prices);
  const now = new Date().toISOString();
  for (const { ch, r, start, end } of planned) {
    const idx = prices.findIndex((p) => idOf(p) === String(r.billboardId));
    const entry = idx >= 0 ? { ...prices[idx] } : { billboardId: String(r.billboardId) };
    entry.startDate = start;
    entry.endDate = end;
    if (ch.newStart) {
      entry.installAlignment = {
        installDate: ch.installDate,
        offsetDays: ch.offsetDays,
        originalStartDate: r.baseStart,
        originalEndDate: r.baseEnd,
        appliedAt: now,
      };
    } else {
      delete entry.installAlignment;
    }
    if (idx >= 0) prices[idx] = entry;
    else prices.push(entry);
  }

  const { data: updated, error } = await supabase
    .from('Contract')
    .update({ billboard_prices: JSON.stringify(prices) } as any)
    .eq('Contract_Number', ctx.contractNumber)
    .eq('edit_revision', ctx.revision)
    .select('Contract_Number');
  if (error) throw new Error(error.message);
  if (!updated?.length) throw new Error('تغير العقد أثناء الحفظ. أعد فتح النافذة');

  // مزامنة تواريخ الإيجار المخزنة في اللوحة إن كانت مرتبطة بهذا العقد
  for (const { r, start, end } of planned) {
    await supabase
      .from('billboards')
      .update({ Rent_Start_Date: start, Rent_End_Date: end } as any)
      .eq('ID', r.billboardId)
      .eq('Contract_Number', ctx.contractNumber);
  }

  window.dispatchEvent(new CustomEvent('billboard-rental-changed'));
  return planned.length;
}

// ───────────── تنبيه بطاقة العقد: لوحات رُكّبت بعد بداية إيجارها ولم تُزامن ─────────────

const statusCache = new Map<number, Promise<number>>();
let queue = new Map<number, (n: number) => void>();
let timer: ReturnType<typeof setTimeout> | null = null;

if (typeof window !== 'undefined') {
  window.addEventListener('billboard-rental-changed', () => statusCache.clear());
}

const chunk = <T,>(arr: T[], n: number) => Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, i * n + n));

async function flushStatusQueue() {
  const batch = queue;
  queue = new Map();
  timer = null;
  const nums = Array.from(batch.keys());
  const result = new Map<number, number>(nums.map((n) => [n, 0]));
  try {
    const today = new Date().toISOString().slice(0, 10);
    const contracts: any[] = [];
    const taskToContract = new Map<string, number>();
    for (const part of chunk(nums, 100)) {
      const [{ data: cs }, { data: direct }, { data: composite }] = await Promise.all([
        supabase.from('Contract').select('Contract_Number, "Contract Date", "End Date", billboard_ids, billboard_prices, billboards_released').in('Contract_Number', part),
        supabase.from('installation_tasks').select('id, contract_id, task_type').in('contract_id', part),
        supabase.from('composite_tasks').select('installation_task_id, contract_id').in('contract_id', part).not('installation_task_id', 'is', null),
      ]);
      contracts.push(...(cs || []));
      (direct || []).forEach((t: any) => { if (t.task_type !== 'reinstallation') taskToContract.set(t.id, t.contract_id); });
      (composite || []).forEach((t: any) => taskToContract.set(t.installation_task_id, t.contract_id));
    }
    // أول تاريخ تركيب لكل (عقد، لوحة)
    const installs = new Map<string, string>();
    for (const part of chunk(Array.from(taskToContract.keys()), 150)) {
      const { data: items } = await supabase.from('installation_task_items')
        .select('task_id, billboard_id, installation_date').in('task_id', part).not('installation_date', 'is', null);
      (items || []).forEach((it: any) => {
        const d = normDate(it.installation_date);
        const c = taskToContract.get(it.task_id);
        if (!d || !c) return;
        const key = `${c}:${it.billboard_id}`;
        const prev = installs.get(key);
        if (!prev || d < prev) installs.set(key, d);
      });
    }
    contracts.forEach((c) => {
      const cStart = normDate(c['Contract Date']);
      const cEnd = normDate(c['End Date']);
      if (!cStart || !cEnd || cEnd < today || c.billboards_released) return;
      const prices = parsePrices(c.billboard_prices);
      let count = 0;
      parseIds(c.billboard_ids).forEach((id) => {
        const inst = installs.get(`${c.Contract_Number}:${id}`);
        if (!inst) return;
        const p = prices.find((x) => idOf(x) === id);
        if (p?.installAlignment) return;
        const start = normDate(p?.startDate) || cStart;
        if (inst > start) count++;
      });
      result.set(Number(c.Contract_Number), count);
    });
  } catch {
    // التنبيه ثانوي؛ الفشل يعني عدم إظهاره فقط
  }
  batch.forEach((resolve, n) => resolve(result.get(n) ?? 0));
}

/** عدد لوحات العقد التي رُكّبت بعد بداية إيجارها ولم تُزامن (للعقود السارية فقط). */
export function getUnsyncedInstallCount(contractNumber: number): Promise<number> {
  const cached = statusCache.get(contractNumber);
  if (cached) return cached;
  const p = new Promise<number>((resolve) => {
    queue.set(contractNumber, resolve);
    if (!timer) timer = setTimeout(flushStatusQueue, 60);
  });
  statusCache.set(contractNumber, p);
  return p;
}
