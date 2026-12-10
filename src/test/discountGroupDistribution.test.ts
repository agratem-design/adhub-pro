import { describe, expect, it } from 'vitest';
import { calculateAllBillboardPrices } from '@/utils/contractBillboardPricing';

const opts = { printCostEnabled: false, includePrintInPrice: false, installationEnabled: false, includeInstallationInPrice: false };
const board = (id: string, base: number, extra: Record<string, unknown> = {}) =>
  ({ billboardId: id, baseRentalPrice: base, printCost: 0, installationPrice: 0, isSingleFace: false, ...extra });
const sumCents = (rows: { discountPerBillboard: number }[]) => rows.reduce((s, r) => s + Math.round(r.discountPerBillboard * 100), 0);

describe('توزيع الخصم حسب المجموعات المتماثلة', () => {
  it('اللوحات المتماثلة تأخذ نفس الخصم، والفرق على لوحة واحدة فقط', () => {
    const inputs = [
      ...Array.from({ length: 7 }, (_, i) => board(`a${i}`, 4200)),
      ...Array.from({ length: 5 }, (_, i) => board(`b${i}`, 2600)),
      ...Array.from({ length: 3 }, (_, i) => board(`c${i}`, 1300)),
    ];
    for (const totalDiscount of [3000, 4567, 9999.99, 1234.5]) {
      const rows = calculateAllBillboardPrices(inputs, { ...opts, totalDiscount });
      expect(sumCents(rows)).toBe(Math.round(totalDiscount * 100));
      const odd = ['a', 'b', 'c'].reduce((count, g) => {
        const values = rows.filter(r => r.billboardId.startsWith(g)).map(r => r.discountPerBillboard);
        const mode = values.sort((x, y) => values.filter(v => v === y).length - values.filter(v => v === x).length)[0];
        return count + values.filter(v => v !== mode).length;
      }, 0);
      expect(odd).toBeLessThanOrEqual(1);
    }
  });

  it('تثبيت خصم لوحة يعيد توزيع الباقي على البقية', () => {
    const inputs = [board('1', 1000, { lockedDiscount: 200 }), board('2', 1000), board('3', 1000)];
    const rows = calculateAllBillboardPrices(inputs, { ...opts, totalDiscount: 300 });
    expect(rows.map(r => r.discountPerBillboard)).toEqual([200, 50, 50]);
  });

  it('التثبيت لا يتجاوز إجمالي خصم العقد', () => {
    const inputs = [board('1', 1000, { lockedDiscount: 500 }), board('2', 1000)];
    const rows = calculateAllBillboardPrices(inputs, { ...opts, totalDiscount: 300 });
    expect(rows.map(r => r.discountPerBillboard)).toEqual([300, 0]);
  });
});
