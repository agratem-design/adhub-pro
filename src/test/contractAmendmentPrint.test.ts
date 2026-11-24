import { describe, expect, it, vi } from 'vitest';
import { writeFileSync, copyFileSync } from 'node:fs';
import { DEFAULT_SECTION_SETTINGS } from '@/hooks/useContractTemplateSettings';
import { generateUnifiedPrintHTML, type UnifiedPrintOptions } from '@/lib/unifiedContractPrint';
import type { LetterheadCompany } from '@/services/correspondence';
import { applyCustomerContractTerms } from '@/lib/customerContractTerms';

vi.mock('@/utils/invoiceExtras', () => ({ fetchInvoiceExtras: async () => ({ bankAccounts: [], stampImageUrl: '' }) }));

const options: UnifiedPrintOptions = {
  settings: DEFAULT_SECTION_SETTINGS,
  contractData: { contractNumber: '1294', amendmentNumber: 2, year: '2026', startDate: '2026-10-01', endDate: '2026-10-30', duration: 'شهر', customerName: 'زبون تجريبي' },
  terms: [{ id: 'term', term_title: 'البند الأول', term_content: 'نفس بنود العقد المحفوظة.', term_order: 1, is_active: true, font_size: 42 }],
  billboards: [], templateBgUrl: 'data:image/png;base64,first', tableBgUrl: 'data:image/png;base64,table',
  currencyInfo: { symbol: 'د.ل', writtenName: 'دينار ليبي' },
  contractDetails: { finalTotal: '6,500', rentalCost: '6,000', installationCost: '500', duration: 'شهر' },
  paymentsHtml: 'دفعة واحدة عند التوقيع',
  amendmentHistory: [{ id: '2', contract_number: 1294, amendment_number: 2, created_at: '2026-10-26T10:00:00Z', changes: [{ field: 'Total', before: 6000, after: 6500 }], total_before: 6000, total_after: 6500 }],
};

const letterhead: LetterheadCompany = {
  id: 'alternate-company', name: 'شركة بديلة', addresses: ['طرابلس'], phones: [],
  brand_color: '#25b48a', secondary_color: '#203340', font_family: 'Tajawal', reference_prefix: 'CO',
  show_watermark: true, is_default: false, template: 'r20', logo_url: 'data:image/png;base64,bG9nbw==',
  watermark_url: 'data:image/png;base64,d2F0ZXJtYXJr', stamp_url: 'data:image/png;base64,c3RhbXA=',
  signature_url: 'data:image/png;base64,c2lnbmF0dXJl',
};

describe('amendments use the existing contract print template', () => {
  it('prints the amendment heading, original clauses, and an appended history page', async () => {
    const html = await generateUnifiedPrintHTML(options);
    const dom = new DOMParser().parseFromString(html.replace(/<link\b[^>]*>/g, '').replace(/@import[^;]*;/g, ''), 'text/html');
    expect(dom.querySelector('svg.overlay-svg')?.textContent).toContain('ملحق العقد رقم: 2 للعقد رقم: 1294');
    expect(dom.querySelector('.contract-terms-area')?.textContent).toContain('نفس بنود العقد المحفوظة.');
    expect(dom.querySelectorAll('.contract-amendment-history')).toHaveLength(1);
    expect(dom.querySelectorAll('.print-page')).toHaveLength(2);
    expect(dom.title).toContain('ملحق العقد رقم: 2 للعقد رقم: 1294');
    const preview = html.replace(/<script>[\s\S]*?<\/script>/g, '').replace(/data:image\/png;base64,first/g, '/bgc1.svg').replace(/data:image\/png;base64,table/g, '/bgc2.svg').replace(/http:\/\/localhost:3000\//g, '/');
    writeFileSync('scratch/contract-amendment-generated-preview.html', preview);
    copyFileSync('public/bgc1.svg', 'scratch/bgc1.svg');
  });
  it('keeps the ordinary contract heading when printing the original', async () => {
    const html = await generateUnifiedPrintHTML({ ...options, contractData: { ...options.contractData, amendmentNumber: undefined } });
    const dom = new DOMParser().parseFromString(html.replace(/<link\b[^>]*>/g, '').replace(/@import[^;]*;/g, ''), 'text/html');
    expect(dom.querySelector('svg.overlay-svg')?.textContent).toContain('عقد إيجار مواقع إعلانية رقم: 1294');
    expect(dom.querySelector('svg.overlay-svg')?.textContent).not.toContain('ملحق العقد رقم:');
  });
});


describe('complete contract and amendment bundle', () => {
  it('keeps the original total and appends numbered financial amendments in order', async () => {
    const second = options.amendmentHistory![0];
    const html = await generateUnifiedPrintHTML({ ...options, printAllAmendments: true,
      contractData: { ...options.contractData, amendmentNumber: undefined },
      contractDetails: { ...options.contractDetails, finalTotal: '5,000' },
      amendmentHistory: [second, { ...second, id: '1', amendment_number: 1, total_before: 5000, total_after: 6000, changes: [{ field: 'Total', before: 5000, after: 6000 }] }] });
    const dom = new DOMParser().parseFromString(html.replace(/<link\b[^>]*>/g, '').replace(/@import[^;]*;/g, ''), 'text/html');
    const pages = [...dom.querySelectorAll('.contract-formal-amendment')];
    expect(pages.map(page => page.getAttribute('data-amendment'))).toEqual(['1', '2']);
    expect(dom.querySelectorAll('.contract-amendment-history')).toHaveLength(0);
    expect(pages[1].textContent).toContain('القيمة الجديدة للعقد');
    expect(pages[1].textContent).toContain((6500).toLocaleString('ar-LY'));
    expect(pages[1].querySelectorAll('[data-contract-party]')).toHaveLength(2);
    expect(pages[1].textContent).toContain('متطلبات تنفيذ الإعلان');
    expect(dom.querySelector('svg.overlay-svg')?.textContent).toContain('عقد إيجار مواقع إعلانية');
    writeFileSync('scratch/contract-bundle-preview.html', html.replace(/<script>[\s\S]*?<\/script>/g, '').replace(/data:image\/png;base64,first/g, '/bgc1.svg').replace(/data:image\/png;base64,table/g, '/bgc2.svg').replace(/http:\/\/localhost:3000\//g, '/'));
  });
});


describe('independent company stamp', () => {
  it('toggles the company stamp without changing the background', async () => {
    const shown = await generateUnifiedPrintHTML({ ...options, letterhead, showCompanyStamp: true, settings: { ...options.settings, companyStamp: { visible: true, x: 1400, y: 2900, width: 350 } } });
    expect(shown).toContain('data-company-stamp="true"');
    const shownPage = new DOMParser().parseFromString(shown.replace(/<link\b[^>]*>/g, '').replace(/@import[^;]*;/g, ''), 'text/html').querySelector('.print-page');
    const seal = shownPage?.querySelector<HTMLImageElement>('[data-company-stamp]');
    const widthMm = Number.parseFloat(seal?.style.width || '') * 210 / 2480;
    expect(widthMm).toBeCloseTo(25, 2);
    expect(seal?.style.transform).toMatch(/^rotate\(-?\d+\.\ddeg\)$/);
    const inkWidth = Number.parseFloat(seal?.style.width || '');
    const angle = Math.abs(Number(seal?.style.transform.match(/-?[\d.]+/)?.[0])) * Math.PI / 180;
    const rotatedHeight = inkWidth * (Math.cos(angle) + Math.sin(angle));
    const inkCenterY = Number.parseFloat(seal?.style.top || '') + inkWidth / 2;
    const frame = shownPage?.querySelector<HTMLElement>('.contract-signing');
    const frameTop = Number.parseFloat(frame?.style.top || '');
    expect(inkCenterY - rotatedHeight / 2).toBeGreaterThan(frameTop);
    expect(inkCenterY + rotatedHeight / 2).toBeLessThan(frameTop + Number.parseFloat(frame?.style.height || ''));
    const signature = shownPage?.querySelector<HTMLImageElement>('[data-company-signature]');
    const overlap = Number.parseFloat(signature?.style.left || '') + Number.parseFloat(signature?.style.width || '') - Number.parseFloat(seal?.style.left || '');
    expect(overlap).toBeGreaterThan(0);
    expect(overlap).toBeLessThan(inkWidth / 4);
    expect(Number.parseFloat(frame?.style.height || '')).toBe(330);
    expect(shownPage?.querySelector('.contract-signature-guide, [data-contract-stamp-guide]')).toBeNull();
    expect(shown).toContain(letterhead.stamp_url);
    expect(shown).toContain(letterhead.signature_url);
    const hidden = await generateUnifiedPrintHTML({ ...options, letterhead, showCompanyStamp: false });
    expect(hidden).not.toContain('data-company-stamp="true"');
    expect(hidden).toContain('data-contract-letterhead');
    expect(hidden).toContain('data-company-signature');
    const hiddenPage = new DOMParser().parseFromString(hidden.replace(/<link\b[^>]*>/g, '').replace(/@import[^;]*;/g, ''), 'text/html').querySelector('.print-page');
    expect(hiddenPage?.querySelector('.contract-signature-guide, [data-contract-stamp-guide]')).toBeNull();
    const globallyHidden = await generateUnifiedPrintHTML({ ...options, letterhead, showCompanyStamp: true, settings: { ...options.settings, companyStamp: { visible: false, x: 1400, y: 2900, width: 350 } } });
    expect(globallyHidden).not.toContain('data-company-stamp="true"');
  });
});


describe('stamps on all contract pages', () => {
  it('repeats the selected stamps on contract, billboard and amendment pages', async () => {
    const config = { ...options, letterhead, showCompanyStamp: true,
      settings: { ...options.settings, tableSettings: { ...options.settings.tableSettings, maxRows: 1 } },
      billboards: [{ id: '1', billboardName: 'لوحة 1' }, { id: '2', billboardName: 'لوحة 2' }],
      contractData: { ...options.contractData, customerStamp: { stamp_enabled: true, stamp_image: 'data:image/png;base64,YQ==' } } };
    for (const printAllAmendments of [false, true]) {
      const html = await generateUnifiedPrintHTML({ ...config, printAllAmendments });
      const dom = new DOMParser().parseFromString(html.replace(/<link\b[^>]*>/g, '').replace(/@import[^;]*;/g, ''), 'text/html');
      const pages = [...dom.querySelectorAll('.print-page')];
      expect(pages.length).toBeGreaterThanOrEqual(4);
      for (const page of pages) {
        expect(page.querySelectorAll('[data-company-stamp]')).toHaveLength(1);
        const customerStamp = page.querySelector('[data-customer-stamp]');
        const widthMm = Number(customerStamp?.getAttribute('width')) * 210 / 2480;
        expect(widthMm).toBeCloseTo(25, 2);
        expect(customerStamp?.parentElement?.getAttribute('transform')).toMatch(/^rotate\(/);
        expect(page.querySelector('.contract-signature-guide, [data-contract-stamp-guide]')).toBeNull();
      }
    }
    const hidden = await generateUnifiedPrintHTML({ ...config, showCompanyStamp: false, contractData: options.contractData });
    expect(hidden).not.toContain('data-company-stamp');
    expect(hidden).not.toContain('data-customer-stamp');
  });
});

describe('shared contract stationery', () => {
  it('keeps long customer terms and their full text together on the first page', async () => {
    const base = options.terms;
    const terms = applyCustomerContractTerms(base, [
      { id: base[0].id, baseTermId: base[0].id, title: 'بند العميل المعدّل', content: 'صياغة العميل لهذا العقد' },
      { id: 'extra', baseTermId: null, title: 'بند إضافي', content: `${'نص إضافي لتفاصيل العميل. '.repeat(240)}آخر البند الإضافي` },
    ]);
    const html = await generateUnifiedPrintHTML({ ...options, terms });
    const doc = new DOMParser().parseFromString(html.replace(/<link\b[^>]*>/g, '').replace(/@import[^;]*;/g, ''), 'text/html');
    const pages = [...doc.querySelectorAll('.contract-first-page, .contract-terms-continuation')];
    expect(pages).toHaveLength(1);
    expect(pages[0].textContent).toContain('صياغة العميل لهذا العقد');
    expect(pages[0].textContent).not.toContain(base[0].term_content);
    const area = pages[0].querySelector<HTMLElement>('.contract-terms-area')!;
    expect(area.textContent).toContain('آخر البند الإضافي');
    expect([...area.querySelectorAll('.contract-term-paragraph')].at(-1)?.textContent).toContain('بند إضافي');
    expect(parseFloat(area.style.top) + parseFloat(area.style.height)).toBe(2860);
    expect(applyCustomerContractTerms(base, [])).toBe(base);
  });

  it('uses equal side margins for all contract paragraphs in saved templates', async () => {
    const html = await generateUnifiedPrintHTML({
      ...options,
      settings: { ...options.settings, termsStartX: 2280, termsWidth: 2000 },
    });
    const doc = new DOMParser().parseFromString(html.replace(/<link\b[^>]*>/g, '').replace(/@import[^;]*;/g, ''), 'text/html');
    const paragraphs = [...doc.querySelectorAll<HTMLElement>('.contract-terms-area')];
    expect(paragraphs.length).toBeGreaterThan(0);
    for (const paragraph of paragraphs) {
      expect(paragraph.style.left).toBe('200px');
      expect(paragraph.style.width).toBe('2080px');
    }
  });

  it('keeps the same structure and headings for companies and preserves the Golden Knight corner', async () => {
    const company = { ...letterhead, name_en: 'Alternate Company', show_company_name: true };
    const config = { ...options, billboards: [{ id: '1', billboardName: 'لوحة 1' }], letterhead: company };
    const golden = { ...company, name: 'الفارس الذهبي للدعاية والإعلان', name_en: 'Golden Knight', template: 'classic', brand_color: '#d4a72c' };
    const parse = (html: string) => new DOMParser().parseFromString(html.replace(/<link\b[^>]*>/g, '').replace(/@import[^;]*;/g, ''), 'text/html');
    const standard = parse(await generateUnifiedPrintHTML(config));
    const goldenDoc = parse(await generateUnifiedPrintHTML({ ...config, letterhead: golden }));
    expect(standard.querySelector('.overlay-svg')?.textContent).toContain('الطرف الأول: شركة بديلة، طرابلس');
    expect(standard.querySelector('.wm-img')?.getAttribute('src')).toBe(letterhead.watermark_url);
    expect(goldenDoc.querySelectorAll('[data-golden-knight-corner]')).toHaveLength(3);
    expect(goldenDoc.querySelector('.wm-img')).toBeNull();
    expect(goldenDoc.querySelector('.template-identity img')?.getAttribute('src')).toBe(golden.logo_url);
    expect(goldenDoc.querySelector('.identity-name, .identity-english')).toBeNull();
    expect(goldenDoc.querySelector('[id="contract-header-divider"] stop[offset=".5"]')?.getAttribute('stop-color')).toBe('#dab64a');
    const dividers = Array.from(goldenDoc.querySelectorAll('.contract-header-divider'));
    expect(dividers).toHaveLength(3);
    expect(dividers.map(divider => divider.getAttribute('d'))).toEqual(Array(3).fill('M39.84 0 Q299.66 -2 559.47 0 L559.47 .5 H39.84 Z'));
    expect(dividers.slice(1).map(divider => divider.getAttribute('transform'))).toEqual(['translate(0 171.5)', 'translate(0 171.5)']);
    expect(standard.querySelector('.identity-name')?.textContent).toBe(company.name);
    expect(standard.querySelector('.identity-english')?.textContent).toBe(company.name_en);
    const hiddenNames = parse(await generateUnifiedPrintHTML({ ...config, letterhead: { ...company, show_company_name: false } }));
    expect(hiddenNames.querySelector('.identity-name, .identity-english')).toBeNull();
    expect(hiddenNames.querySelector('.template-identity img')?.getAttribute('src')).toBe(company.logo_url);
    expect(standard.querySelector('[data-golden-knight-corner]')).toBeNull();
    expect(goldenDoc.querySelectorAll('.contract-letterhead')).toHaveLength(3);
    expect(standard.querySelectorAll('.contract-letterhead')).toHaveLength(3);
    expect(standard.querySelector('.contract-stationery-heading')?.textContent?.trim()).toBe(goldenDoc.querySelector('.contract-stationery-heading')?.textContent?.trim());
    expect(standard.querySelector('.contract-frame stop')?.getAttribute('stop-color')).toBe(letterhead.brand_color);
  });

  it('keeps the divider between the contract metadata and the ad type at saved positions', async () => {
    const settings = {
      ...options.settings,
      header: { ...options.settings.header, y: 715, visible: true },
      date: { ...options.settings.date, y: 740, fontSize: 46, visible: true },
      adType: { ...options.settings.adType, y: 770, fontSize: 40, visible: true },
    };
    const html = await generateUnifiedPrintHTML({ ...options, letterhead, settings });
    const doc = new DOMParser().parseFromString(html.replace(/<link\b[^>]*>/g, '').replace(/@import[^;]*;/g, ''), 'text/html');
    const page = doc.querySelector('.contract-first-page')!;
    const frame = page.querySelector('.contract-frame')!;
    const overlay = page.querySelector('.overlay-svg')!;
    const viewHeight = (svg: Element) => Number(svg.getAttribute('viewBox')?.split(' ')[3]);
    const dividerOffset = Number(frame.querySelector('.contract-header-divider')?.getAttribute('transform')?.match(/translate\(0 ([\d.]+)\)/)?.[1]);
    // The highest point of the shallow quadratic is one frame unit above its baseline.
    const dividerTop = (dividerOffset - 1) * viewHeight(overlay) / viewHeight(frame);
    const metadata = Array.from(overlay.querySelectorAll('.contract-header-doran'));
    expect(metadata).toHaveLength(3);
    for (const label of metadata) {
      const labelBottom = Number(label.getAttribute('y')) + Number(label.getAttribute('font-size')) / 2;
      expect(dividerTop - labelBottom).toBeGreaterThan(12);
    }
    const dividerBottom = (dividerOffset + .5) * viewHeight(overlay) / viewHeight(frame);
    const adType = Array.from(overlay.querySelectorAll('text')).find(label => label.textContent?.includes('نوع الإعلان:'))!;
    const adTypeTop = Number(adType.getAttribute('y')) - Number(adType.getAttribute('font-size')) / 2;
    expect(adTypeTop - dividerBottom).toBeGreaterThan(12);
  });

  it('uses the contract stationery for offers with a wider heading and a single offer number and validity line', async () => {
    const config: UnifiedPrintOptions = {
      ...options,
      letterhead,
      billboards: [{ id: '1', billboardName: 'لوحة 1' }],
      amendmentHistory: [],
      contractData: { ...options.contractData, amendmentNumber: undefined, isOffer: true, yearlyCode: '2026-12' },
    };
    const html = await generateUnifiedPrintHTML(config);
    const doc = new DOMParser().parseFromString(html.replace(/<link\b[^>]*>/g, '').replace(/@import[^;]*;/g, ''), 'text/html');
    expect(doc.querySelectorAll('.contract-letterhead')).toHaveLength(2);
    const headings = [...doc.querySelectorAll('.contract-stationery-heading--offer')];
    expect(headings).toHaveLength(2);
    for (const signing of doc.querySelectorAll('.contract-signing')) {
      expect([...signing.querySelectorAll('strong')].map(label => label.textContent)).toEqual(['الطرف الأول', 'الطرف الثاني']);
    }
    for (const heading of headings) {
      expect([...heading.querySelectorAll('span')].map(line => line.textContent)).toEqual(['عــــرض', 'ســــعــر']);
    }

    const page = doc.querySelector('.contract-first-page')!;
    const metadata = [...page.querySelectorAll('.contract-header-doran')];
    expect(metadata).toHaveLength(3);
    expect(metadata[0].textContent?.trim()).toBe('عرض السعر رقم: 1294 (\u20662026-12\u2069) — صالح لمدة 24 ساعة');
    const divider = page.querySelector('.contract-header-divider')!;
    const designHeight = Number(page.querySelector('.overlay-svg')?.getAttribute('viewBox')?.split(' ')[3]);
    const frameHeight = Number(page.querySelector('.contract-frame')?.getAttribute('viewBox')?.split(' ')[3]);
    const dividerOffset = Number(divider.getAttribute('transform')?.match(/translate\(0 ([\d.]+)\)/)?.[1]);
    const dividerY = dividerOffset * designHeight / frameHeight;
    const validityBottom = Number(metadata[0].getAttribute('y')) + Number(metadata[0].getAttribute('font-size')) / 2;
    const adType = [...page.querySelectorAll('.overlay-svg text')].find(line => line.textContent?.includes('نوع الإعلان:'))!;
    expect(dividerY).toBeGreaterThan(validityBottom);
    expect(dividerY).toBeLessThan(Number(adType.getAttribute('y')) - Number(adType.getAttribute('font-size')) / 2);

    const custom = await generateUnifiedPrintHTML({ ...config, documentLabels: { heading: 'عرض خاص\nللعميل' } });
    expect(custom).toContain('<span>عرض خاص</span><span>للعميل</span>');
  });

  it('allows editing headings and hiding the signature without substituting a stamp', async () => {
    const html = await generateUnifiedPrintHTML({
      ...options, letterhead: { ...letterhead, stamp_url: null }, showCompanySignature: false,
      documentLabels: { heading: 'عنوان مخصص', firstParty: 'المؤجر', secondParty: 'المستأجر' },
    });
    expect(html).toContain('عنوان مخصص');
    expect(html).toContain('المؤجر');
    expect(html).toContain('المستأجر');
    expect(html).not.toContain('data-company-stamp');
    expect(html).not.toContain('data-company-signature');
  });
});
