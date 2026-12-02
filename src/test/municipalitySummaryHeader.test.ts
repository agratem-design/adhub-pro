import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SUMMARY_HEADER_TITLE,
  computeSummaryLayoutMetrics,
  estimateSignatureLayoutInfo,
  formatSummaryPageFooterHtml,
  formatSummaryTitleHtml,
  getSummaryTitleLines,
  insertSummaryTitleSnippet,
  orderSummaryTopSigners,
  renderSummarySignaturesHtml,
  resolveSummaryTitle,
} from '@/utils/municipalitySummaryHeader';

describe('municipality summary table multi-line header title', () => {
  it('preserves line breaks while resolving smart placeholders', () => {
    const template = 'مواقع لوحات شركة الفارس الذهبي للدعاية والإعلان\nبلدية {البلدية} - {المدينة}\nإجمالي اللوحات: {العدد}';
    const resolved = resolveSummaryTitle(template, 'الخمس', 'المرقب', 24);

    expect(resolved).toBe(
      'مواقع لوحات شركة الفارس الذهبي للدعاية والإعلان\nبلدية الخمس - المرقب\nإجمالي اللوحات: 24',
    );
    expect(getSummaryTitleLines(resolved)).toHaveLength(3);
  });

  it('normalizes CRLF line endings and trims trailing whitespace per line', () => {
    const resolved = resolveSummaryTitle('  السطر الأول  \r\n  بلدية {municipality}  \r\n', 'طرابلس المركز', '', 5);
    expect(resolved).toBe('السطر الأول\nبلدية طرابلس المركز');
  });

  it('falls back to the default header title when input is blank', () => {
    expect(resolveSummaryTitle('   \n  ', 'زليتن', 'زليتن', 10)).toBe(
      'مواقع لوحات شركة الفارس الذهبي للدعاية والإعلان بلدية زليتن',
    );
    expect(DEFAULT_SUMMARY_HEADER_TITLE).toContain('{البلدية}');
  });

  it('formats multi-line titles into escaped print HTML without inline page counter', () => {
    const html = formatSummaryTitleHtml('العنوان الأول\nبلدية <الخمس> & الضواحي');
    expect(html).toBe('العنوان الأول<br />بلدية &lt;الخمس&gt; &amp; الضواحي');
    expect(html).not.toContain('صفحة');
  });

  it('renders page counter footer only when there are multiple summary pages', () => {
    expect(formatSummaryPageFooterHtml(0, 1)).toBe('');
    expect(formatSummaryPageFooterHtml(0, 2)).toBe('<div class="summary-page-footer">صفحة 1 من 2</div>');
    expect(formatSummaryPageFooterHtml(1, 2)).toBe('<div class="summary-page-footer">صفحة 2 من 2</div>');
  });

  it('inserts newlines and placeholders cleanly at the cursor position', () => {
    const afterNewline = insertSummaryTitleSnippet('عنوان الجدول', '\n');
    expect(afterNewline.nextValue).toBe('عنوان الجدول\n');

    const afterVarOnNewLine = insertSummaryTitleSnippet(afterNewline.nextValue, '{البلدية}', afterNewline.nextCursor, afterNewline.nextCursor);
    expect(afterVarOnNewLine.nextValue).toBe('عنوان الجدول\n{البلدية}');

    const midInsert = insertSummaryTitleSnippet('لوحات بلدية', '{المدينة}', 5, 5);
    expect(midInsert.nextValue).toBe('لوحات {المدينة} بلدية');
  });

  it('keeps single-page single-line metrics unchanged and reserves room for multi-line titles and bottom counter', () => {
    const singleLine = computeSummaryLayoutMetrics({
      titleLineCount: 1,
      rowsPerPage: 17,
      totalItems: 17,
      showTotalMeters: true,
      hasSignatures: true,
      signaturesPage: 'last',
      signatureRowsCount: 2,
    });
    expect(singleLine.rowHeightVal).toBe(12.5);
    expect(singleLine.titleFontSizePx).toBe(20);

    const multiPageThreeLines = computeSummaryLayoutMetrics({
      titleLineCount: 3,
      rowsPerPage: 17,
      totalItems: 34,
      showTotalMeters: true,
      hasSignatures: true,
      signaturesPage: 'all',
      signatureRowsCount: 2,
    });
    expect(multiPageThreeLines.titleFontSizePx).toBe(18);
    expect(multiPageThreeLines.titleLineHeight).toBeGreaterThanOrEqual(1.8);
    expect(multiPageThreeLines.rowHeightVal).toBeLessThan(12.5);
    expect(multiPageThreeLines.rowHeightVal).toBeGreaterThanOrEqual(10);

    // Ensure estimated total height fits within 297mm A4 page height including 6mm footer reserve
    const titleMm = 3 * multiPageThreeLines.titleFontSizePx * multiPageThreeLines.titleLineHeight * (25.4 / 96) + 2;
    const totalPageMm = 13 + titleMm + 10 + 18 * multiPageThreeLines.rowHeightVal + 35 + 7 + 6;
    expect(totalPageMm).toBeLessThanOrEqual(297);
  });

  it('renders multi-line signatures without nowrap overlap, aligns dotted baselines, and orders right before left', () => {
    const ordered = orderSummaryTopSigners([
      { id: 'l', title: 'الطرف الثاني', position: 'left' },
      { id: 'r', title: 'مدير مكتب\nإدارة الشؤون الاقتصادية', position: 'right' },
    ]);
    expect(ordered.map(s => s.id)).toEqual(['r', 'l']);

    const html = renderSummarySignaturesHtml(
      [
        { id: 'l', title: 'شركة الإبداع الراقي', name: 'المدير العام\nطرابلس', position: 'left' },
        { id: 'r', title: 'مدير مكتب\nإدارة الشؤون الاقتصادية والاستثمار', position: 'right' },
        { id: 'c', title: 'يعتمد\nعميد البلدية', position: 'center' },
      ],
      { sigFontSize: '16px', sigNameFontSize: '13.5px', sigLineWidth: '184px' },
    );

    expect(html).not.toContain('white-space: nowrap');
    expect(html).toContain('مدير مكتب<br />إدارة الشؤون الاقتصادية والاستثمار');
    expect(html).toContain('المدير العام<br />طرابلس');
    expect(html).toContain('يعتمد<br />عميد البلدية');
    expect(html).toContain('line-height: 1.8');
    expect(html).toContain('margin-top: auto');
    expect(html).toContain('grid-template-columns: repeat(2, minmax(0, 1fr))');
    // Right signer appears before left signer in RTL grid
    expect(html.indexOf('مدير مكتب')).toBeLessThan(html.indexOf('شركة الإبداع الراقي'));
  });

  it('accounts for extra signature lines when fitting summary rows to A4', () => {
    const info = estimateSignatureLayoutInfo([
      { title: 'سطر 1\nسطر 2', name: 'الاسم', position: 'right' },
      { title: 'سطر واحد', position: 'left' },
      { title: 'اعتماد\nالعميد', position: 'center' },
    ]);
    expect(info.signatureRowsCount).toBe(2);
    expect(info.signatureExtraLines).toBe(3); // (2 title + 1 name - 1) + (2 title - 1)

    const metrics = computeSummaryLayoutMetrics({
      titleLineCount: 2,
      rowsPerPage: 17,
      totalItems: 17,
      showTotalMeters: true,
      hasSignatures: true,
      signaturesPage: 'last',
      signatureRowsCount: info.signatureRowsCount,
      signatureExtraLines: info.signatureExtraLines,
    });
    expect(metrics.rowHeightVal).toBeLessThan(12);
    expect(metrics.rowHeightVal).toBeGreaterThanOrEqual(8);
  });
});
