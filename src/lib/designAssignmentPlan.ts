/** Keep each design's contiguous group within one billboard of the others. */
export function buildDesignAssignmentPlan(itemIds: string[], designIds: string[], distribute: boolean, quantities?: Record<string, number>) {
  if (!designIds.length) return [];
  if (!distribute) return itemIds.map(itemId => ({ itemId, designId: designIds[0] }));
  if (quantities && (designIds.some(id => !Number.isInteger(quantities[id]) || quantities[id] < 0) || designIds.reduce((sum, id) => sum + quantities[id], 0) !== itemIds.length)) {
    throw new Error('يجب أن يساوي مجموع الكميات عدد اللوحات المستهدفة.');
  }
  const base = Math.floor(itemIds.length / designIds.length);
  const remainder = itemIds.length % designIds.length;
  let offset = 0;
  return designIds.flatMap((designId, index) => {
    const count = quantities ? quantities[designId] : base + (index < remainder ? 1 : 0);
    const group = itemIds.slice(offset, offset + count).map(itemId => ({ itemId, designId }));
    offset += count;
    return group;
  });
}

/** يقرأ نسبة مكتوبة مثل «1/6» أو «5» أو «20%» أو «0.5» (يدعم الأرقام العربية). */
export function parseDesignRatio(text: string | undefined): number | null {
  if (text == null) return null;
  const s = String(text).trim()
    .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٫,]/g, '.').replace(/[٪]/g, '%').replace(/\s+/g, '');
  if (!s) return null;
  let value: number;
  const frac = s.match(/^(\d+(?:\.\d+)?)[/÷](\d+(?:\.\d+)?)$/);
  if (frac) value = Number(frac[1]) / Number(frac[2]);
  else if (/^\d+(?:\.\d+)?%$/.test(s)) value = Number(s.slice(0, -1)) / 100;
  else if (/^\d+(?:\.\d+)?$/.test(s)) value = Number(s);
  else return null;
  return Number.isFinite(value) && value >= 0 ? value : null;
}

/** يحوّل الأوزان إلى أعداد صحيحة مجموعها count (طريقة أكبر باقٍ؛ التعادل لصالح الأسبق). */
export function ratioQuantities(count: number, designIds: string[], weights: Record<string, number>) {
  const total = designIds.reduce((sum, id) => sum + (weights[id] || 0), 0);
  const result: Record<string, number> = {};
  if (!designIds.length || total <= 0) return result;
  const exact = designIds.map(id => (count * (weights[id] || 0)) / total);
  designIds.forEach((id, i) => { result[id] = Math.floor(exact[i] + 1e-9); });
  let left = count - designIds.reduce((sum, id) => sum + result[id], 0);
  const order = designIds.map((id, i) => ({ id, i, rem: exact[i] - result[id] }))
    .filter(x => (weights[x.id] || 0) > 0)
    .sort((a, b) => (b.rem - a.rem) || (a.i - b.i));
  for (let k = 0; left > 0 && order.length; k++, left--) result[order[k % order.length].id]++;
  return result;
}

/** توزيع بالنسبة على كل اللوحات معاً، أو داخل كل مقاس على حدة. */
export function buildRatioDesignPlan(items: { id: string; size: string }[], designIds: string[], weights: Record<string, number>, perSize: boolean) {
  if (!designIds.length || !items.length) return [];
  const groups = new Map<string, string[]>();
  for (const item of items) {
    const key = perSize ? item.size : '*';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(item.id);
  }
  return [...groups.values()].flatMap(ids => buildDesignAssignmentPlan(ids, designIds, true, ratioQuantities(ids.length, designIds, weights)));
}
