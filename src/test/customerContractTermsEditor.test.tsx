import React, { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { CustomerContractTermsEditor } from '@/components/customers/CustomerContractTermsEditor';
import { formatContractTermsText, parseContractTermsText, type CustomerContractTerm } from '@/lib/customerContractTerms';

vi.mock('@/hooks/useCustomerContractTerms', () => ({
  useStandardContractTerms: () => ({
    isSuccess: true,
    data: [
      { id: 'first', term_title: 'البند الأول', term_content: 'النص العام الأول' },
      { id: 'second', term_title: 'البند الثاني', term_content: 'النص العام الثاني' },
    ],
  }),
}));

it('lists the standard terms and opens, restores, and adds clauses inline', () => {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const previous = globalThis.IS_REACT_ACT_ENVIRONMENT;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const saveTerms = vi.fn();
  function Editor() {
    const [terms, setTerms] = useState<CustomerContractTerm[]>([
      { id: 'first', baseTermId: 'first', title: 'البند الأول', content: 'النص الخاص' },
    ]);
    return <>
      <CustomerContractTermsEditor value={terms} onChange={setTerms} onSave={saveTerms} saveFormId="customer-terms" />
      <button type="submit" form="customer-terms">حفظ البنود</button>
    </>;
  }
  const click = (label: string) => {
    const button = [...host.querySelectorAll('button')].find(item => item.textContent?.includes(label));
    expect(button).toBeDefined();
    act(() => button!.click());
  };
  try {
    act(() => root.render(<Editor />));
    expect([...host.querySelectorAll('article')].map(row => row.textContent)).toEqual([
      expect.stringContaining('البند الأول'), expect.stringContaining('البند الثاني'),
    ]);
    expect(host.querySelector('select')).toBeNull();
    click('البند الأول');
    expect(host.querySelector('textarea')?.value).toBe('النص الخاص');
    click('استعادة البند العام');
    expect(host.querySelector('textarea')?.value).toBe('النص العام الأول');
    click('لصق البنود');
    const paste = host.querySelector<HTMLTextAreaElement>('textarea[placeholder]')!;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(paste,
        '## **البند الأول**\n\n**صياغة جديدة**\n\n## المادة الثالثة\n\nنص إضافي');
      paste.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(host.querySelectorAll('ol li')).toHaveLength(2);
    expect([...host.querySelectorAll('button')].find(item => item.textContent?.trim() === 'تطبيق وحفظ البنود')?.disabled).toBe(false);
    click('حفظ البنود');
    expect(saveTerms).toHaveBeenCalledWith([
      expect.objectContaining({ baseTermId: 'first', content: 'صياغة جديدة' }),
      expect.objectContaining({ baseTermId: null, title: 'المادة الثالثة', content: 'نص إضافي' }),
    ]);
    click('تطبيق البنود');
    expect(host.querySelectorAll('article')).toHaveLength(3);
    expect(host.querySelector('textarea')?.value).toBe('صياغة جديدة');
    click('إضافة بند خاص');
    expect(host.querySelectorAll('article')).toHaveLength(4);
    expect(host.querySelector('textarea')?.value).toBe('');
    expect(document.activeElement).toBe(host.querySelector('input'));
  } finally {
    act(() => root.unmount());
    host.remove();
    globalThis.IS_REACT_ACT_ENVIRONMENT = previous;
  }
});

it('preserves multiline text on copy and recognizes Arabic and numbered headings', () => {
  const clauses = [
    { title: 'المقدمة', content: 'نص المقدمة\n## عنوان داخلي\nوتفاصيل أخرى' },
    { title: 'البند الأول', content: 'نص أول\n١. نقطة فرعية' },
  ];
  expect(parseContractTermsText(formatContractTermsText(clauses))).toEqual(clauses);
  expect(parseContractTermsText('١. مدة العقد: شهران\n٢. الدفعات\nدفعة واحدة')).toEqual([
    { title: 'مدة العقد', content: 'شهران' },
    { title: 'الدفعات', content: 'دفعة واحدة' },
  ]);
});

it('cleans ChatGPT formatting while preserving paragraphs and contract variables', () => {
  const text = `
## المقدمة

اتفق الطرفان على البنود التالية:

---

## البند الأول

يلتزم الطرف الثاني بتجهيز التصاميم.

## البند الثاني

يلتزم الطرف الأول بالتركيب.

وتُحدد الأجرة بمبلغ **(20) {currency} للمتر المربع، و(30) {currency} للوحات التيبول**، دون الطباعة.

* أعمال التركيب

## البند الثالث

نقل الإعلان عند الظروف القاهرة.

## البند الرابع

شروط التنازل.

## البند الخامس

({billboardsCount}) لوحة بقيمة ({totalAmount}) {currency} {discount}، {inclusionText}. {payments}

## البند السادس

({duration}) يومًا من {startDate} إلى {endDate}.

## البند السابع

تسوية النزاع.
`;
  const terms = parseContractTermsText(text);
  expect(terms).toHaveLength(8);
  expect(terms[0]).toEqual({ title: 'المقدمة', content: 'اتفق الطرفان على البنود التالية:' });
  expect(terms[2].content).toBe('يلتزم الطرف الأول بالتركيب.\n\nوتُحدد الأجرة بمبلغ (20) {currency} للمتر المربع، و(30) {currency} للوحات التيبول، دون الطباعة.\n\n• أعمال التركيب');
  expect(terms[5].content).toBe('({billboardsCount}) لوحة بقيمة ({totalAmount}) {currency} {discount}، {inclusionText}. {payments}');
  expect(terms[6].content).toBe('({duration}) يومًا من {startDate} إلى {endDate}.');
  expect(parseContractTermsText('**البند الأول:** صياغة جديدة')).toEqual([{ title: 'البند الأول', content: 'صياغة جديدة' }]);
});
