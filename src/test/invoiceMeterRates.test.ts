import { describe, expect, it } from 'vitest';
import { commonInvoiceMeterRate, invoiceItemMeterRate } from '@/lib/invoiceMeterRates';

const item = { area: 12, printCost: 120, installationCost: 60, totalCost: 180 };
describe('invoice service unit rates', () => {
  it('uses each row rate and omits a misleading average for mixed rates', () => {
    const second = { ...item, area: 24, printCost: 360 };
    expect(invoiceItemMeterRate(item, 'printCost')).toBe(10);
    expect(invoiceItemMeterRate(second, 'printCost')).toBe(15);
    expect(commonInvoiceMeterRate([item, second], 'printCost')).toBeNull();
    expect(commonInvoiceMeterRate([item, { ...item, area: 24, installationCost: 120 }], 'installationCost')).toBe(5);
  });
  it('does not label piece pricing or invalid area as a meter price', () => {
    expect(commonInvoiceMeterRate([{ ...item, installationCalculationType: 'piece' }], 'installationCost')).toBeNull();
    expect(invoiceItemMeterRate({ ...item, area: 0 }, 'printCost')).toBeNull();
    expect(commonInvoiceMeterRate([], 'printCost')).toBeNull();
  });
  it('ignores uncharged and deduction rows when finding a common price', () => {
    expect(commonInvoiceMeterRate([item, { ...item, printCost: 0 }, { ...item, printCost: -20, isReprintDeduction: true }], 'printCost')).toBe(10);
  });
});
