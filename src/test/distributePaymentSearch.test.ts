import { describe, it, expect } from 'vitest';
import type { DistTarget } from '@/services/distributionTargets';
import { getTargetAllocationCap, setTargetAllocation, toggleTargetAllocation } from '@/lib/smartAllocation';

const normalizeArabicSearch = (text: string) => {
  return String(text || '')
    .trim()
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
};

function filterTargets(
  targets: DistTarget[],
  filter: 'all' | DistTarget['type'],
  searchQuery: string,
  selectedAdType: string
): DistTarget[] {
  const matchesSearch = (t: DistTarget) => {
    if (selectedAdType !== 'all') {
      const targetAd = normalizeArabicSearch(t.adType || '');
      const filterAd = normalizeArabicSearch(selectedAdType);
      if (!targetAd.includes(filterAd)) return false;
    }
    if (!searchQuery.trim()) return true;
    const q = normalizeArabicSearch(searchQuery);
    const ad = normalizeArabicSearch(t.adType || '');
    const sub = normalizeArabicSearch(t.subtitle || '');
    const name = normalizeArabicSearch(t.displayName || '');
    const cNum = t.contractNumber ? normalizeArabicSearch(String(t.contractNumber)) : '';
    const idStr = normalizeArabicSearch(String(t.id || ''));
    return ad.includes(q) || sub.includes(q) || name.includes(q) || cNum.includes(q) || idStr.includes(q);
  };

  return targets.filter(t => (filter === 'all' || t.type === filter) && matchesSearch(t));
}

describe('SmartDistributeDialog: Contract Ad Type Search & Filtering', () => {
  const mockTargets: DistTarget[] = [
    {
      key: 'contract:1237',
      id: 1237,
      type: 'contract',
      displayName: 'عقد #1237',
      adType: 'معرض ليبيا للإستثمار',
      subtitle: 'معرض ليبيا للإستثمار · 2026-05-01 ← 2026-10-28',
      contractNumber: 1237,
      totalAmount: 27100,
      paidAmount: 15000,
      remainingAmount: 12100,
      selected: false,
      allocatedAmount: 0,
      date: '2026-05-01',
    },
    {
      key: 'contract:1287',
      id: 1287,
      type: 'contract',
      displayName: 'عقد #1287',
      adType: 'نوار والتقدم',
      subtitle: 'نوار والتقدم · 2026-11-04 ← 2027-05-04',
      contractNumber: 1287,
      totalAmount: 292000,
      paidAmount: 100000,
      remainingAmount: 192000,
      selected: false,
      allocatedAmount: 0,
      date: '2026-11-04',
    },
    {
      key: 'contract:1322',
      id: 1322,
      type: 'contract',
      displayName: 'عقد #1322',
      adType: 'ميراج جميع المدن',
      subtitle: 'ميراج جميع المدن · 2026-10-01 ← 2027-04-01',
      contractNumber: 1322,
      totalAmount: 50000,
      paidAmount: 10000,
      remainingAmount: 40000,
      selected: false,
      allocatedAmount: 0,
      date: '2026-10-01',
    },
    {
      key: 'composite:op-1',
      id: 'task-1',
      type: 'composite_task',
      displayName: 'إعادة تركيب رقم 1 (عقد #1237)',
      adType: 'معرض ليبيا للإستثمار',
      subtitle: 'معرض ليبيا للإستثمار · #1237 · فرقة عبدالرزاق',
      contractNumber: 1237,
      totalAmount: 4300,
      paidAmount: 0,
      remainingAmount: 4300,
      selected: false,
      allocatedAmount: 0,
      date: '2026-08-17',
    },
    {
      key: 'printed:pinv-10',
      id: 'pinv-10',
      type: 'printed_invoice',
      displayName: 'فاتورة طباعة #88',
      totalAmount: 2000,
      paidAmount: 500,
      remainingAmount: 1500,
      selected: false,
      allocatedAmount: 0,
      date: '2026-09-01',
    },
  ];

  it('filters contracts by ad type accurately using text search', () => {
    const result = filterTargets(mockTargets, 'all', 'معرض ليبيا', 'all');
    expect(result).toHaveLength(2);
    expect(result.map(r => r.key)).toEqual(['contract:1237', 'composite:op-1']);
  });

  it('normalizes Arabic characters including hamzas and tashkeel', () => {
    // بحث بألف بدون همزة "معرض ليبيا للاستثمار" بينما المخزن "معرض ليبيا للإستثمار"
    const result = filterTargets(mockTargets, 'all', 'معرض ليبيا للاستثمار', 'all');
    expect(result).toHaveLength(2);
    expect(result[0].key).toBe('contract:1237');
  });

  it('filters by selected ad type dropdown', () => {
    const result = filterTargets(mockTargets, 'all', '', 'نوار والتقدم');
    expect(result).toHaveLength(1);
    expect(result[0].contractNumber).toBe(1287);
    expect(result[0].adType).toBe('نوار والتقدم');
  });

  it('filters by contract category and ad type simultaneously', () => {
    // حصر التبويب على العقود فقط وتحديد نوع إعلان "معرض"
    const result = filterTargets(mockTargets, 'contract', 'معرض', 'all');
    expect(result).toHaveLength(1);
    expect(result[0].key).toBe('contract:1237');
  });

  it('supports searching by contract number with eastern or western digits', () => {
    const western = filterTargets(mockTargets, 'all', '1322', 'all');
    expect(western).toHaveLength(1);
    expect(western[0].key).toBe('contract:1322');

    const eastern = filterTargets(mockTargets, 'all', '١٣٢٢', 'all');
    expect(eastern).toHaveLength(1);
    expect(eastern[0].key).toBe('contract:1322');
  });

  it('returns all items when search query is empty and ad type is "all"', () => {
    const all = filterTargets(mockTargets, 'all', '', 'all');
    expect(all).toHaveLength(mockTargets.length);
  });
});

describe('SmartDistributeDialog: Entered amount cap on cancel & re-select', () => {
  const baseRows = [
    { key: 'contract:1', remainingAmount: 10000, selected: false, allocatedAmount: 0 },
    { key: 'contract:2', remainingAmount: 8000, selected: false, allocatedAmount: 0 },
  ];

  it('caps contract allocation by entered amount after cancelling and returning to it', () => {
    const enteredAmount = 5000;

    // 1. Select contract 1 -> gets 5,000 (entered amount), not 10,000
    let rows = toggleTargetAllocation(baseRows, 'contract:1', true, enteredAmount);
    expect(rows[0]).toMatchObject({ selected: true, allocatedAmount: 5000 });

    // 2. Cancel contract 1 -> resets to 0
    rows = toggleTargetAllocation(rows, 'contract:1', false, enteredAmount);
    expect(rows[0]).toMatchObject({ selected: false, allocatedAmount: 0 });

    // 3. Allocate 3,000 on contract 2 -> 2,000 remains available
    rows = setTargetAllocation(rows, 'contract:2', 3000, enteredAmount);
    expect(rows[1]).toMatchObject({ selected: true, allocatedAmount: 3000 });

    // 4. Return to contract 1 -> restricted to remaining 2,000 from entered amount
    rows = toggleTargetAllocation(rows, 'contract:1', true, enteredAmount);
    expect(rows[0]).toMatchObject({ selected: true, allocatedAmount: 2000 });
  });

  it('sets 0 instead of full remainingAmount when entered amount is completely used elsewhere', () => {
    const enteredAmount = 5000;
    let rows = toggleTargetAllocation(baseRows, 'contract:2', true, enteredAmount);
    expect(rows[1]).toMatchObject({ selected: true, allocatedAmount: 5000 });

    // Re-selecting contract 1 when free pool is 0 must stay capped at 0 (not jump to 10,000)
    rows = toggleTargetAllocation(rows, 'contract:1', true, enteredAmount);
    expect(rows[0]).toMatchObject({ selected: true, allocatedAmount: 0 });
    expect(getTargetAllocationCap(rows[0], rows, enteredAmount)).toBe(0);

    // Direct manual input on contract 1 is also capped at 0
    rows = setTargetAllocation(rows, 'contract:1', 9000, enteredAmount);
    expect(rows[0]).toMatchObject({ selected: false, allocatedAmount: 0 });
  });

  it('clamps direct amount input by enteredAmount minus other contracts', () => {
    const enteredAmount = 5000;
    let rows = setTargetAllocation(baseRows, 'contract:2', 2000, enteredAmount);
    rows = setTargetAllocation(rows, 'contract:1', 6000, enteredAmount);
    expect(rows[0]).toMatchObject({ selected: true, allocatedAmount: 3000 });
  });
});
