import { describe, expect, it } from 'vitest';
import {
  buildCustomerPaymentsInventoryDoc,
  computePaymentsInventory,
  extractPaymentsAvailableYears,
  resolveInventoryPeriodRange,
  type InventoryPaymentInput,
} from '@/lib/customerPaymentsInventoryReport';

const samplePayments: InventoryPaymentInput[] = [
  {
    id: 'p-2024',
    paid_at: '2024-06-15',
    amount: 5000,
    method: 'نقدي',
    entry_type: 'receipt',
    contract_number: 100,
    notes: 'دفعة 2024',
  },
  {
    id: 'p-2025-a',
    distributed_payment_id: 'dist-2025',
    paid_at: '2025-12-31T22:00:00.000Z', // 2026-01-01 in Africa/Tripoli
    amount: 3000,
    method: 'تحويل بنكي',
    entry_type: 'receipt',
    contract_number: 201,
    reference: 'TRF-1',
    notes: 'حوالة بداية السنة',
  },
  {
    id: 'p-2025-b',
    distributed_payment_id: 'dist-2025',
    paid_at: '2025-12-31T22:00:00.000Z',
    amount: 2000,
    method: 'تحويل بنكي',
    entry_type: 'receipt',
    contract_number: 202,
    reference: 'TRF-1',
    notes: 'حوالة بداية السنة',
  },
  {
    id: 'p-2025-real',
    paid_at: '2025-09-10',
    amount: 4000,
    method: 'نقدي',
    entry_type: 'receipt',
    contract_number: 180,
    notes: 'دفعة 2025',
  },
  {
    id: 'p-2026-barter',
    paid_at: '2026-05-10',
    amount: 7500,
    method: 'مقايضة',
    entry_type: 'receipt',
    contract_number: 205,
    notes: 'مقايضة من إيجار لوحة <script>x</script>',
  },
  {
    id: 'p-inv-excluded',
    paid_at: '2026-05-12',
    amount: -10000,
    method: 'نقدي',
    entry_type: 'purchase_invoice',
  },
];

describe('customerPaymentsInventoryReport', () => {
  it('resolves period presets including single year, 2 years, 6 months, 3 months, and custom', () => {
    const now = new Date(2026, 11, 8); // 2026-12-08
    expect(resolveInventoryPeriodRange('all', { now })).toEqual({
      startDate: '',
      endDate: '',
      label: 'كل الفترات',
    });
    expect(resolveInventoryPeriodRange('year', { selectedYear: 2025, now })).toEqual({
      startDate: '2025-01-01',
      endDate: '2025-12-31',
      label: 'سنة 2025',
    });
    expect(resolveInventoryPeriodRange('last_2_years', { now })).toEqual({
      startDate: '2025-01-01',
      endDate: '2026-12-31',
      label: 'سنتان (2025 – 2026)',
    });
    const sixM = resolveInventoryPeriodRange('last_6_months', { now });
    expect(sixM.startDate).toBe('2026-06-08');
    expect(sixM.endDate).toBe('2026-12-08');

    const threeM = resolveInventoryPeriodRange('last_3_months', { now });
    expect(threeM.startDate).toBe('2026-09-08');
    expect(threeM.endDate).toBe('2026-12-08');

    const custom = resolveInventoryPeriodRange('custom', {
      customFrom: '2025-01-01',
      customTo: '2026-06-30',
    });
    expect(custom.label).toBe('من 01/01/2025 إلى 30/06/2026');
  });

  it('groups distributed payments, handles UTC midnight dates, and builds method + yearly breakdowns', () => {
    const years = extractPaymentsAvailableYears(samplePayments);
    expect(years).toContain(2024);
    expect(years).toContain(2025);
    expect(years).toContain(2026);

    const twoYears = computePaymentsInventory(samplePayments, {
      startDate: '2025-01-01',
      endDate: '2026-12-31',
      viewMode: 'grouped',
      contracts: [{ Contract_Number: 201, 'Ad Type': 'بولبو' }],
    });

    // 2024 (5,000) and purchase_invoice (-10,000) excluded
    expect(twoYears.rawCount).toBe(4);
    expect(twoYears.operationsCount).toBe(3); // p-2025-real + dist-2025 + p-2026-barter
    expect(twoYears.rows).toHaveLength(3);
    expect(twoYears.totalReceipts).toBe(16500);
    expect(twoYears.totalCashAndBankReceipts).toBe(9000);
    expect(twoYears.totalBarterReceipts).toBe(7500);

    // dist-2025 (2025-12-31T22:00:00Z -> 2026-01-01) grouped into 1 row of 5,000 in 2026
    const distRow = twoYears.rows.find((r) => r.isDistributed);
    expect(distRow?.date).toBe('2026-01-01');
    expect(distRow?.amount).toBe(5000);
    expect(distRow?.itemsCount).toBe(2);
    expect(distRow?.targetSummary).toContain('عقد #201 (بولبو)');
    expect(distRow?.targetSummary).toContain('عقد #202');

    expect(twoYears.yearlyBreakdown).toEqual([
      { year: '2025', count: 1, total: 4000 },
      { year: '2026', count: 2, total: 12500 },
    ]);

    const detailed = computePaymentsInventory(samplePayments, {
      startDate: '2025-01-01',
      endDate: '2026-12-31',
      viewMode: 'detailed',
    });
    expect(detailed.rows).toHaveLength(4);
    expect(detailed.totalReceipts).toBe(16500);

    const barterOnly = computePaymentsInventory(samplePayments, {
      startDate: '2025-01-01',
      endDate: '2026-12-31',
      methodFilter: 'barter',
    });
    expect(barterOnly.totalReceipts).toBe(7500);
    expect(barterOnly.rows).toHaveLength(1);
  });

  it('builds escaped printable unified document with method and multi-year inventory sections', () => {
    const inventory = computePaymentsInventory(samplePayments, {
      startDate: '2025-01-01',
      endDate: '2026-12-31',
      viewMode: 'grouped',
    });
    const doc = buildCustomerPaymentsInventoryDoc({
      customerName: 'عميل <b>تجربة</b>',
      customerPhone: '0911111111',
      periodLabel: 'سنتان (2025 – 2026)',
      methodFilterLabel: 'جميع طرق الدفع',
      viewMode: 'grouped',
      inventory,
      reportDate: new Date('2026-12-08T10:00:00Z'),
    });

    expect(doc.title).toBe('كشف وجرد الدفعات والإيصالات');
    expect(doc.total?.value).toBe('16,500 د.ل');
    expect(doc.info?.[0].value).toBe('عميل &lt;b&gt;تجربة&lt;/b&gt;');
    // 3 sections: method breakdown + yearly breakdown (>1 year) + payments table
    expect(doc.sections).toHaveLength(3);
    expect(doc.sections?.[1].title).toContain('الجرد السنوي');
    const tableSection = doc.sections?.[2];
    const allNotes =
      tableSection && 'rows' in tableSection
        ? tableSection.rows.map((r) => String(r.notes || '')).join(' ')
        : '';
    expect(allNotes).toContain('&lt;script&gt;');
  });

  it('reclassifies legacy cash-tagged distributed friend barter payments accurately as barter without touching real cash', () => {
    const payments: InventoryPaymentInput[] = [
      // مقايضة مسجلة بطريقة مقايضة
      {
        id: 'b-explicit',
        distributed_payment_id: 'dist-explicit',
        paid_at: '2026-07-06',
        created_at: '2026-07-07T04:13:26.837Z',
        amount: 15500,
        method: 'مقايضة',
        entry_type: 'receipt',
        notes: 'مقايضة من إيجار لوحة: عقد 1228',
      },
      // مقايضة جوتن #1185 سُجّلت تاريخياً بطريقة نقدي ودون ملاحظات (بندين ضمن نفس الدفعة الموزعة)
      {
        id: 'b-jotun-1',
        distributed_payment_id: 'dist-jotun',
        paid_at: '2026-11-05',
        created_at: '2026-11-06T22:32:32.808Z',
        amount: 50000,
        method: 'نقدي',
        entry_type: 'receipt',
        contract_number: 1001,
        notes: null,
      },
      {
        id: 'b-jotun-2',
        distributed_payment_id: 'dist-jotun',
        paid_at: '2026-11-05',
        created_at: '2026-11-06T22:32:32.808Z',
        amount: 32000,
        method: 'نقدي',
        entry_type: 'receipt',
        contract_number: 1002,
        notes: null,
      },
      // دفعة نقدية حقيقية لا تطابق أي تحديث إيجار صديق
      {
        id: 'real-cash',
        distributed_payment_id: 'dist-real-cash',
        paid_at: '2026-11-25',
        created_at: '2026-11-25T10:00:00.000Z',
        amount: 12000,
        method: 'نقدي',
        entry_type: 'receipt',
        contract_number: 1003,
      },
    ];

    const friendRentals = [
      { contract_number: 1228, used_as_payment: 15500, updated_at: '2026-07-07T04:13:26.837Z' },
      { contract_number: 1185, used_as_payment: 40000, updated_at: '2026-11-06T22:32:32.808Z' },
      { contract_number: 1185, used_as_payment: 42000, updated_at: '2026-11-06T22:32:32.808Z' },
    ];

    const inv = computePaymentsInventory(payments, {
      startDate: '2026-01-01',
      endDate: '2026-12-31',
      viewMode: 'grouped',
      friendRentals,
    });

    expect(inv.totalReceipts).toBe(109500);
    expect(inv.totalBarterReceipts).toBe(97500); // 15,500 + 82,000
    expect(inv.totalCashAndBankReceipts).toBe(12000);
    expect(inv.methodBreakdown.find((m) => m.method === 'مقايضة')).toEqual({
      method: 'مقايضة',
      count: 2,
      total: 97500,
      pct: 89.04,
    });
    expect(inv.methodBreakdown.find((m) => m.method === 'نقدي')).toEqual({
      method: 'نقدي',
      count: 1,
      total: 12000,
      pct: 10.96,
    });

    const jotunRow = inv.rows.find((r) => r.id === 'dist-dist-jotun');
    expect(jotunRow?.method).toBe('مقايضة');
    expect(jotunRow?.isBarter).toBe(true);
    expect(jotunRow?.notes).toContain('#1185');

    const cashOnly = computePaymentsInventory(payments, {
      startDate: '2026-01-01',
      endDate: '2026-12-31',
      methodFilter: 'non_barter',
      friendRentals,
    });
    expect(cashOnly.totalReceipts).toBe(12000);
    expect(cashOnly.rows).toHaveLength(1);
  });
});
