import { describe, expect, it, vi } from 'vitest';
import {
  SIGNATURES_OPEN,
  detectLetterCategory,
  htmlToMarkup,
  isContractBody,
  isProposalBody,
  loadLetters,
  renderLetterHtml,
  renderMarkup,
  saveLetter,
  splitPastedLetter,
  type LetterheadCompany,
} from '@/services/correspondence';
import { parseBody, serialize } from '@/components/correspondence/LetterBodyEditor';
import { PROPOSAL_STARTERS, buildEditorSnippets } from '@/services/proposalTemplates';
import { supabase } from '@/integrations/supabase/client';

const USER_PROPOSAL = `# عرض مقدّم من شركة الفارس الذهبي للدعاية والإعلان

**إلى السادة / بلدية تاجوراء المحترمين**

**الموضوع: عرض بشأن صيانة واستبدال اليونيبولات المتهالكة**

تحية طيبة وبعد،

تتقدم شركة الفارس الذهبي للدعاية والإعلان بهذا العرض بشأن معالجة أوضاع عدد (4) يونيبولات متهالكة، وذلك من خلال فك الهياكل الحالية وتصنيع وتركيب لوحات جديدة، وفق البيانات والتكاليف التالية:

## أولاً: البيانات والتكاليف

**عدد اليونيبولات: (4) يونيبولات**

**1. تكاليف الفك والتركيب**
- سعر الوحدة: 20,000 دينار ليبي.
- العدد: 4.
- الإجمالي: **80,000 دينار ليبي.**

**2. أعمدة بقطر 80 سم (صالحة للتصنيع)**
- سعر الوحدة: 15,000 دينار ليبي.
- العدد: 4.
- الإجمالي: **60,000 دينار ليبي.**

**3. أعمدة بقطر 40 سم (صالحة للتصنيع)**
- سعر الوحدة: 5,000 دينار ليبي.
- العدد: 4.
- الإجمالي: **20,000 دينار ليبي.**

**إجمالي التكاليف: 160,000 دينار ليبي.**

### ملاحظات فنية:
- الهياكل الحالية لعدد (4) يونيبولات غير صالحة لإعادة التصنيع.
- تشمل تكاليف الفك تعديل شكل اللوحات، مع إمكانية الاستفادة من القواعد الأساسية القائمة.

## ثانياً: بنود وآلية التعاون

1. تتولى الشركة تصنيع اللوحات الجديدة وتركيبها، وذلك بالمشاركة مع بلدية تاجوراء.
2. تكون ملكية اللوحات الجديدة للشركة.
3. يتم توزيع إيرادات إيجار اللوحات بين الطرفين وفق النسب التالية:
   - **60% لصالح شركة الفارس الذهبي للدعاية والإعلان.**
   - **40% لصالح بلدية تاجوراء.**
4. تتولى بلدية تاجوراء مسؤولية إبرام عقود تأجير اللوحات طوال مدة الاتفاق.
5. تكون مدة الاتفاق خمس (5) سنوات، قابلة للتجديد باتفاق الطرفين.
6. تتم تسوية الحسابات المالية مع البلدية في نهاية مدة كل عقد إيجار مبرم مع الشركات المستأجرة، وذلك وفق البيانات المسجلة بالمنظومة المعتمدة.

## ثالثاً: الاعتماد والتوقيع

**عن شركة الفارس الذهبي للدعاية والإعلان**

الاسم: ..............................................

الصفة: ..............................................

التوقيع: ............................................

الختم: ...............................................

**عن بلدية تاجوراء**

الاسم: ..............................................

الصفة: ..............................................

التوقيع: ............................................

الختم: ...............................................`;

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
  stamp_url: 'https://x.test/stamp.png',
  signature_url: 'https://x.test/sig.png',
};

describe('Proposal formatting, parsing, and rendering', () => {
  it('parses the full Tajoura proposal preserving heading levels, nested lists, costs, and dual signatures', () => {
    const parts = splitPastedLetter(USER_PROPOSAL, [COMPANY.name])!;
    expect(parts).not.toBeNull();
    expect(parts.category).toBe('proposal');
    expect(parts.recipient).toBe('إلى السادة / بلدية تاجوراء المحترمين');
    expect(parts.subject).toBe('عرض بشأن صيانة واستبدال اليونيبولات المتهالكة');
    expect(parts.greeting).toBe('تحية طيبة وبعد،');
    expect(parts.closing).toBe('');
    expect(parts.body).toContain('# عرض مقدّم من شركة الفارس الذهبي للدعاية والإعلان');
    expect(parts.body).toContain('## أولاً: البيانات والتكاليف');
    expect(parts.body).toContain('### ملاحظات فنية:');
    expect(parts.body).toContain('**عدد اليونيبولات: (4) يونيبولات**');
    expect(parts.body).toContain('**1. تكاليف الفك والتركيب**');
    expect(parts.body).toContain('**إجمالي التكاليف: 160,000 دينار ليبي.**');
    expect(parts.body).toContain('   - **60% لصالح شركة الفارس الذهبي للدعاية والإعلان.**');
    expect(parts.body).toContain('## ثالثاً: الاعتماد والتوقيع');
    expect(parts.body).toContain(SIGNATURES_OPEN);
    expect(isProposalBody(parts.body, parts.subject)).toBe(true);
    expect(isContractBody(parts.body)).toBe(false);
    expect(detectLetterCategory({ subject: parts.subject, body: parts.body })).toBe('proposal');
  });

  it('renders nested sub-lists, numbered continuation start="4", headings, callout totals, and dual signatures cleanly', () => {
    const parts = splitPastedLetter(USER_PROPOSAL, [COMPANY.name])!;
    const html = renderLetterHtml(COMPANY, {
      company_id: COMPANY.id,
      reference_number: 'F10',
      letter_date: '2026-12-03',
      recipient: parts.recipient,
      greeting: parts.greeting,
      subject: parts.subject,
      body: parts.body,
      closing: parts.closing,
      with_stamp: true,
      with_signature: true,
    }, '', { paginate: true, markup: true });

    // H1 banner lifted above recipient & subject
    const titleIdx = html.indexOf('<h2 class="doc-title"');
    const toIdx = html.indexOf('class="to"');
    const subjectIdx = html.indexOf('class="subject"');
    expect(titleIdx).toBeGreaterThan(-1);
    expect(titleIdx).toBeLessThan(toIdx);
    expect(toIdx).toBeLessThan(subjectIdx);

    // Distinct headings & proposal callouts
    expect(html).toContain('<h3 data-bid=');
    expect(html).toContain('<h4 data-bid=');
    expect(html).toContain('class="meta-badge"');
    expect(html).toContain('class="item-head"');
    expect(html).toContain('class="callout-total"');

    // Indented sub-list & continuous numbering 4..6
    expect(html).toContain('class="sub-list"');
    expect(html).toContain('<ol data-bid="b');
    expect(html).toContain('start="4"');

    // Dual-party signatures: no double-dots fill inside sig-val, separate signature + stamp placement
    const cols = html.split('class="sig-col"');
    expect(cols.length).toBe(3);
    expect(cols[1]).not.toContain('class="fill"');
    expect(cols[1]).toMatch(/التوقيع:<\/span><span class="sig-val"><span class="sig-imgs sig-only"><img class="sig-img"/);
    expect(cols[1]).toMatch(/الختم:<\/span><span class="sig-val"><span class="sig-imgs"><img class="stamp"/);
    expect(cols[2]).not.toContain('sig-imgs');
    expect(html).not.toContain('class="sign-wrap"');
  });

  it('places stamp and signature on the matching company column even if listed second', () => {
    const body = [
      ':::توقيعات',
      '**عن بلدية تاجوراء**',
      'الاسم:',
      'التوقيع:',
      'الختم:',
      '+++',
      `**عن ${COMPANY.name}**`,
      'الاسم:',
      'التوقيع:',
      'الختم:',
      ':::',
    ].join('\n');
    const html = renderMarkup(body, '', { stamp: COMPANY.stamp_url!, signature: COMPANY.signature_url!, companyName: COMPANY.name });
    const cols = html.split('class="sig-col"');
    expect(cols[1]).not.toContain('sig-imgs');
    expect(cols[2]).toContain('sig-imgs');
  });

  it('renders blockquotes and italic formatting cleanly', () => {
    const html = renderMarkup('> ملاحظة *هامة* جداً', '');
    expect(html).toContain('<blockquote class="note-box"');
    expect(html).toContain('<em>هامة</em>');
  });

  it('converts copied HTML with h1/h3/nested lists into valid proposal markup', () => {
    const html = '<h1>عرض فني</h1><h3>ملاحظات</h3><ol><li>بند أول<ul><li>نسبة 60%</li></ul></li><li>بند ثانٍ</li></ol>';
    const md = htmlToMarkup(html);
    expect(md).toContain('# عرض فني');
    expect(md).toContain('### ملاحظات');
    expect(md).toContain('1. بند أول');
    expect(md).toContain('   - نسبة 60%');
    expect(md).toContain('2. بند ثانٍ');
  });
});

describe('LetterBodyEditor parseBody / serialize round-trip', () => {
  it('parses :::توقيعات into structured signatures segments and round-trips cleanly', () => {
    const parts = splitPastedLetter(USER_PROPOSAL, [COMPANY.name])!;
    const segs = parseBody(parts.body);
    const sigSeg = segs.find(s => s.kind === 'signatures');
    expect(sigSeg).toBeDefined();
    if (sigSeg?.kind === 'signatures') {
      expect(sigSeg.parties).toHaveLength(2);
      expect(sigSeg.parties[0].title).toBe('عن شركة الفارس الذهبي للدعاية والإعلان');
      expect(sigSeg.parties[1].title).toBe('عن بلدية تاجوراء');
      expect(sigSeg.parties[0].fields.map(f => f.label)).toEqual(['الاسم', 'الصفة', 'التوقيع', 'الختم']);
    }
    const reserialized = serialize(segs);
    expect(reserialized).toContain(SIGNATURES_OPEN);
    expect(reserialized).toContain('**عن بلدية تاجوراء**');
    expect(reserialized).toContain('   - **60% لصالح شركة الفارس الذهبي للدعاية والإعلان.**');
  });
});

describe('Proposal starters, snippets, and category persistence', () => {
  it('provides clean proposal starters and snippets without emojis', () => {
    const emojiRe = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
    for (const starter of PROPOSAL_STARTERS) {
      const built = starter.build(COMPANY);
      expect(built.category).toBe('proposal');
      expect(emojiRe.test(built.body || '')).toBe(false);
    }
    for (const sn of buildEditorSnippets(COMPANY.name)) {
      expect(emojiRe.test(sn.markup)).toBe(false);
      expect(emojiRe.test(sn.label)).toBe(false);
    }
  });

  it('persists category via system_settings without sending unknown category column to letters table', async () => {
    const savedRow = {
      id: 'let-99',
      company_id: COMPANY.id,
      reference_number: 'F99',
      letter_date: '2026-12-03',
      subject: 'عرض',
      body: '# عرض مقدّم من شركة الفارس الذهبي',
    };
    const insertSingle = vi.fn().mockResolvedValue({ data: savedRow, error: null });
    const lettersInsert = vi.fn().mockReturnValue({ select: () => ({ single: insertSingle }) });
    const settingsUpsert = vi.fn().mockResolvedValue({ error: null });
    const settingsLike = vi.fn().mockResolvedValue({ data: [{ setting_key: 'letter_category:let-99', setting_value: 'proposal' }] });
    const lettersSelectOrder = vi.fn().mockReturnValue({ order: () => ({ limit: async () => ({ data: [savedRow], error: null }) }) });

    const spy = vi.spyOn(supabase as unknown as { from: (...args: unknown[]) => unknown }, 'from').mockImplementation((table: string) => {
      if (table === 'system_settings') {
        return { upsert: settingsUpsert, select: () => ({ like: settingsLike }) };
      }
      return { insert: lettersInsert, select: () => ({ order: lettersSelectOrder }) };
    });

    try {
      const saved = await saveLetter({
        company_id: COMPANY.id,
        reference_number: 'F99',
        letter_date: '2026-12-03',
        subject: 'عرض',
        body: '# عرض مقدّم من شركة الفارس الذهبي',
        category: 'proposal',
      });
      expect(lettersInsert.mock.calls[0][0]).not.toHaveProperty('category');
      expect(settingsUpsert).toHaveBeenCalledWith(
        { setting_key: 'letter_category:let-99', setting_value: 'proposal' },
        { onConflict: 'setting_key' },
      );
      expect(saved.category).toBe('proposal');

      const loaded = await loadLetters();
      expect(loaded[0].category).toBe('proposal');
    } finally {
      spy.mockRestore();
    }
  });
});
