/** All values here are in the contract currency, never catalog currency. */
export const money = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

/** Round each board's print cost uniformly without shifting +100/-100 between identical sizes. */
export function uniformPrintCosts(values: number[]): number[] {
  return values.map(v => money(Math.max(0, Number(v || 0))));
}

/** Round a positive amount to clean numbers: >5000 -> 500, >1000 -> 100, >100 -> 50, else -> 10. */
export function roundToClean(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  if (value > 5000) return Math.round(value / 500) * 500;
  if (value > 1000) return Math.round(value / 100) * 100;
  if (value > 100) return Math.round(value / 50) * 50;
  return Math.round(value / 10) * 10;
}

/** Calculate installation cost per billboard when billed per square meter, rounded to clean numbers. */
export function calculatePerMeterInstallationCost(area: number, faces: number, pricePerMeter: number): number {
  const safeArea = Number.isFinite(area) ? Math.max(0, area) : 0;
  const safeFaces = Number.isFinite(faces) ? Math.max(1, faces) : 1;
  const safeRate = Number.isFinite(pricePerMeter) ? Math.max(0, pricePerMeter) : 0;
  return roundToClean(money(safeArea * safeFaces * safeRate));
}

export type ContractPriceSnapshot = Record<string, unknown>;

export function parsePriceSnapshot(raw: unknown): ContractPriceSnapshot[] {
  try {
    const rows = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return Array.isArray(rows) ? rows : [];
  } catch { return []; }
}

export const priceId = (row: ContractPriceSnapshot) => String(row.billboardId ?? row.billboard_id ?? row.ID ?? row.id ?? '');

export function storedRental(row?: ContractPriceSnapshot): number | null {
  if (!row) return null;
  const value = row.basePriceBeforeDiscount ?? row.baseRental ??
    (row.priceBeforeDiscount != null ? Number(row.priceBeforeDiscount) - Number(row.printCost || 0) : row.contractPrice);
  return value != null && Number.isFinite(Number(value)) ? Number(value) : null;
}

/** Largest-remainder allocation: the sum is exactly the requested amount in cents. */
export function allocateMoney(total: number, weights: number[]): number[] {
  if (!Number.isFinite(total) || total < 0 || weights.some(w => !Number.isFinite(w) || w < 0)) {
    throw new Error('قيمة التوزيع غير صالحة');
  }
  if (!weights.length) return [];
  const cents = Math.round(total * 100);
  const sum = weights.reduce((a, b) => a + b, 0);
  const exact = weights.map(w => cents * (sum ? w / sum : 1 / weights.length));
  const result = exact.map(Math.floor);
  const order = exact.map((v, i) => ({ i, fraction: v - result[i] }))
    .sort((a, b) => b.fraction - a.fraction || a.i - b.i);
  const remainder = cents - result.reduce((a, b) => a + b, 0);
  for (let i = 0; i < remainder; i++) result[order[i % order.length].i]++;
  return result.map(v => v / 100);
}

export function validateContractInstallments(rows: Array<{ amount: number; dueDate: string }>, total: number): string | null {
  const totalCents = Math.round((Number(total) || 0) * 100);
  if (!rows.length) {
    return totalCents === 0 ? null : 'يجب إضافة دفعة واحدة على الأقل';
  }
  if (rows.some(r => !Number.isFinite(Number(r.amount)) || Number(r.amount) < 0 || !/^\d{4}-\d{2}-\d{2}$/.test(r.dueDate) || !Number.isFinite(Date.parse(r.dueDate)))) {
    return 'راجع مبالغ الدفعات وتواريخ استحقاقها';
  }
  if (Math.round(rows.reduce((s, r) => s + Number(r.amount), 0) * 100) !== totalCents) {
    return 'مجموع الدفعات لا يساوي إجمالي العقد؛ أعد توزيع الدفعات قبل الحفظ';
  }
  return null;
}
