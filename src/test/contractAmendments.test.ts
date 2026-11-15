import { describe, expect, it } from 'vitest';
import { amendmentChangeLines, buildFormalAmendmentPages, buildAmendmentHistoryPages, contractDocumentHeading, inferAmendmentReason, type ContractAmendment } from '@/utils/contractAmendments';

const version = (number: number, changes: ContractAmendment['changes']): ContractAmendment => ({
  id: `version-${number}`, contract_number: 1294, amendment_number: number,
  created_at: '2026-10-26T10:00:00Z', changes, total_before: 6000, total_after: 6500,
});

describe('numbered contract document output', () => {
  it('labels original contracts and amendments without changing the parent number', () => {
    expect(contractDocumentHeading(1294, 0)).toBe('عقد إيجار مواقع إعلانية رقم: 1294');
    expect(contractDocumentHeading(1294, 2)).toBe('ملحق العقد رقم: 2 للعقد رقم: 1294');
  });
  it('keeps ordinary contracts free of empty history pages', () => {
    expect(buildAmendmentHistoryPages([], '/bgc2.svg', 1294)).toBe('');
    expect(buildAmendmentHistoryPages([version(0, [])], '/bgc2.svg', 1294)).toBe('');
  });
  it('prints before/after changes and escapes customer text', () => {
    const html = buildAmendmentHistoryPages([version(1, [{ field: 'Customer Name', before: 'قديم', after: '<script>alert(1)</script>' }])], '/bgc2.svg', 1294);
    expect(html).toContain('سجل تعديلات العقد رقم 1294');
    expect(html).toContain('اسم الزبون');
    expect(html).toContain('قديم');
    expect(html).toContain('&lt;script&gt;');
    expect(html).not.toContain('<script>');
  });
  it('paginates long amendment histories onto separate A4 pages', () => {
    const history = Array.from({ length: 23 }, (_, i) => version(i + 1, [{ field: 'Total', before: i * 100, after: (i + 1) * 100 }]));
    const html = buildAmendmentHistoryPages(history, '/bgc2.svg', 1294);
    expect(html.match(/class="print-page contract-amendment-history"/g)).toHaveLength(3);
    expect(html).toContain('صفحة 3');
    expect(html.match(/<tr>/g)).toHaveLength(26);
  });
  it('uses readable labels for payment and service changes', () => {
    expect(amendmentChangeLines([
      { field: 'print_cost_enabled', before: 'false', after: 'true' },
      { field: 'installments_data', before: [{ amount: 100 }], after: [{ amount: 50 }, { amount: 50 }] },
    ])).toEqual([
      { label: 'تفعيل الطباعة', before: 'غير مفعّل', after: 'مفعّل' },
      { label: 'جدول الدفعات', before: '1 دفعات', after: '2 دفعات' },
    ]);
  });
});


it('paginates formal amendment details and escapes customer text', () => {
  const row = version(1, Array.from({ length: 20 }, (_, i) => ({ field: 'Ad Type', before: `old-${i}`, after: `<script>${i}</script>` })));
  const html = buildFormalAmendmentPages([row], '/bg.svg', 1294, 'د.ل');
  expect((html.match(/class="print-page contract-formal-amendment"/g) || []).length).toBeGreaterThan(1);
  expect(html).not.toContain('<script>');
  expect(html).toContain('&lt;script&gt;19');
  expect((html.match(/الطرف الأول: الشركة/g) || []).length).toBe(1);
  expect(html).not.toContain('top:530px;bottom:150px;background:white');
  expect(html).not.toContain('top:530px;bottom:150px;background:#fff');
  expect(buildFormalAmendmentPages([], '/bg.svg', 1294, 'د.ل')).toBe('');
});

describe('readable amendment reasons and filtered per-board diffs', () => {
  const billboardNames = { '21': 'TR-TC0021', '58': 'TR-HA0058', '89': 'TR-HA0089', '1236': 'SJ1236' };

  it('explains paused billboard replacement and omits unchanged board prices', () => {
    const row: ContractAmendment = {
      id: 'a1',
      contract_number: 1191,
      amendment_number: 1,
      created_at: '2026-11-09T19:52:57Z',
      total_before: 148500,
      total_after: 148500,
      changes: [
        { field: 'billboard_ids', before: '58,21,89', after: '58,89,1236' },
        {
          field: 'billboard_prices',
          before: [
            { billboardId: '58', finalPrice: 49500 },
            { billboardId: '21', finalPrice: 49500 },
            { billboardId: '89', finalPrice: 49500 },
          ],
          after: [
            { billboardId: '58', finalPrice: 49500 },
            { billboardId: '89', finalPrice: 49500 },
            { billboardId: '1236', finalPrice: 10200, startDate: '2026-11-09', endDate: '2027-01-23', _replacement_of: 'pause-id' },
          ],
        },
        { field: 'billboards_count', before: 3, after: 3 },
      ],
    };

    expect(inferAmendmentReason(row, { billboardNames })).toContain('استبدال لوحة موقوفة: TR-TC0021 (#21) ← SJ1236 (#1236)');

    const lines = amendmentChangeLines(row.changes, { billboardNames });
    expect(lines.some(l => l.label === 'عدد اللوحات')).toBe(false);
    const priceLine = lines.find(l => l.label === 'أسعار اللوحات ومددها');
    expect(priceLine?.before).toContain('TR-TC0021 (#21)');
    expect(priceLine?.before).not.toContain('TR-HA0058');
    expect(priceLine?.after).toContain('SJ1236 (#1236)');
  });

  it('filters noise fields, equivalent 12-month duration, and formats object payments clearly', () => {
    const row: ContractAmendment = {
      id: 'a2',
      contract_number: 1191,
      amendment_number: 2,
      created_at: '2026-11-15T20:20:19Z',
      total_before: 148500,
      total_after: 151500,
      changes: [
        { field: 'Duration', before: '12 شهر', after: 'سنة كاملة' },
        { field: 'design_data', before: [{ a: 1 }], after: [{ a: 1 }, { a: 2 }] },
        { field: 'friend_rental_data', before: null, after: [{ billboardId: '89' }] },
        { field: 'fee', before: '4329', after: '3369' },
        { field: 'installments_data', before: [{ amount: 1 }, { amount: 2 }, { amount: 3 }, { amount: 4 }], after: [{ amount: 76000 }, { amount: 75500 }] },
        { field: 'Payment 1', before: { type: 'عند التوقيع', amount: 29700 }, after: { type: 'عند التوقيع', amount: 76000 } },
        {
          field: 'billboard_prices',
          before: [{ billboardId: '58', finalPrice: 49500 }, { billboardId: '89', finalPrice: 49500 }, { billboardId: '1236', finalPrice: 10200 }],
          after: [{ billboardId: '58', finalPrice: 51000 }, { billboardId: '89', finalPrice: 51000 }, { billboardId: '1236', finalPrice: 10200 }],
        },
        { field: 'Total', before: 148500, after: 151500 },
      ],
    };

    const reason = inferAmendmentReason(row, { billboardNames });
    expect(reason).toContain('تعديل أسعار/مدد اللوحات');
    expect(reason).toContain('تعديل جدول الدفعات');
    expect(reason).toContain('+');

    const lines = amendmentChangeLines(row.changes, { billboardNames });
    expect(lines.some(l => l.label === 'مدة العقد')).toBe(false);
    expect(lines.some(l => l.label === 'تصاميم اللوحات')).toBe(false);
    expect(lines.some(l => l.label === 'إيجارات الشركات الصديقة')).toBe(false);
    expect(lines.some(l => l.label === 'رسوم التشغيل')).toBe(false);
    expect(lines.some(l => l.label === 'توزيع الدفعات')).toBe(false);

    const standalonePaymentLines = amendmentChangeLines([
      { field: 'Payment 1', before: { type: 'عند التوقيع', amount: 29700 }, after: { type: 'عند التوقيع', amount: 76000 } },
    ]);
    expect(standalonePaymentLines[0].before).not.toBe('بيانات محفوظة');
    expect(standalonePaymentLines[0].after).toContain('عند التوقيع');

    const html = buildFormalAmendmentPages([row], '/bg.svg', 1191, 'د.ل', { billboardNames });
    expect(html).toContain('سبب الملحق:');
    expect(html).not.toContain('تصاميم اللوحات');
  });
});
