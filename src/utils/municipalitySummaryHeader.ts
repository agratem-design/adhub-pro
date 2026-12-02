export const DEFAULT_SUMMARY_HEADER_TITLE =
  'مواقع لوحات شركة الفارس الذهبي للدعاية والإعلان بلدية {البلدية}';

export interface SummarySignerInput {
  id?: string;
  enabled?: boolean;
  title: string;
  name?: string;
  position: 'right' | 'left' | 'center';
}

export interface SummaryLayoutMetricsInput {
  titleLineCount: number;
  rowsPerPage: number;
  totalItems: number;
  showTotalMeters: boolean;
  hasSignatures: boolean;
  signaturesPage: 'last' | 'all';
  signatureRowsCount: number;
  signatureExtraLines?: number;
}

export interface SummaryLayoutMetrics {
  rowsPerPage: number;
  compactSummary: boolean;
  rowHeightVal: number;
  titleFontSizePx: number;
  titleLineHeight: number;
}

/**
 * Resolves smart placeholders in the municipality summary header title
 * while normalizing and preserving intentional line breaks.
 */
export function resolveSummaryTitle(
  templateStr: string,
  municipality: string,
  cityNameVal: string,
  totalCount: number,
): string {
  if (!templateStr || !templateStr.trim()) {
    return `مواقع لوحات شركة الفارس الذهبي للدعاية والإعلان بلدية ${municipality || ''}`.trim();
  }

  let res = templateStr.replace(/\r\n?/g, '\n');
  res = res.replace(/\{municipality\}/gi, municipality || '');
  res = res.replace(/\{البلدية\}/gi, municipality || '');
  res = res.replace(/\{city\}/gi, cityNameVal || '');
  res = res.replace(/\{المدينة\}/gi, cityNameVal || '');
  res = res.replace(/\{count\}/gi, String(totalCount || 0));
  res = res.replace(/\{العدد\}/gi, String(totalCount || 0));

  return res
    .split('\n')
    .map(line => line.trim())
    .join('\n')
    .trim();
}

export function getSummaryTitleLines(resolvedTitle: string): string[] {
  const normalized = (resolvedTitle || '').replace(/\r\n?/g, '\n');
  const lines = normalized.split('\n');
  return lines.length > 0 ? lines : [''];
}

export function countMultilineTextLines(text?: string | null): number {
  const trimmed = (text || '').replace(/\r\n?/g, '\n').trim();
  if (!trimmed) return 0;
  return trimmed.split('\n').length;
}

export function escapeSummaryHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Formats multi-line plain text into HTML-escaped lines joined with <br />.
 */
export function formatMultilineSummaryHtml(text: string): string {
  return getSummaryTitleLines(text)
    .map(line => escapeSummaryHtml(line.trim()))
    .join('<br />');
}

/**
 * Formats a resolved (possibly multi-line) summary header title into safe print HTML.
 */
export function formatSummaryTitleHtml(resolvedTitle: string): string {
  return formatMultilineSummaryHtml(resolvedTitle);
}

/**
 * Formats the bottom page counter for multi-page municipality summary tables.
 */
export function formatSummaryPageFooterHtml(
  pageIndex: number,
  totalSummaryPages: number,
): string {
  if (totalSummaryPages <= 1) return '';
  return `<div class="summary-page-footer">صفحة ${pageIndex + 1} من ${totalSummaryPages}</div>`;
}

/**
 * Orders top signers so 'right' signers always render on the right in RTL and 'left' on the left.
 */
export function orderSummaryTopSigners<T extends SummarySignerInput>(signers: T[]): T[] {
  const rightSigners = signers.filter(s => s.position === 'right');
  const leftSigners = signers.filter(s => s.position === 'left');
  return [...rightSigners, ...leftSigners];
}

/**
 * Estimates additional lines used by multi-line signature titles or full names
 * so the summary page layout reserves enough room without clipping.
 */
export function estimateSignatureLayoutInfo(signers: SummarySignerInput[]): {
  signatureRowsCount: number;
  signatureExtraLines: number;
} {
  const topSigners = orderSummaryTopSigners(
    signers.filter(s => s.position === 'right' || s.position === 'left'),
  );
  const centerSigners = signers.filter(s => s.position === 'center');

  const topGridRows = topSigners.length > 0 ? Math.ceil(topSigners.length / 2) : 0;
  const centerRows = centerSigners.length > 0 ? 1 : 0;
  const signatureRowsCount = topGridRows + centerRows;

  const maxLinesInGroup = (group: SummarySignerInput[]) =>
    group.reduce((max, signer) => {
      const titleLines = Math.max(1, countMultilineTextLines(signer.title));
      const nameLines = countMultilineTextLines(signer.name);
      return Math.max(max, titleLines + nameLines);
    }, 0);

  const topExtra = topSigners.length > 0 ? Math.max(0, maxLinesInGroup(topSigners) - 1) : 0;
  const centerExtra = centerSigners.length > 0 ? Math.max(0, maxLinesInGroup(centerSigners) - 1) : 0;

  return {
    signatureRowsCount,
    signatureExtraLines: topExtra * Math.max(1, topGridRows) + centerExtra,
  };
}

function buildSignatureBlockHtml(
  signer: SummarySignerInput,
  sigFontSize: string,
  sigNameFontSize: string,
  sigLineWidth: string,
  extraBlockStyle = '',
): string {
  const titleHtml = formatMultilineSummaryHtml((signer.title || '').trim());
  const trimmedName = (signer.name || '').trim();
  const nameHtml = trimmedName ? formatMultilineSummaryHtml(trimmedName) : '';

  return `
    <div class="sig-block" style="display: flex; flex-direction: column; align-items: center; justify-content: flex-start; text-align: center; min-width: 0; gap: 8px; padding: 0 2mm; box-sizing: border-box; ${extraBlockStyle}">
      <div class="sig-text" style="display: flex; flex-direction: column; align-items: center; gap: 4px; width: 100%;">
        <div class="sig-title" style="font-size: ${sigFontSize}; font-weight: 700; line-height: 1.8; color: #000; letter-spacing: 0; word-break: break-word; overflow-wrap: break-word; font-family: 'Doran', 'Noto Sans Arabic', Arial, sans-serif;">${titleHtml}</div>
        ${nameHtml ? `<div class="sig-name" style="font-size: ${sigNameFontSize}; font-weight: 500; line-height: 1.75; color: #222; letter-spacing: 0; word-break: break-word; overflow-wrap: break-word; font-family: 'Doran', 'Noto Sans Arabic', Arial, sans-serif;">${nameHtml}</div>` : ''}
      </div>
      <div class="sig-dot-line" style="width: min(100%, ${sigLineWidth}); border-bottom: 2px dotted #000; margin-top: auto; height: 1px;"></div>
    </div>
  `;
}

/**
 * Renders the summary signatures section with support for multi-line titles/names,
 * non-overlapping columns, and horizontally aligned signature lines.
 */
export function renderSummarySignaturesHtml(
  activeSigners: SummarySignerInput[],
  options: {
    sigFontSize: string;
    sigNameFontSize: string;
    sigLineWidth: string;
  },
): string {
  if (!activeSigners.length) return '';

  const topSigners = orderSummaryTopSigners(
    activeSigners.filter(s => s.position === 'right' || s.position === 'left'),
  );
  const centerSigners = activeSigners.filter(s => s.position === 'center');
  const { sigFontSize, sigNameFontSize, sigLineWidth } = options;

  const topHtml = topSigners.length > 0
    ? topSigners.length === 1
      ? `
        <div class="signatures-row-top" style="display: flex; justify-content: center; align-items: stretch; width: 100%; padding: 0 4mm; box-sizing: border-box;">
          ${buildSignatureBlockHtml(topSigners[0], sigFontSize, sigNameFontSize, sigLineWidth, 'min-width: 55mm; max-width: 110mm;')}
        </div>
      `
      : `
        <div class="signatures-row-top" style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); column-gap: 14mm; row-gap: 6mm; align-items: stretch; width: 100%; padding: 0 4mm; box-sizing: border-box;">
          ${topSigners.map(signer => buildSignatureBlockHtml(signer, sigFontSize, sigNameFontSize, sigLineWidth)).join('')}
        </div>
      `
    : '';

  const centerHtml = centerSigners.length > 0
    ? `
      <div class="signatures-row-bottom" style="display: flex; flex-wrap: wrap; justify-content: center; align-items: stretch; width: 100%; gap: 12mm; padding: 0 4mm; box-sizing: border-box;">
        ${centerSigners.map(signer => buildSignatureBlockHtml(signer, sigFontSize, sigNameFontSize, sigLineWidth, 'min-width: 55mm; max-width: 110mm;')).join('')}
      </div>
    `
    : '';

  return `
    <div class="summary-signatures-wrapper">
      ${topHtml}
      ${centerHtml}
    </div>
  `;
}

/**
 * Inserts a newline or placeholder snippet into the header title at the current selection.
 */
export function insertSummaryTitleSnippet(
  current: string,
  snippet: string,
  selectionStart?: number | null,
  selectionEnd?: number | null,
): { nextValue: string; nextCursor: number } {
  const start =
    typeof selectionStart === 'number' && selectionStart >= 0 && selectionStart <= current.length
      ? selectionStart
      : current.length;
  const end =
    typeof selectionEnd === 'number' && selectionEnd >= start && selectionEnd <= current.length
      ? selectionEnd
      : start;

  const before = current.slice(0, start);
  const after = current.slice(end);

  let insertText = snippet;
  if (snippet !== '\n') {
    const needsLeadingSpace = before.length > 0 && !/[\s\n]$/.test(before);
    const needsTrailingSpace = after.length > 0 && !/^[\s\n]/.test(after);
    insertText = `${needsLeadingSpace ? ' ' : ''}${snippet}${needsTrailingSpace ? ' ' : ''}`;
  }

  const nextValue = `${before}${insertText}${after}`;
  const nextCursor = before.length + insertText.length;
  return { nextValue, nextCursor };
}

/**
 * Computes consistent summary table row height and title typography so multi-line
 * headers and signatures remain readable and do not overflow the 297mm A4 summary page.
 */
export function computeSummaryLayoutMetrics(
  input: SummaryLayoutMetricsInput,
): SummaryLayoutMetrics {
  const rowsPerPage = Math.max(1, input.rowsPerPage || 17);
  const compactSummary = rowsPerPage > 14;
  const baseRowHeightVal = rowsPerPage > 18 ? 10.5 : 12.5;
  const lineCount = Math.max(1, input.titleLineCount || 1);
  const totalSummaryPages = Math.max(1, Math.ceil(Math.max(1, input.totalItems) / rowsPerPage));
  const sigExtraLines = Math.max(0, input.signatureExtraLines || 0);

  if (lineCount <= 1 && totalSummaryPages <= 1 && sigExtraLines === 0) {
    return {
      rowsPerPage,
      compactSummary,
      rowHeightVal: baseRowHeightVal,
      titleFontSizePx: 20,
      titleLineHeight: 1.4,
    };
  }

  const titleFontSizePx = lineCount >= 4 ? 16 : lineCount === 3 ? 18 : 20;
  const titleLineHeight = lineCount > 1 ? 1.85 : 1.4;

  const pxToMm = 25.4 / 96;
  const titleHeightMm = lineCount * titleFontSizePx * titleLineHeight * pxToMm + (lineCount > 1 ? 2 : 0.5);
  const usableHeightMm = 284; // 297mm A4 minus 8mm top + 5mm bottom padding
  const theadHeightMm = 10;
  const pageCounterReserveMm = totalSummaryPages > 1 ? 6 : 0;

  const sigRows = Math.max(0, input.signatureRowsCount || 0);
  const baseSigReserveMm = sigRows >= 2 ? sigRows * 17.5 : sigRows === 1 ? 19 : 0;
  const sigReserveMm = input.hasSignatures
    ? baseSigReserveMm + sigExtraLines * 8
    : 0;

  const nonLastGapsAndSigs = input.hasSignatures && input.signaturesPage === 'all' ? sigReserveMm + 7 : 3.5;
  const availForNonLastRows = usableHeightMm - titleHeightMm - theadHeightMm - nonLastGapsAndSigs - pageCounterReserveMm;
  const maxRowNonLast = totalSummaryPages > 1
    ? availForNonLastRows / rowsPerPage
    : baseRowHeightVal;

  const lastPageBodyRows = input.totalItems > 0
    ? ((input.totalItems - 1) % rowsPerPage) + 1
    : 0;
  const lastPageRows = lastPageBodyRows + (input.showTotalMeters ? 1 : 0);
  const lastGapsAndSigs = input.hasSignatures && sigReserveMm > 0 ? sigReserveMm + 7 : 3.5;
  const availForLastRows = usableHeightMm - titleHeightMm - theadHeightMm - lastGapsAndSigs - pageCounterReserveMm;
  const maxRowLast = lastPageRows > 0
    ? availForLastRows / lastPageRows
    : baseRowHeightVal;

  const fitted = Math.min(baseRowHeightVal, maxRowNonLast, maxRowLast);
  const rowHeightVal = Math.max(8, Math.floor(fitted * 2) / 2);

  return {
    rowsPerPage,
    compactSummary,
    rowHeightVal,
    titleFontSizePx,
    titleLineHeight,
  };
}
