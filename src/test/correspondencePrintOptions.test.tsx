import React, { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { PrintMenu } from '@/components/correspondence/LetterParts';
import Correspondence from '@/pages/Correspondence';
import { correspondenceSigningPlacement, renderLetterHtml, type Letter, type LetterheadCompany } from '@/services/correspondence';
import { SystemDialogProvider } from '@/contexts/SystemDialogContext';
import { supabase } from '@/integrations/supabase/client';

const mocks = vi.hoisted(() => ({
  loadCompanies: vi.fn(),
  loadLetters: vi.fn(),
  saveLetter: vi.fn(),
  saveCompany: vi.fn(),
  preparePrintWindow: vi.fn(),
  writePrintWindow: vi.fn(),
}));

vi.mock('@/services/correspondence', async () => {
  const actual = await vi.importActual<typeof import('@/services/correspondence')>('@/services/correspondence');
  return {
    ...actual,
    loadCompanies: mocks.loadCompanies,
    letterheadCompaniesQuery: {
      queryKey: ['letterhead-companies'] as const,
      queryFn: mocks.loadCompanies,
    },
    loadLetters: mocks.loadLetters,
    saveLetter: mocks.saveLetter,
    saveCompany: mocks.saveCompany,
  };
});

vi.mock('@/utils/printWindowHelper', () => ({
  preparePrintWindow: mocks.preparePrintWindow,
  writePrintWindow: mocks.writePrintWindow,
}));

const COMPANY: LetterheadCompany = {
  id: 'comp-1',
  name: 'شركة الفارس الذهبي للدعاية والإعلان',
  addresses: ['طرابلس'],
  phones: ['0910000000'],
  brand_color: '#D4A72C',
  font_family: 'Tajawal',
  reference_prefix: 'F',
  show_watermark: false,
  is_default: true,
  signer_name: 'المدير العام',
  signer_title: 'إدارة الشركة',
  stamp_url: 'https://x.test/stamp.png',
  signature_url: 'https://x.test/sig.png',
};

const LETTER: Letter = {
  id: 'let-1',
  company_id: COMPANY.id,
  reference_number: 'F1',
  letter_date: '2026-12-07',
  recipient: 'السادة / الشركة المتحدة المحترمين',
  greeting: 'تحية طيبة وبعد،',
  subject: 'مراسلة تجريبية',
  body: 'نص المراسلة التجريبية.',
  closing: 'وتفضلوا بقبول فائق الاحترام.',
  signer_name: 'المدير العام',
  signer_title: 'إدارة الشركة',
  with_stamp: true,
  with_signature: true,
};

function openMenuTrigger(button: HTMLElement) {
  act(() => {
    button.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerType: 'mouse' }));
    button.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
    button.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0, pointerType: 'mouse' }));
    button.click();
  });
}

async function flushUi() {
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, 25));
  });
}

describe('PrintMenu and Correspondence print options', () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    localStorage.clear();
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    mocks.loadCompanies.mockResolvedValue([COMPANY]);
    mocks.loadLetters.mockResolvedValue([LETTER]);
    mocks.saveLetter.mockImplementation(async (l: Letter) => l);
    mocks.saveCompany.mockImplementation(async (c: LetterheadCompany) => c);
    mocks.preparePrintWindow.mockReturnValue({} as Window);
    mocks.writePrintWindow.mockReset();
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  it('shows stamp, signature, date-position, and date-order toggles in PrintMenu', async () => {
    const onPrint = vi.fn();
    function Harness() {
      const [yearOnlyDate, setYearOnlyDate] = useState(false);
      const [datePos, setDatePos] = useState<'header' | 'below' | 'footer'>('header');
      const [reverseDate, setReverseDate] = useState(false);
      const [noStamp, setNoStamp] = useState(false);
      const [noSignature, setNoSignature] = useState(false);
      return (
        <PrintMenu
          onPrint={onPrint}
          yearOnlyDate={yearOnlyDate}
          onYearOnlyDateChange={setYearOnlyDate}
          dateBelowMeta={datePos === 'below'}
          onDateBelowMetaChange={(v) => setDatePos(v ? 'below' : 'header')}
          dateAtFooter={datePos === 'footer'}
          onDateAtFooterChange={(v) => setDatePos(v ? 'footer' : 'header')}
          reverseDate={reverseDate}
          onReverseDateChange={setReverseDate}
          noStamp={noStamp}
          onNoStampChange={setNoStamp}
          noSignature={noSignature}
          onNoSignatureChange={setNoSignature}
        />
      );
    }

    act(() => root.render(<Harness />));
    const trigger = host.querySelector('button')!;
    openMenuTrigger(trigger);
    await flushUi();

    const menuText = document.body.textContent || '';
    expect(menuText).toContain('طباعة بدون ختم');
    expect(menuText).toContain('طباعة بدون توقيع');
    expect(menuText).toContain('التاريخ تحت السجل والإشاري');
    expect(menuText).toContain('التاريخ أسفل الرسالة');
    expect(menuText).toContain('تنسيق التاريخ (سنة/شهر/يوم)');
    expect(menuText).toContain('الورقة كاملة');

    const checkboxItems = Array.from(document.body.querySelectorAll('[role="menuitemcheckbox"]')) as HTMLElement[];
    const noStampItem = checkboxItems.find(el => el.textContent?.includes('طباعة بدون ختم'))!;
    const noSignatureItem = checkboxItems.find(el => el.textContent?.includes('طباعة بدون توقيع'))!;
    const belowDateItem = checkboxItems.find(el => el.textContent?.includes('التاريخ تحت السجل والإشاري'))!;
    const footerDateItem = checkboxItems.find(el => el.textContent?.includes('التاريخ أسفل الرسالة'))!;
    const reverseDateItem = checkboxItems.find(el => el.textContent?.includes('تنسيق التاريخ (سنة/شهر/يوم)'))!;

    act(() => {
      noSignatureItem.click();
      belowDateItem.click();
      reverseDateItem.click();
    });
    await flushUi();

    expect(noSignatureItem.getAttribute('aria-checked')).toBe('true');
    expect(belowDateItem.getAttribute('aria-checked')).toBe('true');
    expect(footerDateItem.getAttribute('aria-checked')).toBe('false');
    expect(reverseDateItem.getAttribute('aria-checked')).toBe('true');
    expect(noStampItem.getAttribute('aria-checked')).toBe('false');

    act(() => {
      footerDateItem.click();
    });
    await flushUi();

    expect(belowDateItem.getAttribute('aria-checked')).toBe('false');
    expect(footerDateItem.getAttribute('aria-checked')).toBe('true');
    expect(onPrint).not.toHaveBeenCalled();

    const fullModeItem = Array.from(document.body.querySelectorAll('[role="menuitem"]'))
      .find(el => el.textContent?.includes('الورقة كاملة')) as HTMLElement;
    act(() => {
      fullModeItem.click();
    });
    expect(onPrint).toHaveBeenCalledWith('full');
  });

  it('omits signature image when with_signature is false while preserving stamp, signer details, and dual-party blocks', () => {
    const fullWithBoth = renderLetterHtml(COMPANY, LETTER, '', { mode: 'full', paginate: true, markup: true });
    expect(fullWithBoth).toContain('https://x.test/stamp.png');
    expect(fullWithBoth).toContain('https://x.test/sig.png');
    expect(fullWithBoth).toContain('.sign .sig-line .stamp { position: absolute; left: 50%; top: 5pt; width: 30mm; height: 30mm;');
    expect(fullWithBoth).toContain('.sign.stamp-only-sign .sig-line .stamp { top: 4pt; }');
    expect(fullWithBoth).toContain('.sign .sig-line { position: relative; height: 34pt; }');
    expect(fullWithBoth).toContain('max-height: 28pt;');
    expect(fullWithBoth).toContain('--sign-top-max:624pt;');

    const fullWithoutSignature = renderLetterHtml(COMPANY, { ...LETTER, with_signature: false }, '', { mode: 'full', paginate: true, markup: true });
    expect(fullWithoutSignature).toContain('https://x.test/stamp.png');
    expect(fullWithoutSignature).not.toContain('https://x.test/sig.png');
    expect(fullWithoutSignature).toContain('class="sign stamp-only-sign"');
    expect(fullWithoutSignature).toContain('.sign.stamp-only-sign .sig-line { height: 24pt; }');
    expect(fullWithoutSignature).toContain('--sign-top-max:624pt;');
    expect(fullWithoutSignature).toContain('المدير العام');
    expect(fullWithoutSignature).toContain('إدارة الشركة');

    const fullWithoutBoth = renderLetterHtml(COMPANY, { ...LETTER, with_stamp: false, with_signature: false }, '', { mode: 'full', paginate: true, markup: true });
    expect(fullWithoutBoth).not.toContain('https://x.test/stamp.png');
    expect(fullWithoutBoth).not.toContain('https://x.test/sig.png');
    expect(fullWithoutBoth).toContain('المدير العام');
    expect(fullWithoutBoth).toContain('class="sign plain-sign"');
    expect(fullWithoutBoth).toContain('.sign.plain-sign .sig-line { height: 16pt; }');
    expect(fullWithoutBoth).toContain('--sign-top-max:650pt;');

    const fullSigOnly = renderLetterHtml(COMPANY, { ...LETTER, with_stamp: false, with_signature: true }, '', { mode: 'full', paginate: true, markup: true });
    expect(fullSigOnly).toContain('class="sign sig-only-sign"');
    expect(fullSigOnly).toContain('.sign.sig-only-sign .sig-line { height: 28pt; }');
    expect(fullSigOnly).toContain('.sign.sig-only-sign .sig-line .sig-img { max-height: 24pt; }');
    expect(fullSigOnly).toContain('--sign-top-max:650pt;');
    expect(fullSigOnly).not.toContain('SIGNH * 0.65');
    expect(fullSigOnly).toContain('flowBottomPt(lf) + 14');

    // Signature-aware horizontal placement avoids pushing solo stamp/signature aside for a hidden companion
    const withBothPos = correspondenceSigningPlacement('seed-a', { hasStamp: true, hasSig: true });
    expect(withBothPos.stampDx).toBeGreaterThanOrEqual(16);
    expect(withBothPos.stampDx).toBeLessThanOrEqual(30);
    expect(withBothPos.sigDx).toBeLessThanOrEqual(-8);
    expect(withBothPos.sigDx).toBeGreaterThanOrEqual(-16);

    const stampOnlyPos = correspondenceSigningPlacement('seed-a', { hasStamp: true, hasSig: false });
    expect(stampOnlyPos.stampDx).toBeGreaterThanOrEqual(-4);
    expect(stampOnlyPos.stampDx).toBeLessThanOrEqual(8);

    const sigOnlyPos = correspondenceSigningPlacement('seed-a', { hasStamp: false, hasSig: true });
    expect(sigOnlyPos.sigDx).toBeGreaterThanOrEqual(-4);
    expect(sigOnlyPos.sigDx).toBeLessThanOrEqual(4);

    const dualSigBody = [
      ':::توقيعات',
      `**عن ${COMPANY.name}**`,
      'الاسم: المدير العام',
      'التوقيع:',
      'الختم:',
      '+++',
      '**عن الطرف الثاني**',
      'الاسم:',
      'التوقيع:',
      'الختم:',
      ':::',
    ].join('\n');
    const dualWithoutSig = renderLetterHtml(COMPANY, { ...LETTER, body: dualSigBody, with_signature: false }, '', { mode: 'full', paginate: true, markup: true });
    expect(dualWithoutSig).toContain('https://x.test/stamp.png');
    expect(dualWithoutSig).not.toContain('https://x.test/sig.png');
  });

  it('shrinks body font in paginated mode when the last page holds only 1-3 lines or stamp', () => {
    const html = renderLetterHtml(
      COMPANY,
      {
        ...LETTER,
        body: 'فقرة أولى طويلة نسبياً لاختبار توزيع الصفحات.\n\nفقرة ثانية إضافية قريبة من نهاية الصفحة الأولى.',
      },
      '',
      { mode: 'full', paginate: true, markup: true },
    );
    expect(html).toContain('fit-pag-style');
    expect(html).toContain('lastPt <= 95');

    // Execute the embedded pagination script in a mocked geometry host
    const docMatch = html.match(/<body>([\s\S]*)<script>([\s\S]*)<\/script>\s*<\/body>/);
    expect(docMatch).toBeTruthy();
    const bodyMarkup = docMatch![1];
    const inlineScript = docMatch![2];

    const sandbox = document.createElement('div');
    sandbox.innerHTML = bodyMarkup;
    document.body.appendChild(sandbox);

    const origBodyClient = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight');
    const origScroll = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollHeight');
    const origOffset = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight');

    let closingWeight = 28; // 1 line (28px = 21pt)
    const sizeScale = () => {
      const css = document.getElementById('fit-pag-style')?.textContent || '';
      const m = css.match(/font-size:\s*([\d.]+)pt/);
      return m ? parseFloat(m[1]) / 12.5 : 1;
    };
    const heightOfNode = (el: Element): number => {
      const s = sizeScale();
      if (el.classList?.contains('closing')) return Math.round(closingWeight * s);
      if (el.tagName === 'P') return Math.round(305 * s);
      if (el.classList?.contains('flow')) {
        return Array.from(el.children).reduce((acc, c) => acc + heightOfNode(c), 0);
      }
      if (el.classList?.contains('body')) {
        const pt = parseFloat((el as HTMLElement).style.height || '0');
        return pt > 0 ? Math.round(pt * (4 / 3)) : 0;
      }
      return 0;
    };

    try {
      Object.defineProperty(HTMLElement.prototype, 'clientHeight', {
        configurable: true,
        get() { return this.classList?.contains('body') ? heightOfNode(this) : 0; },
      });
      Object.defineProperty(HTMLElement.prototype, 'scrollHeight', {
        configurable: true,
        get() { return this.classList?.contains('flow') ? heightOfNode(this) : 0; },
      });
      Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
        configurable: true,
        get() { return (this.classList?.contains('flow') || this.classList?.contains('closing') || this.tagName === 'P') ? heightOfNode(this) : 0; },
      });

      // Case 1: Only closing line spills onto page 2 -> shrinks to 12pt and merges into 1 page
      new Function(inlineScript)();
      expect(sandbox.querySelectorAll('.lp').length).toBe(1);
      expect(document.getElementById('fit-pag-style')?.textContent).toContain('12pt');
      expect(sandbox.querySelector('.lp .sign-wrap')).toBeTruthy();

      // Case 2: Substantial content spills onto page 2 (>95pt) -> stays 2 pages without shrinking font
      closingWeight = 180;
      new Function(inlineScript)();
      expect(sandbox.querySelectorAll('.lp').length).toBe(2);
      expect(document.getElementById('fit-pag-style')?.textContent).toBe('');
    } finally {
      if (origBodyClient) Object.defineProperty(HTMLElement.prototype, 'clientHeight', origBodyClient);
      else Reflect.deleteProperty(HTMLElement.prototype, 'clientHeight');
      if (origScroll) Object.defineProperty(HTMLElement.prototype, 'scrollHeight', origScroll);
      else Reflect.deleteProperty(HTMLElement.prototype, 'scrollHeight');
      if (origOffset) Object.defineProperty(HTMLElement.prototype, 'offsetHeight', origOffset);
      else Reflect.deleteProperty(HTMLElement.prototype, 'offsetHeight');
      document.getElementById('fit-pag-style')?.remove();
      sandbox.remove();
    }
  });

  it('supports date_order (dmy / ymd) and date_position (header / footer) across classic and designed templates', () => {
    // Classic template header date order
    const classicDmy = renderLetterHtml({ ...COMPANY, template: 'classic' }, LETTER, '', { mode: 'full', datePosition: 'header', dateOrder: 'dmy' });
    expect(classicDmy).toContain('left:384pt;width:43pt;top:49pt;height:18pt;line-height:18pt;">07</div>');
    expect(classicDmy).toContain('left:478pt;width:49pt;top:49pt;height:18pt;line-height:18pt;">2026</div>');

    const classicYmd = renderLetterHtml({ ...COMPANY, template: 'classic' }, LETTER, '', { mode: 'full', datePosition: 'header', dateOrder: 'ymd' });
    expect(classicYmd).toContain('left:384pt;width:43pt;top:49pt;height:18pt;line-height:18pt;">2026</div>');
    expect(classicYmd).toContain('left:478pt;width:49pt;top:49pt;height:18pt;line-height:18pt;">07</div>');

    // Designed template header date order
    const designedYmd = renderLetterHtml({ ...COMPANY, template: 'r01' }, LETTER, '', { mode: 'full', datePosition: 'header', dateOrder: 'ymd' });
    expect(designedYmd).toContain('template-value template-date ymd');
    expect(designedYmd).toContain('<span>2026</span><span></span><span>12</span><span></span><span>07</span>');

    // Classic template footer date hides header date artwork & cells and places date at bottom
    const classicFooter = renderLetterHtml({ ...COMPANY, template: 'classic' }, LETTER, '', { mode: 'full', paginate: true, datePosition: 'footer', dateOrder: 'ymd' });
    expect(classicFooter).not.toContain('430.929 52.769');
    expect(classicFooter).not.toContain('top:49pt;height:18pt;line-height:18pt;">07</div>');
    expect(classicFooter).toContain('class="footer-date"');
    expect(classicFooter).toContain('2026<span class="fd-sep">/</span>12<span class="fd-sep">/</span>07');

    // Designed template footer date hides header date label/separators and shifts reference up
    const designedFooter = renderLetterHtml({ ...COMPANY, template: 'r01' }, LETTER, '', { mode: 'full', paginate: true, datePosition: 'footer', dateOrder: 'dmy', yearOnlyDate: true });
    expect(designedFooter).not.toContain('>التاريخ</div>');
    expect(designedFooter).not.toContain('class="abs template-value template-date');
    expect(designedFooter).toContain('top:49pt;height:18pt;line-height:18pt;">F1</div>');
    expect(designedFooter).toContain('class="footer-date"');
    expect(designedFooter).toContain('<span class="fd-blank"></span><span class="fd-sep">/</span><span class="fd-blank"></span><span class="fd-sep">/</span>2026');

    // Contract/proposal with :::توقيعات places footer date in flow
    const contractBody = ':::توقيعات\n**الطرف الأول**\nالاسم:\nالتوقيع:\n:::\n';
    const contractFooter = renderLetterHtml({ ...COMPANY, template: 'r01' }, { ...LETTER, body: contractBody }, '', { mode: 'full', paginate: true, markup: true, datePosition: 'footer', dateOrder: 'ymd' });
    expect(contractFooter).toContain('class="footer-date-flow"');
    expect(contractFooter).toContain('2026<span class="fd-sep">/</span>12<span class="fd-sep">/</span>07');

    // Date below commercial register & reference number: designed template
    const designedBelow = renderLetterHtml(
      { ...COMPANY, template: 'r01', commercial_register: 'CR-99', license_number: '' },
      LETTER,
      '',
      { mode: 'full', datePosition: 'below', dateOrder: 'dmy' },
    );
    expect(designedBelow).toContain('top:49pt;height:18pt;line-height:18pt;">F1</div>');
    expect(designedBelow).toContain('top:72pt;height:18pt;line-height:18pt;">CR-99</div>');
    expect(designedBelow).toMatch(/template-date[^>]*top:95\.5pt;height:18pt;line-height:18pt;">\s*<span>07<\/span><span><\/span><span>12<\/span><span><\/span><span>2026<\/span>/);
    expect(designedBelow).not.toContain('class="footer-date"');

    // Date below commercial register & reference number: classic template strips baked-in SVG date & stacks rows
    const classicBelow = renderLetterHtml(
      { ...COMPANY, template: 'classic', commercial_register: 'CR-99', license_number: '' },
      LETTER,
      '',
      { mode: 'full', datePosition: 'below', dateOrder: 'ymd' },
    );
    expect(classicBelow).not.toContain('430.929 52.769');
    expect(classicBelow).toContain('top:49pt;height:18pt;line-height:18pt;">F1</div>');
    expect(classicBelow).toContain('top:72pt;height:18pt;line-height:18pt;">CR-99</div>');
    expect(classicBelow).toMatch(/template-date ymd[^>]*top:95\.5pt;height:18pt;line-height:18pt;">\s*<span>2026<\/span><span><\/span><span>12<\/span><span><\/span><span>07<\/span>/);
  });

  it('persists date_position and date_order in system_settings via saveCompany/loadCompanies', async () => {
    const actualMod = await vi.importActual<typeof import('@/services/correspondence')>('@/services/correspondence');
    let stored: { setting_key: string; setting_value: string } | undefined;
    const update = vi.fn().mockReturnValue({
      eq: () => ({ select: () => ({ single: async () => ({ data: COMPANY }) }) }),
      neq: async () => ({ error: null }),
    });
    const from = vi.spyOn(supabase, 'from').mockImplementation((table: string) => (
      table === 'system_settings'
        ? {
            upsert: async (row: typeof stored) => { stored = row; return { error: null }; },
            select: () => ({ like: async () => ({ data: stored ? [stored] : [] }) }),
          }
        : { update, select: () => ({ order: () => ({ order: async () => ({ data: [COMPANY] }) }) }) }
    ) as unknown as ReturnType<typeof supabase.from>);

    try {
      await actualMod.saveCompany({ ...COMPANY, date_position: 'footer', date_order: 'ymd' });
      expect(update.mock.calls[0][0]).not.toHaveProperty('date_position');
      expect(update.mock.calls[0][0]).not.toHaveProperty('date_order');
      const [loaded] = await actualMod.loadCompanies();
      expect(loaded.date_position).toBe('footer');
      expect(loaded.date_order).toBe('ymd');
    } finally {
      from.mockRestore();
    }
  });

  it('prints full page in Correspondence without signature and with reversed footer date when toggled', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    act(() => root.render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <SystemDialogProvider>
            <Correspondence />
          </SystemDialogProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    ));

    await flushUi();
    await flushUi();

    const companyCard = Array.from(host.querySelectorAll('button')).find(b => b.getAttribute('aria-label')?.includes(COMPANY.name))!;
    expect(companyCard).toBeTruthy();
    act(() => companyCard.click());
    await flushUi();

    const rowPrintBtn = Array.from(host.querySelectorAll('table button')).find(b => b.textContent?.includes('طباعة'))!;
    expect(rowPrintBtn).toBeTruthy();
    openMenuTrigger(rowPrintBtn);
    await flushUi();

    const checkboxItems = Array.from(document.body.querySelectorAll('[role="menuitemcheckbox"]')) as HTMLElement[];
    const noSignatureItem = checkboxItems.find(el => el.textContent?.includes('طباعة بدون توقيع'))!;
    const footerDateItem = checkboxItems.find(el => el.textContent?.includes('التاريخ أسفل الرسالة'))!;
    const reverseDateItem = checkboxItems.find(el => el.textContent?.includes('تنسيق التاريخ (سنة/شهر/يوم)'))!;
    expect(noSignatureItem).toBeTruthy();
    expect(footerDateItem).toBeTruthy();
    expect(reverseDateItem).toBeTruthy();

    act(() => {
      noSignatureItem.click();
      footerDateItem.click();
      reverseDateItem.click();
    });
    await flushUi();

    const fullModeItem = Array.from(document.body.querySelectorAll('[role="menuitem"]'))
      .find(el => el.textContent?.includes('الورقة كاملة')) as HTMLElement;
    expect(fullModeItem).toBeTruthy();
    act(() => fullModeItem.click());
    await flushUi();

    expect(mocks.writePrintWindow).toHaveBeenCalledTimes(1);
    const printedHtml = mocks.writePrintWindow.mock.calls[0][1] as string;
    expect(printedHtml).toContain('https://x.test/stamp.png');
    expect(printedHtml).not.toContain('https://x.test/sig.png');
    expect(printedHtml).toContain('class="footer-date"');
    expect(printedHtml).toContain('2026<span class="fd-sep">/</span>12<span class="fd-sep">/</span>07');
    expect(printedHtml).not.toContain('430.929 52.769');
  });

  it('allows configuring date position and order in CompanyEditor', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    act(() => root.render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <SystemDialogProvider>
            <Correspondence />
          </SystemDialogProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    ));

    await flushUi();
    await flushUi();

    const companyCard = Array.from(host.querySelectorAll('button')).find(b => b.getAttribute('aria-label')?.includes(COMPANY.name))!;
    act(() => companyCard.click());
    await flushUi();

    const templateBtn = Array.from(host.querySelectorAll('button')).find(b => b.textContent?.includes('قالب المراسلة'))!;
    act(() => templateBtn.click());
    await flushUi();

    const posGroup = host.querySelector('[aria-label="موضع التاريخ"]')!;
    const ordGroup = host.querySelector('[aria-label="تنسيق التاريخ"]')!;
    expect(posGroup).toBeTruthy();
    expect(ordGroup).toBeTruthy();

    const belowBtn = Array.from(posGroup.querySelectorAll('button')).find(b => b.textContent?.includes('تحت السجل والإشاري'))!;
    const ymdBtn = Array.from(ordGroup.querySelectorAll('button')).find(b => b.textContent?.includes('سنة / شهر / يوم'))!;
    act(() => {
      belowBtn.click();
      ymdBtn.click();
    });

    const saveBtn = Array.from(host.querySelectorAll('button')).find(b => b.textContent?.includes('حفظ التعديلات'))!;
    act(() => saveBtn.click());
    await flushUi();

    expect(mocks.saveCompany).toHaveBeenCalledWith(expect.objectContaining({
      date_position: 'below',
      date_order: 'ymd',
    }));
  });
});
