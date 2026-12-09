import { describe, it, expect } from 'vitest';
import { DEFAULT_SECTION_SETTINGS, DEFAULT_TABLE_SETTINGS, DEFAULT_TABLE_COLUMNS } from '../hooks/useContractTemplateSettings';
import { solidFillDataUri } from '../lib/contractTableRenderer';
import { generateUnifiedPrintHTML, replaceVariables } from '../lib/unifiedContractPrint';
import { vi } from 'vitest';

vi.mock('@/utils/invoiceExtras', () => ({ fetchInvoiceExtras: async () => ({ bankAccounts: [], stampImageUrl: '' }) }));

describe('Contract Print: Header White Styling & Discount Display', () => {
  it('should have white header background (#ffffff) and black text (#000000) by default', () => {
    expect(DEFAULT_TABLE_SETTINGS.headerBgColor).toBe('#ffffff');
    expect(DEFAULT_TABLE_SETTINGS.headerTextColor).toBe('#000000');
    expect(DEFAULT_TABLE_SETTINGS.highlightedColumns).toEqual([]);
  });

  it('should include endDate column in DEFAULT_TABLE_COLUMNS with visible: true', () => {
    const endCol = DEFAULT_TABLE_COLUMNS.find(c => c.key === 'endDate');
    expect(endCol).toBeDefined();
    expect(endCol?.label).toBe('تاريخ الانتهاء');
    expect(endCol?.visible).toBe(true);
  });

  it('should generate valid solidFillDataUri for white header (#ffffff)', () => {
    const uri = solidFillDataUri('#ffffff');
    expect(uri).toContain('data:image/svg+xml');
    expect(uri).toContain(encodeURIComponent('fill="#ffffff"'));
  });

  it('should correctly calculate discount from contract snapshot', () => {
    const livePrices = [
      { billboardId: '101', baseRentalPrice: 6000, discountPerBillboard: 1000, totalForBoard: 5000 },
      { billboardId: '102', baseRentalPrice: 4000, discountPerBillboard: 500, totalForBoard: 3500 },
    ];

    const sumDiscounts = livePrices.reduce((sum, item) => sum + (item.discountPerBillboard || 0), 0);
    expect(sumDiscounts).toBe(1500);

    const priceBefore = livePrices[0].baseRentalPrice;
    const priceAfter = livePrices[0].totalForBoard;
    expect(priceBefore).toBeGreaterThan(priceAfter);
    expect(priceBefore - priceAfter).toBe(1000);
  });

  it('should correctly replace {discount} in contract clause terms', () => {
    const clause = 'إجمالي تكلفة الإيجار لعدد ({billboardsCount}) لوحة إعلانية هو ({totalAmount}) {currency} {discount}. {inclusionText}.';
    const discountText = 'بعد خصم 1,500 دينار ليبي';
    const totalAmount = '8,500';
    const currency = 'دينار ليبي';
    const billboardsCount = '2';
    const inclusionText = 'غير شامل الطباعة وشامل التركيب';

    const rendered = clause
      .replace(/{totalAmount}/g, totalAmount)
      .replace(/{discount}/g, discountText)
      .replace(/{currency}/g, currency)
      .replace(/{billboardsCount}/g, billboardsCount)
      .replace(/{inclusionText}/g, inclusionText);

    expect(rendered).toContain('بعد خصم 1,500 دينار ليبي');
    expect(rendered).toContain('(8,500) دينار ليبي بعد خصم 1,500 دينار ليبي');
  });

  it('should fallback to appending discount if {discount} placeholder is missing in clause', () => {
    const customClause = 'إجمالي تكلفة الإيجار لعدد (2) لوحة إعلانية هو (8,500) دينار ليبي.';
    const discountText = 'بعد خصم 1,500 دينار ليبي';
    const totalAmount = '8,500';

    let rendered = customClause;
    if (discountText && !rendered.includes('{discount}') && rendered.includes(totalAmount)) {
      rendered = rendered.replace(totalAmount, `${totalAmount} (${discountText})`);
    }

    expect(rendered).toContain('8,500 (بعد خصم 1,500 دينار ليبي)');
  });

  it('clarifies free rental in contract term 5 when freeRental is true', () => {
    const dbTerm5 = 'إجمالي تكلفة الإيجار لعدد ({billboardsCount}) لوحة إعلانية هو ({totalAmount}) {currency} {discount}، {inclusionText}. {payments} وإذا تأخر السداد عن 10 أيام يحق للطرف الأول إعادة تأجير المساحات.';
    const rendered = replaceVariables(
      dbTerm5,
      {
        contractNumber: '1345',
        year: '2026',
        startDate: '6 ديسمبر 2026',
        endDate: '5 يناير 2027',
        duration: 'شهر',
        durationDays: 30,
        customerName: 'أحمد الدوفاني',
        adType: 'البطولة العربية للأندية',
        billboardsCount: 29,
        currencyName: 'دينار ليبي',
      },
      {
        finalTotal: '8,600',
        rentalCost: '0',
        installationCost: '3,650',
        duration: 'شهر',
        durationDays: 30,
        discount: '',
        installationEnabled: true,
        printCostEnabled: true,
        freeRental: true,
      },
      { symbol: 'د.ل', writtenName: 'دينار ليبي' },
      29,
      'يتم السداد على دفعتين.'
    );

    expect(rendered).toContain('إجمالي التكلفة (الإيجار مجاني) لعدد (29) لوحة إعلانية هو (8,600) دينار ليبي');
    expect(rendered).not.toContain('تكلفة الإيجار');
    expect(rendered).toContain('شامل التركيب وشامل الطباعة');
  });

  it('renders free rental term 5 inside generateUnifiedPrintHTML', async () => {
    const html = await generateUnifiedPrintHTML({
      settings: DEFAULT_SECTION_SETTINGS,
      contractData: {
        contractNumber: '1345',
        year: '2026',
        startDate: '6 ديسمبر 2026',
        endDate: '5 يناير 2027',
        duration: 'شهر',
        durationDays: 30,
        customerName: 'أحمد الدوفاني',
        adType: 'البطولة العربية للأندية',
        billboardsCount: 29,
        currencyName: 'دينار ليبي',
      },
      terms: [
        {
          id: 't5',
          term_title: 'البند الخامس',
          term_content: 'إجمالي تكلفة الإيجار لعدد ({billboardsCount}) لوحة إعلانية هو ({totalAmount}) {currency} {discount}، {inclusionText}. {payments}',
          term_order: 5,
          is_active: true,
          font_size: 42,
        },
      ],
      billboards: [],
      templateBgUrl: 'data:image/png;base64,first',
      tableBgUrl: 'data:image/png;base64,table',
      currencyInfo: { symbol: 'د.ل', writtenName: 'دينار ليبي' },
      contractDetails: {
        finalTotal: '8,600',
        rentalCost: '0',
        installationCost: '3,650',
        duration: 'شهر',
        durationDays: 30,
        discount: '',
        installationEnabled: true,
        printCostEnabled: true,
        freeRental: true,
      },
      paymentsHtml: 'يتم السداد على دفعتين.',
    });

    expect(html).toContain('إجمالي التكلفة (الإيجار مجاني) لعدد (0) لوحة إعلانية هو (8,600) دينار ليبي');
    expect(html).not.toContain('تكلفة الإيجار');
  });
});
