import { describe, it, expect } from 'vitest';
import {
  computeCustomerBarterReport,
  computeCustomerBarterSummary,
  extractBarterAvailableYears,
  isBarterPayment,
  toIsoDay,
} from '@/lib/customerBarterSummary';
import { buildCustomerBarterPrintDoc } from '@/lib/customerBarterReport';

describe('customerBarterSummary', () => {
  it('normalizes dates without timezone shift and validates barter payments', () => {
    expect(toIsoDay('2026-01-01T00:00:00Z')).toBe('2026-01-01');
    expect(toIsoDay('2026-03-31T22:00:00.000Z')).toBe('2026-04-01');
    expect(toIsoDay('2025-12-31T22:00:00.000Z')).toBe('2026-01-01');
    expect(toIsoDay('2025/3/7')).toBe('2025-03-07');
    expect(toIsoDay('')).toBe('');

    expect(isBarterPayment({ method: 'مقايضة', entry_type: 'receipt', amount: 500 })).toBe(true);
    expect(isBarterPayment({ method: 'barter', entry_type: 'payment', amount: 100 })).toBe(true);
    expect(isBarterPayment({ method: 'نقدي', entry_type: 'payment', amount: 1500, purchase_invoice_id: 'pur-1' })).toBe(true);
    expect(isBarterPayment({ method: 'نقدي', entry_type: 'receipt', amount: 800, notes: 'مقايضة من إيجار لوحة: عقد #1252' })).toBe(true);
    expect(isBarterPayment({ method: 'نقدي', entry_type: 'receipt', amount: 500 })).toBe(false);
    expect(isBarterPayment({ method: 'مقايضة', entry_type: 'purchase_invoice', amount: -500 })).toBe(false);
    expect(isBarterPayment({ method: 'مقايضة', entry_type: 'receipt', amount: 0 })).toBe(false);
  });

  it('computes all-time barter totals across payments, purchase invoices, and friend rentals without double counting', () => {
    const summary = computeCustomerBarterSummary({
      payments: [
        {
          id: 'p1',
          distributed_payment_id: 'dist-1',
          paid_at: '2026-03-10',
          amount: 4000,
          method: 'مقايضة',
          entry_type: 'receipt',
          purchase_invoice_id: 'pur-1',
          notes: 'مقايضة من فاتورة مشتريات PUR-100',
        },
        {
          id: 'p2',
          distributed_payment_id: 'dist-1',
          paid_at: '2026-03-10',
          amount: 2000,
          method: 'مقايضة',
          entry_type: 'receipt',
          purchase_invoice_id: 'pur-1',
          notes: 'مقايضة من فاتورة مشتريات PUR-100',
        },
        {
          id: 'p3',
          paid_at: '2026-05-15',
          amount: 1500,
          method: 'مقايضة',
          entry_type: 'payment',
          notes: 'مقايضة من إيجار لوحة: عقد #1200',
        },
        {
          id: 'p-cash',
          paid_at: '2026-03-12',
          amount: 9000,
          method: 'نقدي',
          entry_type: 'receipt',
        },
        {
          id: 'p-neg',
          paid_at: '2026-03-01',
          amount: -10000,
          method: 'نقدي',
          entry_type: 'purchase_invoice',
        },
      ],
      purchaseInvoices: [
        {
          id: 'pur-1',
          invoice_number: 'PUR-100',
          invoice_date: '2026-03-01',
          total_amount: 10000,
          used_as_payment: 6000,
        },
        {
          id: 'pur-del',
          invoice_number: 'PUR-DEL',
          invoice_date: '2026-03-02',
          total_amount: 5000,
          used_as_payment: 0,
          status: 'deleted',
        },
      ],
      friendRentals: [
        {
          id: 'fr-1',
          contract_number: 1200,
          billboard_id: 55,
          friend_rental_cost: 3500,
          used_as_payment: 1500,
          start_date: '2026-05-01',
        },
      ],
    });

    expect(summary.executedPaymentsTotal).toBe(7500);
    expect(summary.executedOperationsCount).toBe(2);
    expect(summary.executedFromPurchase).toBe(6000);
    expect(summary.executedFromFriend).toBe(1500);
    expect(summary.executedOther).toBe(0);

    expect(summary.purchaseTotal).toBe(10000);
    expect(summary.purchaseUsed).toBe(6000);
    expect(summary.purchaseAvailable).toBe(4000);
    expect(summary.purchaseCount).toBe(1);

    expect(summary.friendTotal).toBe(3500);
    expect(summary.friendUsed).toBe(1500);
    expect(summary.friendAvailable).toBe(2000);
    expect(summary.friendCount).toBe(1);

    expect(summary.totalAvailable).toBe(6000);
    expect(summary.totalUsed).toBe(7500);
    expect(summary.sourcesTotal).toBe(13500);
    expect(summary.combinedTotal).toBe(13500);
  });

  it('filters accurately by year and custom date range and reconciles historical friend barter payments', () => {
    const sources = {
      payments: [
        {
          id: 'p-2025',
          paid_at: '2025-11-20',
          amount: 2000,
          method: 'مقايضة',
          entry_type: 'receipt',
          notes: 'مقايضة من فاتورة مشتريات PUR-2025',
        },
        {
          id: 'p-2026-a',
          paid_at: '2026-02-10',
          amount: 1200,
          method: 'مقايضة',
          entry_type: 'receipt',
          contract_number: 900,
          notes: 'مقايضة من إيجار لوحة: عقد #900',
        },
        {
          id: 'p-2026-b',
          paid_at: '2026-07-05',
          amount: 800,
          method: 'مقايضة',
          entry_type: 'receipt',
          notes: 'مقايضة يدوية',
        },
      ],
      purchaseInvoices: [
        {
          id: 'pur-25',
          invoice_date: '2025-11-01',
          total_amount: 5000,
          used_as_payment: 2000,
        },
        {
          id: 'pur-26',
          invoice_date: '2026-04-15',
          total_amount: 3000,
          used_as_payment: 0,
        },
      ],
      friendRentals: [
        {
          id: 'fr-26',
          contract_number: 900,
          billboard_id: 10,
          friend_rental_cost: 2500,
          used_as_payment: 0,
          start_date: '2026-02-01',
        },
      ],
    };

    const y2026Report = computeCustomerBarterReport(sources, {
      startDate: '2026-01-01',
      endDate: '2026-12-31',
    });
    const y2026 = y2026Report.summary;

    expect(y2026.executedPaymentsTotal).toBe(2000);
    expect(y2026.executedOperationsCount).toBe(2);
    expect(y2026.executedFromFriend).toBe(1200);
    expect(y2026.executedOther).toBe(800);
    expect(y2026.purchaseTotal).toBe(3000);
    expect(y2026.purchaseAvailable).toBe(3000);
    expect(y2026.friendTotal).toBe(2500);
    expect(y2026.friendUsed).toBe(1200);
    expect(y2026.friendAvailable).toBe(1300);
    expect(y2026.totalUsed).toBe(2000);
    expect(y2026.combinedTotal).toBe(6300);

    expect(y2026Report.executedRows.map((r) => r.id)).toEqual(['p-2026-a', 'p-2026-b']);
    expect(y2026Report.executedRows[0].targetLabel).toBe('عقد #900');
    expect(y2026Report.purchaseRows).toHaveLength(1);
    expect(y2026Report.friendRows).toHaveLength(1);

    const q1 = computeCustomerBarterSummary(sources, {
      startDate: '2026-01-01',
      endDate: '2026-03-31',
    });
    expect(q1.executedPaymentsTotal).toBe(1200);
    expect(q1.purchaseTotal).toBe(0);
    expect(q1.friendTotal).toBe(2500);
    expect(q1.friendAvailable).toBe(1300);
    expect(q1.combinedTotal).toBe(2500);

    const years = extractBarterAvailableYears(sources);
    expect(years).toContain(2025);
    expect(years).toContain(2026);
    expect(years[0]).toBeGreaterThanOrEqual(years[years.length - 1]);
  });

  it('includes Contract.friend_rental_data fallback without duplicating friend_billboard_rentals', () => {
    const summary = computeCustomerBarterSummary({
      linkedFriendCompanyName: 'شركة الصديق',
      friendRentals: [
        {
          id: 'fr-existing',
          contract_number: 500,
          billboard_id: 1,
          friend_rental_cost: 1000,
          used_as_payment: 0,
          start_date: '2026-01-15',
        },
      ],
      contracts: [
        {
          Contract_Number: 500,
          'Contract Date': '2026-01-15',
          friend_rental_data: JSON.stringify([
            {
              billboardId: 1,
              friendCompanyName: 'شركة الصديق',
              friendRentalCost: 1000,
              startDate: '2026-01-15',
            },
            {
              billboardId: 2,
              friendCompanyName: 'شركة الصديق',
              friendRentalCost: 750,
              startDate: '2026-01-20',
            },
          ]),
        },
      ],
    });

    expect(summary.friendTotal).toBe(1750);
    expect(summary.friendAvailable).toBe(1750);
    expect(summary.friendCount).toBe(1);
    expect(summary.combinedTotal).toBe(1750);
  });

  it('builds escaped printable unified document for the selected period', () => {
    const report = computeCustomerBarterReport({
      payments: [
        {
          id: 'p1',
          paid_at: '2026-04-02',
          amount: 1500,
          method: 'مقايضة',
          entry_type: 'receipt',
          contract_number: 112,
          purchase_invoice_id: 'inv-1',
          notes: 'مقايضة <script>alert(1)</script>',
        },
      ],
      purchaseInvoices: [
        {
          id: 'inv-1',
          invoice_number: 'PUR-01',
          invoice_name: 'مشتريات <معدات>',
          invoice_date: '2026-04-01',
          total_amount: 4000,
          used_as_payment: 1500,
        },
      ],
      friendRentals: [],
    });

    const doc = buildCustomerBarterPrintDoc({
      customerName: 'عميل <b>اختبار</b>',
      customerCompany: 'شركة الأفق',
      customerPhone: '0910000000',
      hasFriendCompany: false,
      periodLabel: 'سنة 2026',
      report,
      reportDate: new Date('2026-04-10T10:00:00Z'),
    });

    expect(doc.title).toBe('تقرير المقايضات والتوازن');
    expect(doc.total?.value).toBe('4,000 د.ل');
    expect(doc.info?.[0].value).toBe('عميل &lt;b&gt;اختبار&lt;/b&gt;');
    expect(doc.sections).toHaveLength(3);
    expect(doc.sections?.[0]?.title).toContain('أولاً:');
    expect(doc.sections?.[1]?.title).toContain('ثانياً:');
    expect(doc.sections?.[2]?.title).toContain('ثالثاً:');
    const execSection = doc.sections?.[2];
    expect(execSection && 'rows' in execSection ? execSection.rows[0].notes : '').toContain('&lt;script&gt;');
  });

  it('reconciles Jotun + multiple Bulbo contracts across years, UTC midnight timestamps, and cash-tagged friend settlements', () => {
    const bahloulSources = {
      linkedFriendCompanyName: 'أثر للدعاية والإعلان',
      contracts: [
        { Contract_Number: 2001, 'Contract Date': '2025-06-15', 'Ad Type': 'حملة صيفية', Total: 120000 },
        { Contract_Number: 2002, 'Contract Date': '2026-03-10', 'Ad Type': 'حملة ربيعية', Total: 84000 },
      ],
      extraContracts: [
        {
          Contract_Number: 1185,
          'Ad Type': 'جوتن',
          friend_rental_data: JSON.stringify([
            { billboardId: 777, friendCompanyName: 'أثر للدعاية والإعلان', friendRentalCost: 82000, startDate: '2025-12-28' },
          ]),
        },
        { Contract_Number: 1243, 'Ad Type': 'حملة بولبو مصراتة' },
        { Contract_Number: 1291, 'Ad Type': 'بولبو مصراتة 2' },
        { Contract_Number: 1328, 'Ad Type': 'حملة بولبو مصراتة' },
      ],
      purchaseInvoices: [
        {
          id: 'pur-jotun',
          invoice_number: 'PUR-1',
          invoice_name: 'فاتورة عقد جوتن مصراتة',
          invoice_date: '2026-01-14T22:00:00.000Z',
          total_amount: 14500,
          used_as_payment: 14500,
        },
        {
          id: 'pur-bulbo',
          invoice_number: 'PUR-2',
          invoice_name: 'قيمة عقد كولة بولبو مصراتة',
          invoice_date: '2026-01-14T22:00:00.000Z',
          total_amount: 23500,
          used_as_payment: 23500,
        },
        {
          id: 'pur-other',
          invoice_number: 'PUR-3',
          invoice_name: 'مشتريات متنوعة',
          invoice_date: '2026-01-14T22:00:00.000Z',
          total_amount: 27000,
          used_as_payment: 27000,
        },
      ],
      friendRentals: [
        {
          id: 'fr-1130',
          contract_number: 1130,
          billboard_id: 10,
          friend_rental_cost: 2000,
          used_as_payment: 2000,
          start_date: '2025-10-31T22:00:00.000Z',
        },
        {
          id: 'fr-1185-jotun',
          contract_number: 1185,
          billboard_id: 20,
          friend_rental_cost: 82000,
          used_as_payment: 82000,
          start_date: '2025-12-27T22:00:00.000Z',
        },
        {
          id: 'fr-1211',
          contract_number: 1211,
          billboard_id: 30,
          friend_rental_cost: 5000,
          used_as_payment: 5000,
          start_date: '2026-02-11T22:00:00.000Z',
        },
        {
          id: 'fr-1228',
          contract_number: 1228,
          billboard_id: 40,
          friend_rental_cost: 15500,
          used_as_payment: 15500,
          start_date: '2026-03-31T22:00:00.000Z',
        },
        {
          id: 'fr-1243-bulbo1-a',
          contract_number: 1243,
          billboard_id: 50,
          friend_rental_cost: 6000,
          used_as_payment: 6000,
          start_date: '2026-05-07T21:00:00.000Z',
        },
        {
          id: 'fr-1243-bulbo1-b',
          contract_number: 1243,
          billboard_id: 51,
          friend_rental_cost: 3000,
          used_as_payment: 3000,
          start_date: '2026-05-07T21:00:00.000Z',
        },
        {
          id: 'fr-1243-bulbo1-c',
          contract_number: 1243,
          billboard_id: 52,
          friend_rental_cost: 3000,
          used_as_payment: 3000,
          start_date: '2026-05-07T21:00:00.000Z',
        },
        {
          id: 'fr-1291-bulbo2',
          contract_number: 1291,
          billboard_id: 60,
          friend_rental_cost: 6000,
          used_as_payment: 6000,
          start_date: '2026-08-04T21:00:00.000Z',
        },
        {
          id: 'fr-1293',
          contract_number: 1293,
          billboard_id: 70,
          friend_rental_cost: 4500,
          used_as_payment: 0,
          start_date: '2026-08-11T21:00:00.000Z',
        },
        {
          id: 'fr-1328-bulbo3',
          contract_number: 1328,
          billboard_id: 80,
          friend_rental_cost: 12000,
          used_as_payment: 12000,
          start_date: '2026-11-04T22:00:00.000Z',
        },
      ],
      payments: [
        // 4 مقايضات مشتريات سُجلت بتاريخ 2025-12-28 عن فواتير 2026-01-15
        {
          id: 'p-pur',
          paid_at: '2025-12-27T22:00:00.000Z',
          amount: 65000,
          method: 'مقايضة',
          entry_type: 'receipt',
          notes: 'مقايضة من فاتورة مشتريات PUR-1',
        },
        // إيجارات صديقة صُرّفت سابقاً عبر SmartDistributeDialog بطريقة نقدي ودون ملاحظات
        {
          id: 'p-jotun-cash-bug',
          paid_at: '2026-11-05T22:00:00.000Z',
          amount: 82000,
          method: 'نقدي',
          entry_type: 'receipt',
          notes: null,
        },
        {
          id: 'p-bulbo-1-cash-bug',
          paid_at: '2026-11-05T22:00:00.000Z',
          amount: 12000,
          method: 'نقدي',
          entry_type: 'receipt',
          notes: null,
        },
        {
          id: 'p-bulbo-3-cash-bug',
          paid_at: '2026-11-05T22:00:00.000Z',
          amount: 12000,
          method: 'نقدي',
          entry_type: 'receipt',
          notes: null,
        },
        // إيجاران مسجلان كمقايضة
        {
          id: 'p-1211',
          paid_at: '2026-07-06T21:00:00.000Z',
          amount: 5000,
          method: 'مقايضة',
          entry_type: 'receipt',
          notes: 'مقايضة من إيجار لوحة',
        },
        {
          id: 'p-1228',
          paid_at: '2026-07-06T21:00:00.000Z',
          amount: 15500,
          method: 'مقايضة',
          entry_type: 'receipt',
          notes: 'مقايضة من إيجار لوحة',
        },
      ],
    };

    const allTime = computeCustomerBarterReport(bahloulSources);
    expect(allTime.summary.purchaseTotal).toBe(65000);
    expect(allTime.summary.friendTotal).toBe(139000);
    expect(allTime.summary.totalUsed).toBe(199500);
    expect(allTime.summary.totalAvailable).toBe(4500);
    expect(allTime.summary.combinedTotal).toBe(204000);
    expect(allTime.summary.customerContractsTotal).toBe(204000);
    expect(allTime.summary.customerContractsCount).toBe(2);
    expect(allTime.summary.balanceDiff).toBe(0);
    expect(allTime.summary.balanceStatus).toBe('balanced');
    expect(allTime.summary.barterCoveragePct).toBe(100);
    expect(allTime.friendRows).toHaveLength(10);
    expect(allTime.friendContracts).toHaveLength(8);
    expect(allTime.summary.friendCount).toBe(8);
    expect(allTime.friendContracts.find((r) => r.contractNumber === 1185)?.adType).toBe('جوتن');
    expect(allTime.friendContracts.find((r) => r.contractNumber === 1243)?.boardsCount).toBe(3);
    expect(allTime.friendContracts.find((r) => r.contractNumber === 1243)?.cost).toBe(12000);
    expect(allTime.friendContracts.find((r) => r.contractNumber === 1291)?.adType).toBe('بولبو مصراتة 2');
    expect(allTime.friendContracts.find((r) => r.contractNumber === 1328)?.adType).toBe('حملة بولبو مصراتة');

    const y2025 = computeCustomerBarterSummary(bahloulSources, {
      startDate: '2025-01-01',
      endDate: '2025-12-31',
    });
    expect(y2025.purchaseTotal).toBe(0);
    expect(y2025.friendTotal).toBe(84000);
    expect(y2025.totalUsed).toBe(84000);
    expect(y2025.combinedTotal).toBe(84000);
    expect(y2025.customerContractsTotal).toBe(120000);
    expect(y2025.balanceDiff).toBe(36000);
    expect(y2025.balanceStatus).toBe('for_us');

    const y2026 = computeCustomerBarterSummary(bahloulSources, {
      startDate: '2026-01-01',
      endDate: '2026-12-31',
    });
    expect(y2026.purchaseTotal).toBe(65000);
    expect(y2026.friendTotal).toBe(55000);
    expect(y2026.totalUsed).toBe(115500);
    expect(y2026.totalAvailable).toBe(4500);
    expect(y2026.combinedTotal).toBe(120000);
    expect(y2026.customerContractsTotal).toBe(84000);
    expect(y2026.balanceDiff).toBe(-36000);
    expect(y2026.balanceStatus).toBe('for_them');
    expect(y2025.combinedTotal + y2026.combinedTotal).toBe(allTime.summary.combinedTotal);

    const april2026 = computeCustomerBarterReport(bahloulSources, {
      startDate: '2026-04-01',
      endDate: '2026-04-30',
    });
    expect(april2026.friendRows.map((r) => r.contractNumber)).toEqual([1228]);

    const printDoc = buildCustomerBarterPrintDoc({
      customerName: 'محمد علي البهلول',
      friendCompanyName: 'أثر للدعاية والإعلان',
      hasFriendCompany: true,
      periodLabel: 'كل الفترات',
      report: allTime,
    });
    expect(printDoc.sections?.[0]?.title).toContain('أولاً:');
    expect(printDoc.sections?.[0]?.title).toContain('مقارنة التوازن');
    expect(printDoc.sections?.[1]?.title).toContain('ثانياً:');
    expect(printDoc.sections?.[3]?.title).toContain('العقود التي أخذها منا');
    const friendSection = printDoc.sections?.[1];
    const contractCells =
      friendSection && 'rows' in friendSection
        ? friendSection.rows.map((row) => String(row.contract || ''))
        : [];
    expect(contractCells).toHaveLength(8);
    expect(contractCells.some((c) => c.includes('#1185') && c.includes('جوتن'))).toBe(true);
    expect(contractCells.some((c) => c.includes('#1243') && c.includes('حملة بولبو مصراتة'))).toBe(true);
    expect(contractCells.some((c) => c.includes('#1328') && c.includes('حملة بولبو مصراتة'))).toBe(true);
  });
});

describe('مراجعة: التاريخ وفواتير المشتريات', () => {
  it('يعامل منتصف الليل المحلي المخزن بـ UTC كاليوم التالي ويحوّل الطوابع الفعلية لتوقيت طرابلس', () => {
    expect(toIsoDay('2026-05-07T21:00:00.000Z')).toBe('2026-05-08');
    expect(toIsoDay('2026-12-31T22:00:00+00')).toBe('2027-01-01');
    expect(toIsoDay('2026-11-06T20:33:01.123Z')).toBe('2026-11-06');
    expect(toIsoDay('2026-11-06T22:33:01.123Z')).toBe('2026-11-07');
  });

  it('يحتسب المستخدم من فاتورة المشتريات من الدفعات المرتبطة عند عدم تحديث used_as_payment', () => {
    const r = computeCustomerBarterReport({
      purchaseInvoices: [{ id: 'inv-1', invoice_number: 'PUR-9', invoice_date: '2026-01-01', total_amount: 10000, used_as_payment: 0 }],
      payments: [{ id: 'p1', amount: 4000, method: 'مقايضة', entry_type: 'receipt', purchase_invoice_id: 'inv-1', paid_at: '2026-02-01' }],
    });
    expect(r.summary.purchaseUsed).toBe(4000);
    expect(r.summary.purchaseAvailable).toBe(6000);
    expect(r.summary.combinedTotal).toBe(10000);
    expect(r.summary.executedOther).toBe(0);
  });
});
