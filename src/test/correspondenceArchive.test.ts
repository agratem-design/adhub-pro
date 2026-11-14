import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  parseCellNumber,
  isTotalLabel,
  renderMarkup,
  archiveLetter,
  loadCompanies,
  nextReference,
  renderLetterHtml,
  saveCompany,
  MISSING_ARCHIVE_COLUMN,
  type Letter,
  type LetterheadCompany,
} from '@/services/correspondence';
import { supabase } from '@/integrations/supabase/client';

it('saves and reloads the logo position and uses the same metadata placement for print modes', async () => {
  const company: LetterheadCompany = {
    id: 'logo-test', name: 'شركة', addresses: [], phones: [], template: 'classic',
    brand_color: '#d4a72c', font_family: 'Tajawal', reference_prefix: '', show_watermark: false, is_default: false,
  };
  let stored: { setting_key: string; setting_value: string } | undefined;
  const update = vi.fn().mockReturnValue({ eq: () => ({ select: () => ({ single: async () => ({ data: company }) }) }) });
  const from = vi.spyOn(supabase, 'from').mockImplementation((table: string) => (
    table === 'system_settings'
      ? {
          upsert: async (row: typeof stored) => { stored = row; return { error: null }; },
          select: () => ({ like: async () => ({ data: stored ? [stored] : [] }) }),
        }
      : { update, select: () => ({ order: () => ({ order: async () => ({ data: [company] }) }) }) }
  ) as unknown as ReturnType<typeof supabase.from>);
  try {
    expect((await loadCompanies())[0].logo_side).toBe('left');
    await saveCompany({ ...company, logo_side: 'right' });
    expect(update.mock.calls[0][0]).not.toHaveProperty('logo_side');
    const [saved] = await loadCompanies();
    expect(saved.logo_side).toBe('right');

    const letter: Letter = { company_id: company.id, reference_number: 'F12', letter_date: '2026-11-14', body: 'النص' };
    for (const template of ['classic', 'r06']) {
      const full = renderLetterHtml({ ...saved, template }, letter, '', { mode: 'full' });
      const text = renderLetterHtml({ ...saved, template }, letter, '', { mode: 'text' });
      expect(full).toMatch(/class="paper page lp[^"]* logo-on-right"/);
      expect(full).toContain('class="abs template-value" style="left:28pt;width:126pt;top:72pt;height:18pt;line-height:18pt;">F12');
      expect(text).toContain('class="abs template-value" style="left:28pt;width:126pt;top:72pt;height:18pt;line-height:18pt;">F12');
      expect(text).not.toMatch(/class="(logo-svg|logo-img|template-identity)"/);
    }
    await saveCompany({ ...saved, logo_side: 'left' });
    expect((await loadCompanies())[0].logo_side).toBe('left');
  } finally {
    from.mockRestore();
  }
});

describe('Correspondence Archive & Number formatting', () => {
  it('parses Arabic, English and formatted currency numbers correctly', () => {
    expect(parseCellNumber('1500')).toBe(1500);
    expect(parseCellNumber('1,500')).toBe(1500);
    expect(parseCellNumber('١٥٠٠')).toBe(1500);
    expect(parseCellNumber('1500 د.ل')).toBe(1500);
    expect(parseCellNumber('**2,350.50 دينار**')).toBe(2350.5);
    expect(parseCellNumber('15%')).toBe(15);
    expect(parseCellNumber('نص عادي')).toBeNull();
    expect(parseCellNumber('طرابلس')).toBeNull();
  });

  it('detects total label row in various Arabic forms', () => {
    expect(isTotalLabel('الإجمالي')).toBe(true);
    expect(isTotalLabel('الاجمالي')).toBe(true);
    expect(isTotalLabel('المجموع')).toBe(true);
    expect(isTotalLabel('المجموع الكلي')).toBe(true);
    expect(isTotalLabel('**الإجمالي العام**')).toBe(true);
    expect(isTotalLabel('البند الأول')).toBe(false);
  });

  it('renders table markup with num and total classes', () => {
    const markup = [
      '| البيان | الكمية | السعر |',
      '| لافتة | 5 | 1000 |',
      '| الإجمالي | 5 | 5000 |',
    ].join('\n');
    const html = renderMarkup(markup);
    expect(html).toContain('<table');
    expect(html).toContain('class="num"');
    expect(html).toContain('class="total"');
  });

  it('computes nextReference correctly', () => {
    const letters: Partial<Letter>[] = [
      { reference_number: 'F101' },
      { reference_number: 'F105' },
      { reference_number: 'F99' },
    ];
    expect(nextReference('F', letters as Letter[])).toBe('F106');
    expect(nextReference('F', [])).toBe('F1');
  });

  it('archiveLetter updates archived_at timestamp or clears it', async () => {
    const eqSpy = vi.fn().mockResolvedValue({ error: null });
    const updateSpy = vi.fn().mockReturnValue({ eq: eqSpy });
    vi.spyOn(supabase as any, 'from').mockReturnValue({ update: updateSpy });

    await archiveLetter('letter-123', true);
    expect(supabase.from).toHaveBeenCalledWith('letters');
    expect(updateSpy).toHaveBeenCalledWith(expect.objectContaining({
      archived_at: expect.any(String),
    }));
    expect(eqSpy).toHaveBeenCalledWith('id', 'letter-123');

    await archiveLetter('letter-123', false);
    expect(updateSpy).toHaveBeenCalledWith({ archived_at: null });
  });

  it('archiveLetter returns friendly error if archived_at column is missing', async () => {
    const eqSpy = vi.fn().mockResolvedValue({ error: { message: 'column "archived_at" of relation "letters" does not exist' } });
    const updateSpy = vi.fn().mockReturnValue({ eq: eqSpy });
    vi.spyOn(supabase as any, 'from').mockReturnValue({ update: updateSpy });

    await expect(archiveLetter('letter-123', true)).rejects.toThrow(MISSING_ARCHIVE_COLUMN);
  });
});
