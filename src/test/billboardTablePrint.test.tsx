import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { BillboardPrintWithSelection } from '@/components/billboards/BillboardPrintWithSelection';
import { applyPrintInkSaver } from '@/lib/printInkSaver';
import { openPrintDirectly } from '@/utils/printWindowHelper';

vi.mock('@/utils/printWindowHelper', () => ({ openPrintDirectly: vi.fn() }));
vi.mock('@/hooks/useContractTemplateSettings', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/hooks/useContractTemplateSettings')>();
  return { ...actual, useContractTemplateSettings: () => ({ isLoading: false }) };
});
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: () => ({ maybeSingle: async () => ({ data: null }) }),
        order: async () => ({ data: [] }),
      }),
      insert: async () => ({ error: null }),
    }),
  },
}));

it('uses independent size columns and preserves the chosen header color in the print document', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  localStorage.setItem('billboard_print_headerTextColor', JSON.stringify('#E8CC64'));
  localStorage.setItem('billboard_print_columns', JSON.stringify([
    { key: 'size', label: 'المقاس', visible: true, width: 50 },
    { key: 'index', label: '#', visible: true, width: 50 },
  ]));

  try {
    await act(async () => root.render(
      <BillboardPrintWithSelection
        open
        onOpenChange={vi.fn()}
        billboards={[
          { ID: 1, Size: '4x3', print_size: '4.25 × 3.25' },
          { ID: 2, Size: '4x3' },
          { ID: 3, Size: '6x3' },
        ]}
        sizeCatalog={[{ name: '4x3', print_size: '4.20 × 3.20' }]}
      />,
    ));

    const preview = () => new DOMParser().parseFromString(document.querySelector('iframe')!.srcdoc, 'text/html');
    const cells = (selector: string) => [...preview().querySelectorAll(selector)].map(cell => cell.textContent?.trim());
    const toggle = [...document.querySelectorAll('label')].find(label => label.textContent?.trim() === 'مقاس الطباعة')!;
    const checkbox = toggle.querySelector<HTMLButtonElement>('button[role="checkbox"]')!;
    expect(checkbox.getAttribute('aria-checked')).toBe('true');
    expect(cells('thead th')).toEqual(['المقاس', 'مقاس الطباعة', '#']);
    expect(cells('tbody tr:first-child td')).toEqual(['4x3', '4.25 × 3.25', '1']);
    expect(cells('tbody tr:nth-child(2) td')).toEqual(['4x3', '4.20 × 3.20', '2']);
    expect(cells('tbody tr:nth-child(3) td')).toEqual(['6x3', '—', '3']);

    act(() => checkbox.click());
    expect(cells('thead th')).toEqual(['المقاس', '#']);
    expect(cells('tbody tr:first-child td')).toEqual(['4x3', '1']);

    const save = [...document.querySelectorAll('button')].find(button => button.textContent?.trim() === 'حفظ الإعدادات')!;
    await act(async () => save.click());
    expect(JSON.parse(localStorage.getItem('billboard_print_columns')!)).toContainEqual(
      expect.objectContaining({ key: 'printSize', visible: false }),
    );

    const print = [...document.querySelectorAll('button')].find(button => button.textContent?.trim().startsWith('طباعة ('))!;
    act(() => print.click());
    const [[html]] = vi.mocked(openPrintDirectly).mock.calls;
    expect(applyPrintInkSaver(html)).toBe(html);
    expect(html).toContain('<body data-keep-print-colors="true">');
    expect(html).not.toContain('background-color: inherit !important');
    const output = new DOMParser().parseFromString(html.replace(/<link\b[^>]*>/gi, ''), 'text/html');
    const headers = [...output.querySelectorAll('thead th span')];
    expect(headers.map(header => header.textContent)).toEqual(['المقاس', '#']);
    expect(headers.every(header => header.getAttribute('style')?.includes('color: #E8CC64'))).toBe(true);
  } finally {
    act(() => root.unmount());
    host.remove();
    localStorage.clear();
    vi.unstubAllGlobals();
  }
});
