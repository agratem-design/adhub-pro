/** توزيع مبلغ دفعة على المستحقات — دوال صافية قابلة للاختبار */
export interface AllocTarget { key: string; remaining: number; date: string }

export interface AllocationRow {
  key: string;
  remainingAmount: number;
  selected: boolean;
  allocatedAmount: number;
}

const m = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** الأقدم أولاً: يسدد كل مستحق بالكامل بالترتيب حتى ينفد المبلغ */
export function allocateOldestFirst(targets: AllocTarget[], amount: number): Map<string, number> {
  const out = new Map<string, number>();
  let left = m(Math.max(0, amount));
  for (const t of [...targets].sort((a, b) => a.date.localeCompare(b.date) || a.key.localeCompare(b.key))) {
    if (left <= 0) break;
    const v = m(Math.min(left, Math.max(0, t.remaining)));
    if (v > 0) { out.set(t.key, v); left = m(left - v); }
  }
  return out;
}

/** بالتناسب مع المتبقي مع على كل مستحق؛ المجموع يساوي المبلغ (أو كامل المستحقات إن كان أقل) */
export function allocateProportional(targets: AllocTarget[], amount: number): Map<string, number> {
  const out = new Map<string, number>();
  const live = targets.filter(t => t.remaining > 0);
  const totalDue = m(live.reduce((s, t) => s + t.remaining, 0));
  const pool = m(Math.min(Math.max(0, amount), totalDue));
  if (!live.length || pool <= 0) return out;
  let used = 0;
  live.forEach(t => { const v = m(Math.min(t.remaining, (pool * t.remaining) / totalDue)); out.set(t.key, v); used = m(used + v); });
  let diff = m(pool - used);
  for (const t of [...live].sort((a, b) => b.remaining - a.remaining)) {
    if (diff === 0) break;
    const cur = out.get(t.key) || 0;
    const room = m(t.remaining - cur);
    const step = diff > 0 ? Math.min(diff, room) : Math.max(diff, -cur);
    out.set(t.key, m(cur + step));
    diff = m(diff - step);
  }
  return out;
}

/** الحد الأقصى المسموح تخصيصه لبند واحد: لا يتجاوز المتبقي عليه ولا ما تبقى من المبلغ المدخل إن وُجد */
export function getTargetAllocationCap<T extends AllocationRow>(
  target: T,
  rows: T[],
  enteredAmount: number,
): number {
  const othersAllocated = m(
    rows.reduce((sum, row) => sum + (row.key !== target.key && row.selected ? row.allocatedAmount : 0), 0),
  );
  if (enteredAmount > 0) {
    return m(Math.max(0, Math.min(target.remainingAmount, enteredAmount - othersAllocated)));
  }
  return m(Math.max(0, target.remainingAmount));
}

/** تحديد/إلغاء تحديد بند مع التقييد بسقف المبلغ المدخل عند التفعيل */
export function toggleTargetAllocation<T extends AllocationRow>(
  rows: T[],
  key: string,
  on: boolean,
  enteredAmount: number,
): T[] {
  return rows.map(row => {
    if (row.key !== key) return row;
    if (!on) return { ...row, selected: false, allocatedAmount: 0 };
    const cap = getTargetAllocationCap(row, rows, enteredAmount);
    return { ...row, selected: true, allocatedAmount: cap };
  });
}

/** تعديل المبلغ الموزع لبند مع التقييد بالمتبقي وسقف المبلغ المدخل */
export function setTargetAllocation<T extends AllocationRow>(
  rows: T[],
  key: string,
  value: number,
  enteredAmount: number,
): T[] {
  return rows.map(row => {
    if (row.key !== key) return row;
    const cap = getTargetAllocationCap(row, rows, enteredAmount);
    const next = m(Math.max(0, Math.min(value, cap)));
    return { ...row, allocatedAmount: next, selected: next > 0 };
  });
}
