import { allocateMoney, money, roundToClean } from './contractEditMoney';

export { roundToClean };

/**
 * Unified billboard pricing logic — Single Source of Truth
 * Used by both the UI cards (SelectedBillboardsCard) and the save path (ContractEdit).
 */

export interface BillboardPricingInput {
  billboardId: string;
  baseRentalPrice: number;       // from calculateBillboardPrice()
  installationPrice: number;     // from installationDetails
  printCost: number;             // from printCostDetails
  isSingleFace: boolean;
  /** When true, this billboard is a replacement for a paused one — its baseRentalPrice
   *  is fixed to `replacementAllocation`, and it is excluded from contract-discount
   *  distribution so that paused.consumed + replacement.allocated = original full price. */
  isReplacement?: boolean;
  replacementAllocation?: number;
  /** Retain an unchanged saved allocation when every row and the total still match. */
  savedDiscount?: number;
  /** نصيب ثابت يحدده المستخدم يدوياً من خصم العقد لهذه اللوحة؛ الباقي يُعاد توزيعه على البقية */
  lockedDiscount?: number;
  individualDiscountValue?: number;
  individualDiscountType?: 'percent' | 'amount';
  /** تخفيض المستوى (نسبة من سعر إيجار اللوحة) — يُطبق على هذه اللوحة فقط ويُضاف لخصمها الفردي */
  levelDiscountPercent?: number;
}

export interface BillboardPricingOptions {
  totalDiscount: number;
  roundingMode?: 'clean' | 'proportional';
  roundCleanWithoutDiscount?: boolean;
  roundCleanServices?: boolean;
  printCostEnabled: boolean;
  includePrintInPrice: boolean;
  installationEnabled: boolean;
  includeInstallationInPrice: boolean;
}

export interface BillboardPricingResult {
  billboardId: string;
  baseRentalPrice: number;
  installationPrice: number;       // adjusted for single face
  printCost: number;               // adjusted for single face
  includedPrintCost: number;
  includedInstallCost: number;
  netRentalBeforeDiscount: number;
  rawDiscountPerBillboard: number;
  discountPerBillboard: number;
  individualDiscountAmt: number;   // calculated individual discount amount
  levelDiscountAmt: number;        // part of individualDiscountAmt that comes from the level discount
  netRentalAfterDiscount: number;
  extraPrintCost: number;
  extraInstallCost: number;
  roundingAdjustment: number;    // positive means more discount than the proportional share
  totalForBoard: number;           // final price shown on card
}

/**
 * Smart rounding to "clean" numbers — re-exported from contractEditMoney.
 */

type DistRow = { baseRentalPrice: number; individualDiscountAmt: number; extraPrintCost: number;
  extraInstallCost: number; netRentalBeforeDiscount: number };

const cleanStep = (cents: number) => {
  const v = cents / 100;
  return (v > 5000 ? 500 : v > 1000 ? 100 : v > 100 ? 50 : 10) * 100;
};

/**
 * يوزّع الخصم (بالسنت) على اللوحات: اللوحات المتماثلة (نفس المستوى والمقاس = نفس السعر
 * والسعة) تأخذ نفس قيمة الخصم دائماً، وتُقفل أسعارها على أرقام نظيفة. إذا تعذّر إغلاق
 * الإجمالي بأرقام نظيفة، يوضع الفرق الصغير على لوحة واحدة فقط.
 * الصفوف يجب أن تكون مرتبة ترتيباً ثابتاً (حسب المعرّف).
 */
function distributeGroupedCents(rows: DistRow[], totalCents: number, clean: boolean): number[] {
  const out = new Array<number>(rows.length).fill(0);
  if (rows.length === 0 || totalCents <= 0) return out;
  if (!clean) return allocateMoney(totalCents / 100, rows.map(r => r.netRentalBeforeDiscount)).map(v => Math.round(v * 100));
  const caps = rows.map(r => Math.round(r.netRentalBeforeDiscount * 100));
  const capTotal = caps.reduce((s, c) => s + c, 0);
  if (capTotal <= 0) return out;
  const ceilings = rows.map(r => Math.round(money(r.baseRentalPrice - r.individualDiscountAmt + r.extraPrintCost + r.extraInstallCost) * 100));
  const groupMap = new Map<string, number[]>();
  rows.forEach((_, i) => {
    const key = `${ceilings[i]}|${caps[i]}`;
    if (!groupMap.has(key)) groupMap.set(key, []);
    groupMap.get(key)!.push(i);
  });
  const groups = [...groupMap.values()].map(idx => {
    const n = idx.length, ceiling = ceilings[idx[0]], cap = caps[idx[0]];
    const idealFinal = ceiling - totalCents * cap / capTotal;
    const step = cleanStep(idealFinal);
    const final = Math.max(ceiling - cap, Math.floor(idealFinal / step) * step);
    return { idx, n, ceiling, cap, idealFinal, step, d: Math.max(0, Math.min(cap, ceiling - final)) };
  });
  // excess > 0 يعني خصماً أكثر من المطلوب: نرفع أسعار مجموعات كاملة للرقم النظيف التالي
  let excess = groups.reduce((s, g) => s + g.n * g.d, 0) - totalCents;
  const nextIncrement = (g: typeof groups[number]) => {
    const final = g.ceiling - g.d;
    const next = (Math.floor(final / g.step) + 1) * g.step;
    return next <= g.ceiling ? next - final : g.d;
  };
  const order = [...groups].sort((a, b) =>
    (b.idealFinal - (b.ceiling - b.d)) / b.step - (a.idealFinal - (a.ceiling - a.d)) / a.step || a.idx[0] - b.idx[0]);
  for (const g of order) {
    const inc = nextIncrement(g);
    if (inc > 0 && g.n * inc <= excess) { g.d -= inc; excess -= g.n * inc; }
  }
  // خطوة واحدة إضافية لمجموعة إن كانت تقرّب الإجمالي أكثر (يُسوّى الباقي على لوحة واحدة)
  for (let guard = 0; excess > 0 && guard < groups.length; guard++) {
    let best: typeof groups[number] | null = null, bestAbs = excess;
    for (const g of groups) {
      const inc = nextIncrement(g);
      if (inc <= 0) continue;
      const abs = Math.abs(excess - g.n * inc);
      if (abs < bestAbs) { best = g; bestAbs = abs; }
    }
    if (!best) break;
    const inc = nextIncrement(best);
    best.d -= inc; excess -= best.n * inc;
  }
  groups.forEach(g => g.idx.forEach(i => { out[i] = g.d; }));
  // تسوية الباقي على لوحة واحدة (الأعلى سعراً ممن يتسع لها)، وإلا تُوزَّع على أقل عدد ممكن
  let residual = -excess; // موجب = نحتاج خصماً إضافياً
  if (residual !== 0) {
    const room = (i: number) => residual > 0 ? caps[i] - out[i] : out[i];
    const byPrice = rows.map((_, i) => i).sort((a, b) => ceilings[b] - ceilings[a] || a - b);
    const single = byPrice.find(i => room(i) >= Math.abs(residual));
    if (single !== undefined) { out[single] += residual; residual = 0; }
    for (const i of [...byPrice].sort((a, b) => room(b) - room(a) || a - b)) {
      if (residual === 0) break;
      const take = Math.min(room(i), Math.abs(residual)) * Math.sign(residual);
      out[i] += take; residual -= take;
    }
  }
  return out;
}

/**
 * Calculate pricing for all billboards at once, with proper discount distribution
 * and rounding that matches the UI cards exactly.
 */
export function calculateAllBillboardPrices(
  inputs: BillboardPricingInput[],
  options: BillboardPricingOptions
): BillboardPricingResult[] {
  const nonnegative = (value: number) => money(Number.isFinite(value) ? Math.max(0, value) : 0);
  const rows = inputs.map(input => {
    const rawInstall = options.installationEnabled ? nonnegative(input.installationPrice / (input.isSingleFace ? 2 : 1)) : 0;
    const installationPrice = options.roundCleanServices ? roundToClean(rawInstall) : rawInstall;
    const rawPrint = options.printCostEnabled ? nonnegative(input.printCost / (input.isSingleFace ? 2 : 1)) : 0;
    const printCost = options.roundCleanServices ? roundToClean(rawPrint) : rawPrint;
    const includedPrintCost = options.includePrintInPrice ? printCost : 0;
    const includedInstallCost = options.includeInstallationInPrice ? installationPrice : 0;
    const baseRentalPrice = nonnegative(input.isReplacement ? input.replacementAllocation ?? input.baseRentalPrice : input.baseRentalPrice);
    const availableRental = nonnegative(baseRentalPrice - includedPrintCost - includedInstallCost);
    const requestedIndividual = input.individualDiscountType === 'percent'
      ? availableRental * nonnegative(input.individualDiscountValue ?? 0) / 100
      : nonnegative(input.individualDiscountValue ?? 0);
    const levelPct = Math.min(100, nonnegative(input.levelDiscountPercent ?? 0));
    const requestedLevel = money(baseRentalPrice * levelPct / 100);
    const levelDiscountAmt = input.isReplacement ? 0 : Math.min(availableRental, requestedLevel);
    const individualDiscountAmt = input.isReplacement ? 0 : money(Math.min(availableRental, levelDiscountAmt + nonnegative(requestedIndividual)));
    return { input, billboardId: input.billboardId, baseRentalPrice, installationPrice, printCost,
      includedPrintCost, includedInstallCost, individualDiscountAmt, levelDiscountAmt,
      netRentalBeforeDiscount: nonnegative(availableRental - individualDiscountAmt),
      extraPrintCost: options.includePrintInPrice || input.isReplacement ? 0 : printCost,
      extraInstallCost: options.includeInstallationInPrice || input.isReplacement ? 0 : installationPrice };
  });
  // Stable identity resolves one-cent ties, so sorting the page never changes prices.
  const eligible = rows.filter(row => !row.input.isReplacement).sort((a,b) =>
    a.billboardId < b.billboardId ? -1 : a.billboardId > b.billboardId ? 1 : 0);
  const capacity = money(eligible.reduce((sum,row) => sum + row.netRentalBeforeDiscount, 0));
  const discount = Math.min(capacity, nonnegative(options.totalDiscount));
  const isLocked = (row: typeof eligible[number]) => row.input.lockedDiscount != null && Number.isFinite(Number(row.input.lockedDiscount));
  const hasLocks = eligible.some(isLocked);
  const canKeepSaved = !hasLocks && eligible.every(row => Number.isFinite(row.input.savedDiscount) &&
    row.input.savedDiscount! >= 0 && row.input.savedDiscount! <= row.netRentalBeforeDiscount) &&
    money(eligible.reduce((sum,row) => sum + money(row.input.savedDiscount ?? 0), 0)) === discount;
  let shares: number[];
  if (canKeepSaved) {
    shares = eligible.map(row => money(row.input.savedDiscount!));
  } else {
    // 1) خصم ثابت يدوي على لوحات بعينها، والباقي يُوزَّع على اللوحات غير المثبتة
    const cents = new Array<number>(eligible.length).fill(0);
    const T = Math.round(discount * 100);
    let lockedSum = 0;
    eligible.forEach((row, i) => {
      if (!isLocked(row)) return;
      const cap = Math.round(row.netRentalBeforeDiscount * 100);
      const v = Math.max(0, Math.min(cap, Math.round(nonnegative(Number(row.input.lockedDiscount)) * 100), T - lockedSum));
      cents[i] = v; lockedSum += v;
    });
    const freeIdx = eligible.map((row, i) => i).filter(i => !isLocked(eligible[i]));
    const freeCents = distributeGroupedCents(
      freeIdx.map(i => eligible[i]), T - lockedSum, options.roundingMode !== 'proportional');
    freeIdx.forEach((i, k) => { cents[i] = freeCents[k]; });
    // كل اللوحات مثبتة ولم يكتمل الإجمالي: يُكمَّل الفرق على اللوحات المثبتة حسب السعة
    let rest = T - cents.reduce((s, v) => s + v, 0);
    for (let i = 0; rest > 0 && i < eligible.length; i++) {
      const room = Math.round(eligible[i].netRentalBeforeDiscount * 100) - cents[i];
      const add = Math.min(room, rest); cents[i] += add; rest -= add;
    }
    shares = cents.map(c => c / 100);
  }
  const discounts = new Map(eligible.map((row,index) => [row.billboardId,shares[index]]));
  return rows.map(({input,...row}) => {
    const discountPerBillboard = discounts.get(row.billboardId) ?? 0;
    const rawTotal = money(row.baseRentalPrice - row.individualDiscountAmt - discountPerBillboard + row.extraPrintCost + row.extraInstallCost);
    const shouldRoundCleanNoDiscount = Boolean(
      options.roundCleanWithoutDiscount
      && discount === 0
      && options.roundingMode !== 'proportional'
      && !input.isReplacement
      && row.baseRentalPrice > 0
      && row.individualDiscountAmt === 0
    );
    const totalForBoard = shouldRoundCleanNoDiscount ? roundToClean(rawTotal) : rawTotal;
    const cleanDelta = money(totalForBoard - rawTotal);
    const netRentalAfterDiscount = shouldRoundCleanNoDiscount
      ? nonnegative(totalForBoard - row.includedPrintCost - row.includedInstallCost - row.extraPrintCost - row.extraInstallCost)
      : nonnegative(row.netRentalBeforeDiscount - discountPerBillboard);
    return { ...row, discountPerBillboard,
      roundingAdjustment: shouldRoundCleanNoDiscount
        ? 0
        : money(discountPerBillboard - (input.isReplacement || capacity === 0 ? 0 : discount * row.netRentalBeforeDiscount / capacity)),
      rawDiscountPerBillboard: input.isReplacement || capacity === 0 ? 0 : discount * row.netRentalBeforeDiscount / capacity,
      netRentalAfterDiscount,
      totalForBoard };
  });
}
