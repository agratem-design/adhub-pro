import { money } from './contractEditMoney';

/** A zero refund excludes a pure pause from the contract's financial totals. */
export function purePauseContribution(fullPrice: number, refund: number): number {
  return refund === 0 ? 0 : money(Math.max(0, fullPrice - refund));
}

/**
 * القاعدة: مستهلك الموقوفة + مخصص البديلة = السعر الكامل، فيُحسب مستهلك الموقوفة
 * في الإجمالي حتى لو لها بديلة. الاستثناء الوحيد صف بديلة يصرّح أن سعرها يشمل
 * المستهلك (remainingRental موجود، مثل تصحيح العقد #1320)، فلا يُحسب مرتين.
 * consumedCarryover وحده معلومة وصفية ولا يعني أن السعر يشمله.
 */
export function replacementPriceIncludesConsumed(
  row: Record<string, unknown> | null | undefined,
  pausedRow?: Record<string, unknown> | null,
): boolean {
  if (!row) return false;
  const remaining = row.remainingRental;
  if (remaining !== undefined && remaining !== null && remaining !== '' && Number.isFinite(Number(remaining))) {
    return true;
  }
  if (pausedRow && typeof pausedRow === 'object') {
    const finalPrice = Number(
      row.finalPrice ?? row.priceAfterDiscount ?? row.contractPrice ?? row.allocated_amount ?? 0,
    );
    const fullPrice = Number(pausedRow.full_price ?? pausedRow.fullPrice ?? 0);
    const refundAmount = Number(pausedRow.refund_amount ?? pausedRow.refund ?? NaN);
    const consumedAmount = Number(pausedRow.consumed_amount ?? pausedRow.consumed ?? 0);
    if (
      fullPrice > 0.01 &&
      consumedAmount > 0.01 &&
      Number.isFinite(refundAmount) &&
      finalPrice >= fullPrice - 0.01 &&
      finalPrice > refundAmount + 0.01
    ) {
      return true;
    }
  }
  return false;
}

/** معرّفات الإيقافات التي يشمل سعر بديلتها الجزء المستهلك */
export function pauseIdsWithConsumedInReplacement(
  priceRows: unknown,
  pausedRows?: Array<Record<string, unknown>> | null,
  replacements?: Array<Record<string, unknown>> | null,
): Set<string> {
  let rows: unknown = priceRows;
  try {
    while (typeof rows === 'string') rows = rows.trim() ? JSON.parse(rows) : [];
  } catch {
    rows = [];
  }
  const pausedById = new Map<string, Record<string, unknown>>();
  if (Array.isArray(pausedRows)) {
    for (const p of pausedRows) {
      if (p?.id != null) pausedById.set(String(p.id), p);
    }
  }
  const ids = new Set<string>();
  const parsedRows = Array.isArray(rows) ? (rows as Record<string, unknown>[]) : [];
  for (const row of parsedRows) {
    const pauseId = row?._replacement_of;
    if (
      pauseId != null &&
      pauseId !== '' &&
      replacementPriceIncludesConsumed(row, pausedById.get(String(pauseId)))
    ) {
      ids.add(String(pauseId));
    }
  }
  if (Array.isArray(replacements)) {
    for (const repl of replacements) {
      const pauseId = repl?.paused_billboard_id;
      if (pauseId == null || pauseId === '' || ids.has(String(pauseId))) continue;
      const paused = pausedById.get(String(pauseId));
      const replBoardId = String(repl.replacement_billboard_id ?? '');
      const matchingPriceRow = parsedRows.find(
        (r) =>
          String(r?._replacement_of ?? '') === String(pauseId) ||
          (replBoardId !== '' && String(r?.billboardId ?? r?.id ?? '') === replBoardId),
      );
      if (
        replacementPriceIncludesConsumed(matchingPriceRow || repl, paused) ||
        replacementPriceIncludesConsumed(repl, paused)
      ) {
        ids.add(String(pauseId));
      }
    }
  }
  return ids;
}

export function isRetainedPause(row: { lifecycle_state?: string | null }): boolean {
  return row.lifecycle_state !== 'cancelled';
}

/** Legacy replacements transferred a slice of the original budget, without
 * deducting a refund from the contract. Count only the budget left at each
 * historical node; the replacement is counted separately (and may itself pause).
 * New atomic pauses have a snapshot and an explicit refund: keep their consumed
 * amount, even when a replacement costs more or less than that refund.
 */
export function historicalPauseContribution(row: {
  price_snapshot?: unknown;
  deducted_from_contract?: boolean;
  refund_amount?: number | null;
  consumed_amount?: number | null;
}, fullPrice: number, refund: number, replacementAllocation?: number): number {
  if (replacementAllocation !== undefined) {
    const legacyBudgetTransfer = !row.price_snapshot && row.deducted_from_contract === false
      && Number(row.refund_amount ?? 0) === 0;
    return legacyBudgetTransfer
      ? money(Math.max(0, fullPrice - replacementAllocation))
      : money(Number(row.consumed_amount ?? 0));
  }
  if ((row.price_snapshot as Record<string, unknown> | null)?.retainExecutedServices === true) {
    return money(Math.max(0, fullPrice - refund));
  }
  return purePauseContribution(fullPrice, refund);
}
