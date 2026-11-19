import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BillboardSelectionBar } from '@/components/billboards/BillboardSelectionBar';

function renderWithQuery(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { enabled: false } } });
  return renderToStaticMarkup(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

describe('BillboardSelectionBar excel download action', () => {
  const sampleBillboards = [
    { ID: 101, Billboard_Name: 'TR-TC0101', Size: '12x4', City: 'طرابلس', Status: 'متاح' },
    { ID: 102, Billboard_Name: 'TR-TC0102', Size: '12x4', City: 'طرابلس', Status: 'متاح' },
  ];

  it('renders Excel download button alongside print actions when onExportExcel is provided', () => {
    const onExportExcel = vi.fn();
    const html = renderWithQuery(
      <BillboardSelectionBar
        selectedBillboards={sampleBillboards}
        filteredBillboards={sampleBillboards}
        onClearSelection={vi.fn()}
        onSelectAll={vi.fn()}
        isAllSelected={true}
        onExportExcel={onExportExcel}
      />,
    );

    expect(html).toContain('لوحة مختارة');
    expect(html).toContain('طباعة التركيب');
    expect(html).toContain('طباعة الجداول');
    expect(html).toContain('تنزيل إكسل');
  });

  it('omits Excel download button safely when onExportExcel is not passed', () => {
    const html = renderWithQuery(
      <BillboardSelectionBar
        selectedBillboards={sampleBillboards}
        filteredBillboards={sampleBillboards}
        onClearSelection={vi.fn()}
        onSelectAll={vi.fn()}
        isAllSelected={true}
      />,
    );

    expect(html).toContain('طباعة التركيب');
    expect(html).not.toContain('تنزيل إكسل');
  });
});
