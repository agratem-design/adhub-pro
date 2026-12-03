import { describe, expect, it } from 'vitest';
import { renderMarkup, splitPastedLetter, isContractBody, SIGNATURES_OPEN } from '@/services/correspondence';

const CONTRACT = `# عقد إيجار مساحات إعلانية

إنه في يوم ............... الموافق ../../2026م، تم الاتفاق والتراضي بين كل من:

**الطرف الأول:** شركة الفارس الذهبي للدعاية والإعلان، ويشار إليها في هذا العقد بـ (المؤجر).

**الطرف الثاني:** ................................................، ويشار إليه في هذا العقد بـ (المستأجر).

### البند الأول: موضوع العقد
يقوم الطرف الأول بتأجير الطرف الثاني المساحات الإعلانية، وتشمل:

- اللوحة بالدور العلوي.
- اللوحة بالدور السفلي على طريق الجامعة.

### البند الثاني: مدة الإيجار والقيمة المالية

| مدة الإيجار | الدور العلوي | الدور السفلي |
|---|---:|---:|
| 10 أيام | 12,000 د.ل | 10,000 د.ل |

### البند الرابع: التزامات الطرف الثاني
1. الالتزام بسداد قيمة الإيجار المتفق عليها.
2. تسليم التصميم الإعلاني للطرف الأول.

وقد حرر هذا العقد من نسختين أصليتين، تسلم كل طرف نسخة للعمل بموجبها.

**الطرف الأول – المؤجر**  
شركة الفارس الذهبي للدعاية والإعلان

الاسم: ................................  
التوقيع والختم: ........................  

**الطرف الثاني – المستأجر**

الاسم: ................................  
التوقيع: ................................`;

describe('contract in correspondence', () => {
  it('splits a pasted contract into contract format', () => {
    const p = splitPastedLetter(CONTRACT)!;
    expect(p.subject).toBe('عقد إيجار مساحات إعلانية');
    expect(p.greeting).toBe('');
    expect(p.closing).toBe('');
    expect(isContractBody(p.body)).toBe(true);
    expect(p.body).toContain('## البند الأول: موضوع العقد');
    expect(p.body).toContain(SIGNATURES_OPEN);
    expect(p.body).toContain('**الطرف الثاني – المستأجر**');
    const html = renderMarkup(p.body, '', { stamp: 'https://x.test/s.png' });
    expect(html).toContain('<h2 class="doc-title"');
    expect(html).toContain('<ol');
    expect(html).toContain('class="sigs"');
    expect((html.match(/class="sig-col"/g) || []).length).toBe(2);
    expect(html).toContain('class="fill"');
    expect(html).toContain('s.png');
    console.log(p.body.split(SIGNATURES_OPEN)[1]);
  });
  it('leaves ordinary letters alone', () => {
    expect(splitPastedLetter('الموضوع: طلب\n\nتحية طيبة وبعد،\n\nنص.\n\nوتفضلوا بقبول فائق الاحترام.')?.subject).toBe('طلب');
  });
});

import { contractToLetter } from '@/services/contractLetters';

describe('contract record → letter', () => {
  const company: any = { id: 'c', name: 'شركة الفارس الذهبي للدعاية والإعلان', signer_name: 'المدير' };
  const c: any = {
    Contract_Number: 1234, 'Customer Name': 'معرض الكتاب', Company: null, Phone: '0910000000', 'Ad Type': 'معرض الكتاب',
    'Contract Date': '2026-12-01', 'End Date': '2026-12-21', Total: 38000, 'Total Rent': 38000, 'Total Paid': '20000', Discount: 0,
    billboards_data: JSON.stringify([{ name: 'كوبري الجامعة - علوي', location: 'طريق الجامعة', city: 'طرابلس', size: '4x12', contractPrice: 20000 }, { name: 'كوبري الجامعة - سفلي', size: '4x12', contractPrice: 18000 }]),
    installments_data: JSON.stringify([{ amount: 20000, description: 'الدفعة 1', paymentType: 'عند التوقيع', dueDate: '2026-12-01' }, { amount: 18000, paymentType: 'عند التركيب', dueDate: '2026-12-05' }]),
    installation_enabled: false, include_print_in_billboard_price: false, print_cost_enabled: 'false',
  };
  it('builds a full contract document', () => {
    const l = contractToLetter(c, company, 'contract');
    expect(l.subject).toBe('عقد إيجار مساحات إعلانية رقم (1234)');
    expect(isContractBody(l.body)).toBe(true);
    expect(l.body).toContain('**20 يوماً**');
    expect(l.body).toContain('38,000 د.ل');
    expect(l.body).toContain('## البند الثالث: طريقة السداد');
    expect(l.body).toContain('لا تشمل قيمة العقد تكاليف الطباعة');
    const html = renderMarkup(l.body!);
    expect((html.match(/class="sig-col"/g) || []).length).toBe(2);
    expect(html).toContain('class="total"');
  });
  it('builds expiry and payment letters', () => {
    expect(contractToLetter(c, company, 'expiry').subject).toContain('عقد رقم (1234)');
    const pay = contractToLetter(c, company, 'payment');
    expect(pay.body).toContain('18,000 د.ل');
    expect(pay.recipient).toContain('معرض الكتاب');
  });
});

describe('contract signature headings without a role', () => {
  it('detects «**الطرف الأول**» on its own line', () => {
    const p = splitPastedLetter(`# عقد إيجار مساحات إعلانية\n\n**الطرف الأول:** شركة الفارس الذهبي.\n\n### البند الأول: موضوع العقد\nنص.\n\nوقد حُرر هذا العقد من نسختين.\n\n**الطرف الأول**\n\nشركة الفارس الذهبي\n\nالاسم: ..........\n\nالتوقيع والختم: ..........\n\n**الطرف الثاني**\n\nالاسم: ..........\n\nالتوقيع والختم: ..........`)!;
    expect(p.body).toContain(SIGNATURES_OPEN);
    expect((renderMarkup(p.body).match(/class="sig-col"/g) || []).length).toBe(2);
    expect(p.body).toContain('**الطرف الأول:** شركة الفارس الذهبي.');
  });
});

import { hasNoReference, newNoReference, nextReference, renderLetterHtml } from '@/services/correspondence';
describe('letters without a reference number', () => {
  it('hides the reference and keeps numbering', () => {
    const ref = newNoReference();
    expect(hasNoReference(ref)).toBe(true);
    expect(nextReference('F', [{ reference_number: 'F7' } as any, { reference_number: ref } as any])).toBe('F8');
    const company: any = { id: 'c', name: 'ش', addresses: [], phones: [], brand_color: '#D4A72C', font_family: 'Tajawal', reference_prefix: 'F', template: 't1' };
    const html = renderLetterHtml(company, { company_id: 'c', reference_number: ref, letter_date: '2026-12-01', subject: 'س', body: 'نص' } as any, '');
    expect(html).not.toContain(ref);
    expect(html).not.toContain('الرقم الإشاري');
  });
});

describe('signature block survives editor edits', () => {
  it('uses a separator the editor will not turn into a table', async () => {
    const p = splitPastedLetter('# عقد إيجار\n\n### البند الأول: موضوع\nنص.\n\n**الطرف الأول**\n\nشركة\n\nالاسم: ....\n\nالتوقيع والختم: ....\n\n**الطرف الثاني**\n\nالاسم: ....\n\nالتوقيع: ....')!;
    expect(p.body).not.toMatch(/^\s*\|.*\|\s*$/m);
    expect(p.body).toContain('\n+++\n');
  });
  it('splits parties even when the separator was lost, and anchors the stamp to the signature line', () => {
    const broken = ':::توقيعات\n**الطرف الأول**\nشركة الفارس الذهبي\nيمثلها: جمال\nالتوقيع والختم:\n**الطرف الثاني**\nالاسم:\nالتوقيع والختم:\n:::';
    const html = renderMarkup(broken, '', { stamp: 'https://x.test/s.png', signature: 'https://x.test/g.png' });
    expect((html.match(/class="sig-col"/g) || []).length).toBe(2);
    const first = html.split('class="sig-col"')[1];
    expect(first).toMatch(/التوقيع والختم:<\/span><span class="sig-val"><span class="sig-imgs">/);
    expect(html.split('class="sig-col"')[2]).not.toContain('sig-imgs');
  });
});

describe('letters with «عن …» party signatures', () => {
  const OFFER = 'إلى السادة / بلدية تاجوراء المحترمين\nالموضوع: عرض بشأن صيانة اليونيبولات\nتحية طيبة وبعد،\nنص العرض.\nثانياً: بنود التعاون\n1. بند أول.\n2. بند ثانٍ:\n   * 60% للشركة.\n   * 40% للبلدية.\n3. بند ثالث.\nثالثاً: الاعتماد والتوقيع\nعن شركة الفارس الذهبي للدعاية والإعلان\nالاسم: ..........\nالصفة: ..........\nالتوقيع: ..........\nالختم: ..........\nعن بلدية تاجوراء\nالاسم: ..........\nالصفة: ..........\nالتوقيع: ..........\nالختم: ..........';
  it('turns the «عن …» section into two signature columns', () => {
    const p = splitPastedLetter(OFFER)!;
    expect(p.subject).toBe('عرض بشأن صيانة اليونيبولات');
    expect(p.body).toContain(SIGNATURES_OPEN);
    expect(p.signer_name).toBe('');
    const html = renderMarkup(p.body, '', { stamp: 's.png' });
    expect((html.match(/class="sig-col"/g) || []).length).toBe(2);
    // الختم على سطر «الختم:» للطرف الأول
    expect(html.split('class="sig-col"')[1]).toMatch(/الختم:<\/span><span class="sig-val"><span class="sig-imgs">/);
    // الترقيم يستمر 3 بعد النقاط الفرعية
    expect(html).toContain('<ol data-bid="b');
    expect(html).toMatch(/start="3"/);
  });
  it('does not treat ordinary closing text as signatures', () => {
    const p = splitPastedLetter('الموضوع: طلب\nتحية طيبة وبعد،\nعن طريق هذا الخطاب نطلب الموافقة على تركيب اللوحة في الموقع المحدد بالمخطط المرفق.\nوتفضلوا بقبول فائق الاحترام.\nالمدير العام')!;
    expect(p.body).not.toContain(SIGNATURES_OPEN);
    expect(p.signer_title).toBe('المدير العام');
  });
});
