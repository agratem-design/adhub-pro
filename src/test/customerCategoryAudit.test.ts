import { describe, it, expect } from 'vitest';
import { auditContract, inPeriod, periodPresets, quoteCategoryPrice } from '@/utils/customerCategoryAudit';

const contract = {
  Contract_Number: 7, 'Contract Date': '2025-01-01', 'End Date': '2025-03-31', pricing_mode: 'months', duration_months: 3,
  customer_category: 'البهلول', exchange_rate: '1', Discount: 100, Total: 950,
  billboard_prices: JSON.stringify([{ billboardId: '1', baseRental: 600 }, { billboardId: '2', baseRental: 400 }]),
};
const boards = new Map([
  ['1', { ID: 1, Size: '12x4', size_id: 5, Level: 'A' }],
  ['2', { ID: 2, Size: '4x3', Level: 'A', friend_company_id: 'f' }],
]);
const rows = [
  { size: '12x4', size_id: 5, billboard_level: 'A', customer_category: 'البهلول', '3_months': 750, one_month: 300 },
  { size: '3x4', billboard_level: 'A', customer_category: 'البهلول', '3_months': 500, one_month: 200 },
  { size: '12x4', size_id: 5, billboard_level: 'A', customer_category: 'عادي', '3_months': 400 },
];

describe('customer category audit', () => {
  it('prices every board from the chosen category for the contract duration', () => {
    const r = auditContract(contract, 'البهلول', boards, new Map([['7:2', 350]]), rows);
    expect(r.currentRental).toBe(1000);
    expect(r.newRental).toBe(1250);
    expect(r.diff).toBe(250);
    expect(r.boards[0].newSource).toContain('البهلول');
    expect(r.estimatedTotal).toBe(1175); // 1250 × 0.9 + خدمات 50
    expect(r.currentFriendCost).toBe(350);
    expect(r.newFriendCost).toBe(500); // نفس الفئة ونفس المقاس
  });
  it('never falls back to another category; missing boards keep their price and are flagged', () => {
    const r = auditContract(contract, 'غير موجودة', boards, new Map(), rows);
    expect(r.newRental).toBe(1000);
    expect(r.missingPrices).toBe(2);
    expect(r.boards[0].newSource).toContain('لا يوجد سعر');
  });
  it('uses monthly × months when the exact duration has no column', () => {
    expect(quoteCategoryPrice(rows, boards.get('1')!, 'البهلول', 'months', 4, 120)?.amount).toBe(1200);
  });
  it('prorates a board with its own dates inside the contract', () => {
    const c = { ...contract, billboard_prices: JSON.stringify([{ billboardId: '1', baseRental: 300, startDate: '2025-02-15', endDate: '2025-03-31' }]) };
    const r = auditContract(c, 'البهلول', boards, new Map(), rows);
    expect(r.boards[0].customDays).toBe(45);
    expect(r.newRental).toBe(375); // 750 × 45/90
  });
  it('builds year presets and filters by start date', () => {
    expect(periodPresets([contract]).map(p => p.label)).toContain('سنة 2025');
    expect(inPeriod(contract, '2025-01-01', '2025-12-31')).toBe(true);
    expect(inPeriod(contract, '2026-01-01', '')).toBe(false);
  });
});

describe('level check', () => {
  it('flags a level that changed since the contract or is not priced in the category', async () => {
    const { checkLevel } = await import('@/utils/customerCategoryAudit');
    expect(checkLevel(rows, boards.get('1'), 'A', 'البهلول').status).toBe('ok');
    expect(checkLevel(rows, boards.get('1'), 'B', 'البهلول').status).toBe('changed');
    expect(checkLevel(rows, { ID: 1, Size: '12x4', size_id: 5, Level: 'C' }, '', 'البهلول').status).toBe('not-in-category');
    expect(checkLevel(rows, { ID: 1, Size: '12x4', Level: '' }, '', 'البهلول').status).toBe('missing');
  });
  it('reads ad type and the saved contract level', () => {
    const c = { ...contract, 'Ad Type': 'مطعم', billboards_data: JSON.stringify([{ id: '1', level: 'B' }]) };
    const r = auditContract(c, 'البهلول', boards, new Map(), rows);
    expect(r.adType).toBe('مطعم');
    expect(r.boards[0].levelStatus).toBe('changed');
    expect(r.levelIssues).toBe(1);
  });
});

describe('friend rental netting', () => {
  it('reprices our rentals from the customer at the same category and prorates by rental days', async () => {
    const { auditFriendRental } = await import('@/utils/customerCategoryAudit');
    const rental = { contract_number: 9, billboard_id: 1, friend_rental_cost: 600, start_date: '2025-01-01', end_date: '2025-03-31' };
    const other = { Contract_Number: 9, 'Contract Date': '2025-01-01', 'End Date': '2025-03-31', duration_months: 3, exchange_rate: '1' };
    expect(auditFriendRental(rental, other, 'البهلول', boards, rows).newCost).toBe(750);
    const half = auditFriendRental({ ...rental, end_date: '2025-02-14' }, other, 'البهلول', boards, rows);
    expect(half.newCost).toBe(375); // 750 × 45/90
    expect(auditFriendRental(rental, undefined, 'البهلول', boards, rows).newCost).toBe(750); // 90 يوم = 3 أشهر
  });
  it('tells whether the two differences cancel out', async () => {
    const { nettingVerdict } = await import('@/utils/customerCategoryAudit');
    expect(nettingVerdict(250, 240).cancels).toBe(true);
    expect(nettingVerdict(250, 100)).toMatchObject({ net: 150, cancels: false });
    expect(nettingVerdict(100, 250).text).toContain('لصالح الزبون');
  });
});
