import { companyStampPosition } from '@/lib/companyStamp';
import { renderCustomerStamp, type CustomerStamp } from '@/lib/customerStamp';
import { correspondenceSigningPlacement, isGoldenKnightLetterhead, renderContractLetterhead, type LetterheadCompany } from '@/services/correspondence';
import { normalizeTemplateColor } from '@/services/letterheadTemplates';
import { renderReplacementLabel } from '@/lib/contractReplacementLabel';
import { contractDocumentHeading, buildFormalAmendmentPages, buildAmendmentHistoryPages, type ContractAmendment } from '@/utils/contractAmendments';
/**
 * Unified Contract Print - يستخدم نفس بنية المعاينة من ContractTermsSettings
 * الأبعاد: 2480x3508 (نفس viewBox) ثم يتم تصغيرها لـ A4
 * 
 * مهم: جميع الوحدات والحسابات يجب أن تتطابق مع المعاينة في ContractTermsSettings.tsx
 */

import { PageSectionSettings, DiscountDisplaySettings, FallbackSettings, DEFAULT_DISCOUNT_DISPLAY, DEFAULT_FALLBACK_SETTINGS, contractTermsHorizontalLayout } from '@/hooks/useContractTemplateSettings';
import { buildTableTermHtml } from '@/lib/contractTableTerm';
import { formatLongArabicDate } from '@/lib/utils';
import { replaceDurationVariable } from '@/utils/pricingDuration';
import QRCode from 'qrcode';
import { fetchInvoiceExtras } from '@/utils/invoiceExtras';
import { renderContractBankAccount } from '@/lib/contractBankAccount';

// ===== DESIGN DIMENSIONS (same as preview) =====
const DESIGN_W = 2480;
const DESIGN_H = 3508;

// A4 في 96 DPI = 793.7px width
// لتحويل 2480px إلى عرض A4 الكامل (210mm)
// نستخدم scale أعلى لملء الصفحة بشكل صحيح عند الطباعة
const A4_WIDTH_MM = 210;
const A4_HEIGHT_MM = 297;
// Scale لتحويل التصميم ليملأ A4 بالكامل
const PRINT_SCALE = 1; // سنستخدم transform مختلف للطباعة

// معامل تحويل mm إلى design px (نفس المعاينة: 1mm ≈ 3.779 design px)
// في تصميم 2480px عرض يساوي 210mm، إذاً: 2480 / 210 ≈ 11.81 ولكن المعاينة تستخدم 3.779
// لأن topPosition في الإعدادات هو بالـ mm ويتم ضربه في 3.779
const MM_TO_DESIGN_PX = 3.779;

// SVG data URI for solid color backgrounds - ensures colors print correctly
function solidFillDataUri(fill: string): string {
  const safeFill = (fill ?? "").toString().trim() || "#000000";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="100%" height="100%" fill="${safeFill}"/></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function isColorLight(color: string): boolean {
  if (!color || typeof color !== 'string') return true;
  const c = color.trim().toLowerCase();
  if (c === 'white' || c === '#fff' || c === '#ffffff' || c === '#f5f5f5') return true;
  if (c === 'black' || c === '#000' || c === '#000000' || c === '#1a1a2e') return false;
  const hex = c.replace('#', '');
  if (hex.length === 3) {
    const r = parseInt(hex[0] + hex[0], 16);
    const g = parseInt(hex[1] + hex[1], 16);
    const b = parseInt(hex[2] + hex[2], 16);
    return (r * 299 + g * 587 + b * 114) / 1000 > 128;
  }
  if (hex.length === 6) {
    const r = parseInt(hex.substring(0, 2), 16);
    const g = parseInt(hex.substring(2, 4), 16);
    const b = parseInt(hex.substring(4, 6), 16);
    return (r * 299 + g * 587 + b * 114) / 1000 > 128;
  }
  return true;
}

async function blobToDataUrl(blob: Blob): Promise<string> {
  return await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/**
 * Rasterize an SVG (or any image) URL to a PNG data URL via an offscreen canvas.
 * browserCanvas cannot render complex SVGs (especially those with embedded <image>),
 * so we pre-rasterize them to PNG which browserCanvas handles perfectly.
 */
async function rasterizeSvgToDataUrl(
  url: string,
  width: number = DESIGN_W,
  height: number = DESIGN_H
): Promise<string> {
  const trimmedUrl = (url ?? '').trim();
  if (!trimmedUrl) return trimmedUrl;
  if (trimmedUrl.startsWith('data:image/png') || trimmedUrl.startsWith('data:image/jpeg')) return trimmedUrl;

  return new Promise<string>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) { resolve(trimmedUrl); return; }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/png'));
      } catch {
        resolve(trimmedUrl);
      }
    };
    img.onerror = () => resolve(trimmedUrl);
    // Handle relative URLs
    try {
      img.src = new URL(trimmedUrl, window.location.origin).toString();
    } catch {
      img.src = trimmedUrl;
    }
  });
}

async function embedAssetForPdf(url: string): Promise<string> {
  const trimmedUrl = (url ?? '').trim();
  if (!trimmedUrl || typeof window === 'undefined') return trimmedUrl;
  if (trimmedUrl.startsWith('data:') || trimmedUrl.startsWith('blob:')) return trimmedUrl;

  try {
    const absoluteUrl = new URL(trimmedUrl, window.location.origin).toString();
    const response = await fetch(absoluteUrl, {
      credentials: 'same-origin',
    });

    if (!response.ok) {
      return absoluteUrl;
    }

    return await blobToDataUrl(await response.blob());
  } catch (error) {
    console.warn('Failed to inline PDF asset:', trimmedUrl, error);
    return trimmedUrl;
  }
}

// Format Arabic number
const formatArabicNumber = (num: number): string => {
  if (num === null || num === undefined || isNaN(num)) return '0';
  const rounded = Math.round(Number(num) * 10) / 10;
  const [integerPart, decimalPart = '0'] = rounded.toString().split('.');
  const formattedInteger = integerPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${formattedInteger}.${decimalPart}`;
};

// Text measurement cache
const __textMeasureCache = new Map<string, number>();
let __textMeasureCtx: CanvasRenderingContext2D | null = null;

function measureTextWidthPx(
  text: string,
  fontSize: number,
  fontFamily: string,
  fontWeight: string | number = 400
): number {
  if (typeof document === 'undefined') return text.length * fontSize * 0.5;

  const key = `${fontFamily}|${fontWeight}|${fontSize}|${text}`;
  const cached = __textMeasureCache.get(key);
  if (cached != null) return cached;

  if (!__textMeasureCtx) {
    const canvas = document.createElement('canvas');
    __textMeasureCtx = canvas.getContext('2d');
  }

  if (!__textMeasureCtx) return text.length * fontSize * 0.5;

  __textMeasureCtx.font = `${fontWeight} ${fontSize}px ${fontFamily}`;
  const width = __textMeasureCtx.measureText(text).width;
  __textMeasureCache.set(key, width);
  return width;
}

export interface ContractData {
  contractNumber: string;
  amendmentNumber?: number;
  yearlyCode?: string;
  year: string;
  startDate: string;
  endDate: string;
  rawStartDate?: string; // ISO date for Hijri conversion (e.g. "2025-07-20")
  duration: string;
  durationDays?: string | number;
  customerName: string;
  customerCompany?: string;
  customerPhone?: string;
  customerStamp?: CustomerStamp;
  isOffer?: boolean;
  adType?: string;
  billboardsCount?: number;
  currencyName?: string;
}

export interface ContractTerm {
  id: string;
  term_title: string;
  term_content: string;
  term_order: number;
  is_active: boolean;
  font_size: number;
}

export interface BillboardPrintData {
  id: string;
  code?: string;
  billboardName?: string;
  image?: string;
  municipality?: string;
  district?: string;
  landmark?: string;
  size?: string;
  faces?: string | number;
  price?: string;
  originalPrice?: string; // السعر الأصلي قبل التخفيض
  hasDiscount?: boolean; // هل هناك تخفيض
  prePausePrice?: string; // للوحات الموقوفة: السعر بعد الخصم وقبل الإيقاف
  gpsLink?: string;
  rent_end_date?: string;
  duration_days?: string;
  isReplacement?: boolean;
  replacementStartDate?: string;
  replacedBillboardName?: string;
  isPaused?: boolean;
  pauseDate?: string;
  isEndDateCustom?: boolean;
  customStartDate?: string;
  customEndDate?: string;
  customStartDateReason?: string;
}

export interface UnifiedPrintOptions {
  settings: PageSectionSettings;
  contractData: ContractData;
  terms: ContractTerm[];
  billboards: BillboardPrintData[];
  templateBgUrl: string;
  showCompanyStamp?: boolean;
  showCompanySignature?: boolean;
  letterhead?: LetterheadCompany;
  documentLabels?: { heading?: string; firstParty?: string; secondParty?: string };
  noStampBgUrl?: string; // خلفية بدون ختم للصفحة الأولى
  tableBgUrl: string;
  noStampTableBgUrl?: string; // خلفية بدون ختم لجدول اللوحات
  currencyInfo: {
    symbol: string;
    writtenName: string;
  };
  contractDetails: {
    finalTotal: string;
    rentalCost: string;
    installationCost: string;
    duration: string;
    durationDays?: string | number;
    discount?: string;
    installationEnabled?: boolean;
    printCostEnabled?: boolean;
    freeRental?: boolean;
  };
  paymentsHtml: string;
  renderTarget?: 'preview' | 'pdf';
  amendmentHistory?: ContractAmendment[];
  printAllAmendments?: boolean;
}

// Generate QR code data URL
async function generateQRDataUrl(url: string, fgColor: string, bgColor: string, size: number): Promise<string> {
  try {
    return await QRCode.toDataURL(url, {
      width: Math.max(50, Math.round(size)),
      margin: 0,
      color: { dark: fgColor, light: bgColor },
      errorCorrectionLevel: 'M',
    });
  } catch (e) {
    console.error('QR generation error:', e);
    return '';
  }
}

// Make sure every Doran weight used by the terms is loaded before measuring term heights;
// otherwise the bold titles are measured with a fallback font and long terms get too little room.
export async function ensureTermFontsLoaded(): Promise<void> {
  if (typeof document === 'undefined' || !(document as any).fonts?.load) return;
  try {
    await Promise.race([
      Promise.all(['400', '700', '800'].map((w) => (document as any).fonts.load(`${w} 42px ContractDoran`, 'البند 0123456789'))),
      new Promise((res) => setTimeout(res, 3000)),
    ]);
  } catch {
    // ignore
  }
}

// Measure the real rendered height of a term block (same HTML/width as the print output).
// Canvas-based line estimation underestimates justified Arabic text + title badge, which made
// long terms overflow their fixed-height foreignObject and overlap the next term.
export function measureTermHtmlHeightPx(html: string, widthPx: number): number {
  if (typeof document === 'undefined' || !document.body) return 0;
  try {
    const host = document.createElement('div');
    host.style.cssText = `position: fixed; left: -100000px; top: 0; width: ${widthPx}px; visibility: hidden; pointer-events: none;`;
    host.innerHTML = html;
    document.body.appendChild(host);
    const height = host.getBoundingClientRect().height;
    document.body.removeChild(host);
    return Math.ceil(height);
  } catch {
    return 0;
  }
}

// Re-stacks contract terms inside the print document using their real rendered height
// (after fonts load), so a long term never overflows into the next one.
export const TERMS_RELAYOUT_SCRIPT = `<script>
(function () {
  function relayoutTerms() {
    try {
      var fos = document.querySelectorAll('foreignObject.term-fo');
      if (!fos.length) return;
      var y = 0;
      var page;
      for (var i = 0; i < fos.length; i++) {
        var fo = fos[i];
        if (fo.ownerSVGElement !== page) {
          page = fo.ownerSVGElement;
          y = parseFloat(fo.getAttribute('y')) || 0;
        }
        var div = fo.firstElementChild;
        if (!div) continue;
        var h = Math.ceil(div.scrollHeight || div.offsetHeight || 0);
        var minH = parseFloat(fo.getAttribute('data-min-h')) || 0;
        if (h < minH) h = minH;
        var sp = parseFloat(fo.getAttribute('data-spacing'));
        if (isNaN(sp)) sp = 40;
        fo.setAttribute('y', String(y));
        fo.setAttribute('height', String(h + 10));
        y += h + sp;
      }
    } catch (e) {}
  }
  relayoutTerms();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(relayoutTerms);
  window.addEventListener('load', relayoutTerms);
  window.addEventListener('beforeprint', relayoutTerms);
  if (window.matchMedia) {
    var mq = window.matchMedia('print');
    if (mq.addEventListener) mq.addEventListener('change', relayoutTerms);
    else if (mq.addListener) mq.addListener(relayoutTerms);
  }
})();
</script>`;

// Also runs inside the generated print document, so keep it independent of module scope.
export function fitContractTerms(root: ParentNode): void {
  const terms = root.querySelector<HTMLElement>('[data-contract-terms-height]');
  if (!terms) return;

  const availableHeight = Number(terms.getAttribute('data-contract-terms-height'));
  const scaleProperty = '--contract-terms-scale';
  terms.style.removeProperty(scaleProperty);
  if (terms.scrollHeight <= availableHeight) return;

  let low = 0;
  let high = 1;
  for (let attempt = 0; attempt < 12; attempt++) {
    const scale = (low + high) / 2;
    terms.style.setProperty(scaleProperty, String(scale));
    if (terms.scrollHeight <= availableHeight) low = scale;
    else high = scale;
  }
  terms.style.setProperty(scaleProperty, String(low));
}

// IMPORTANT: We generate raw SVG markup as a string.
// Any user/db-provided text MUST be escaped, otherwise strings like "<br>" will break the SVG
// and the remaining content will render outside with no styles.
function escapeSvgText(input: string): string {
  return (input ?? '')
    .toString()
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeHtmlText(input: string): string {
  return (input ?? '')
    .toString()
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Arabic Letter Mark helps keep numbers/dates at the start of an RTL line from jumping to the end.
const ALM = '\u061C';
const rtlSafe = (text: string) => `${ALM}${text ?? ''}`;

// Build SVG-safe mixed-direction text: Arabic stays normal, Latin runs are isolated in LTR tspans
function toMixedDirectionSvgSpans(text: string): string {
  const value = `${text ?? ''}`;
  const ltrRegex = /[A-Za-z0-9][A-Za-z0-9 .,&()_+\/-]*/g;
  const matches = Array.from(value.matchAll(ltrRegex));

  if (!matches.length) return escapeSvgText(value);

  let result = '';
  let lastIndex = 0;

  for (const match of matches) {
    const run = match[0] || '';
    const start = match.index ?? 0;

    if (start > lastIndex) {
      result += escapeSvgText(value.slice(lastIndex, start));
    }

    result += `<tspan direction="ltr" unicode-bidi="embed">${escapeSvgText(run)}</tspan>`;
    lastIndex = start + run.length;
  }

  if (lastIndex < value.length) {
    result += escapeSvgText(value.slice(lastIndex));
  }

  return result;
}

function buildTableTermInlineHtml(tableTerm: NonNullable<PageSectionSettings['tableTerm']>, renderTarget: 'preview' | 'pdf' = 'preview'): { html: string; height: number } {
  return buildTableTermHtml({
    tableTerm,
    title: escapeHtmlText(tableTerm.termTitle || 'البند الثامن:'),
    content: escapeHtmlText(tableTerm.termContent || 'المواقع المتفق عليها بين الطرفين'),
    renderTarget,
  });
}

function buildOriginalPriceInlineSvg(originalPrice: string, discountSettings: DiscountDisplaySettings): string {
  const text = originalPrice || '';
  const fontSize = discountSettings.originalPriceFontSize || 18;
  const strikeWidth = Math.max(Number(discountSettings.strikethroughWidth || 2), 1);
  const strikeColor = discountSettings.strikethroughColor || '#cc0000';
  const textColor = discountSettings.originalPriceColor || '#888888';

  // Use measureTextWidthPx for accurate width
  const measuredW = Math.ceil(measureTextWidthPx(text, fontSize, 'ContractDoran, Doran, sans-serif', 400));
  const padX = 8;
  const textW = measuredW + padX * 2;
  const svgH = Math.ceil(fontSize * 1.4);
  const textY = Math.round(svgH * 0.65);
  const strikeY = Math.round(svgH / 2);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${textW}" height="${svgH}" viewBox="0 0 ${textW} ${svgH}" style="display: inline-block; vertical-align: middle; overflow: visible;">
    <text x="${textW / 2}" y="${textY}" text-anchor="middle" font-family="ContractDoran, Doran, sans-serif" font-size="${fontSize}" fill="${textColor}">${text}</text>
    <line x1="${padX - 2}" y1="${strikeY}" x2="${textW - padX + 2}" y2="${strikeY}" stroke="${strikeColor}" stroke-width="${strikeWidth}" />
  </svg>`;
}


/** Format inclusion text and rental wording when the contract has free rental. */
export function formatFreeRentalTermText(
  text: string,
  inclusionParts: string[],
  freeRental: boolean
): { normalizedText: string; inclusionText: string } {
  const hasRentalLabel = /تكلفة\s+ال[إا]يجار/.test(text);
  const inclusionText = freeRental && !hasRentalLabel
    ? `الإيجار مجاني، ${inclusionParts.join(' و')}`
    : inclusionParts.join(' و');
  const normalizedText = freeRental && hasRentalLabel
    ? text.replace(/تكلفة\s+ال[إا]يجار/g, 'التكلفة (الإيجار مجاني)')
    : text;
  return { normalizedText, inclusionText };
}

// Replace variables in term content
export function replaceVariables(
  text: string, 
  contractData: ContractData,
  contractDetails: any,
  currencyInfo: any,
  billboardsCount: number,
  paymentsHtml: string
): string {
  // نص الخصم - إذا لم يكن موجوداً نتركه فارغاً
  const discountText = contractDetails.discount || '';
  
  // ✅ بناء نص شامل الطباعة والتركيب
  const installationEnabled = contractDetails.installationEnabled !== false;
  const printCostEnabled = contractDetails.printCostEnabled === true;
  const freeRental = contractDetails.freeRental === true;
  
  const inclusionParts: string[] = [];
  if (installationEnabled) {
    inclusionParts.push('شامل التركيب');
  } else {
    inclusionParts.push('غير شامل التركيب');
  }
  if (printCostEnabled) {
    inclusionParts.push('شامل الطباعة');
  } else {
    inclusionParts.push('غير شامل الطباعة');
  }
  const { normalizedText, inclusionText } = formatFreeRentalTermText(text, inclusionParts, freeRental);
  
  const days = contractData.durationDays || contractDetails.durationDays;
  let res = replaceDurationVariable(normalizedText, contractData.duration, days)
    .replace(/{startDate}/g, contractData.startDate)
    .replace(/{endDate}/g, contractData.endDate)
    .replace(/{customerName}/g, contractData.customerName)
    .replace(/{contractNumber}/g, contractData.contractNumber)
    .replace(/{totalAmount}/g, contractDetails.finalTotal)
    .replace(/{currency}/g, currencyInfo.writtenName)
    .replace(/{billboardsCount}/g, String(billboardsCount))
    .replace(/{discount}/g, discountText)
    .replace(/{inclusionText}/g, inclusionText) // استبدال متغير شامل/غير شامل
    // NOTE: paymentsHtml may contain <br> etc. We keep it as-is for wrapping,
    // but it MUST be escaped at render time inside SVG text.
    .replace(/{payments}/g, paymentsHtml);

  if (discountText && !text.includes('{discount}') && text.includes('{totalAmount}')) {
    res = res.replace(contractDetails.finalTotal, `${contractDetails.finalTotal} (${discountText})`);
  }

  return res.replace(/\s{2,}/g, ' ')
    .replace(/\.\s*\./g, '.')
    .trim();
}

function contractHijriDateY(date: PageSectionSettings['date']): number {
  return date.y + (date.fontSize || 42) * 1.3;
}

function contractHeaderDividerY(settings: PageSectionSettings): number {
  const { header, date } = settings;
  const headerBottom = header.visible ? header.y + header.fontSize / 2 : 0;
  const bottom = Math.max(
    headerBottom,
    date.visible ? contractHijriDateY(date) + (date.fontSize || 42) / 2 : 0,
  );
  return Math.max(600, bottom + 24);
}

// ===== BUILD FIRST PAGE SVG (Contract Terms) - متطابق تماماً مع المعاينة في ContractTermsSettings =====
function buildFirstPageOverlay(options: UnifiedPrintOptions, dividerY?: number): string {
  const { settings, contractData, terms, contractDetails, currencyInfo, billboards, paymentsHtml } = options;
  const adType = settings.adType;
  const adTypeY = adType && dividerY !== undefined
    ? Math.max(adType.y, dividerY + 16 + adType.fontSize / 2)
    : adType?.y;
  const { left: termsLeft, width: termsWidth } = contractTermsHorizontalLayout(settings.termsStartX, settings.termsWidth, DESIGN_W);
  const lineHeight = settings.termsLineHeight || 65;
  const spacing = settings.termsSpacing ?? 40;
  const goldLineSettings = settings.termsGoldLine || { visible: true, heightPercent: 30, color: '#D4AF37' };
  const goldColor = goldLineSettings.color || '#D4AF37';
  const highlightHeight = Math.min(28, Math.max(0, goldLineSettings.heightPercent ?? 30));
  const labelBand = (label: string, x: number, y: number, size: number) => {
    if (goldLineSettings.visible === false || !highlightHeight) return '';
    const width = measureTextWidthPx(label, size, 'ContractDoran, Doran, sans-serif', 700);
    return `<rect x="${x - width}" y="${y + size * .32}" width="${width}" height="${size * highlightHeight / 110}" rx="1.5" fill="${goldColor}" opacity=".58" />`;
  };
  const contentBottom = 2860;
  const termsTop = Math.min(settings.termsStartY, contentBottom - 1);
  const availableHeight = contentBottom - termsTop;
  const scale = 'var(--contract-terms-scale, 1)';
  const termParagraphs = terms.filter(term => term.is_active).map(term => {
    const fontSize = term.font_size || 42;
    const goldHighlight = goldLineSettings.visible !== false
      ? `<span style="position:absolute;left:0;right:0;bottom:12%;height:${highlightHeight}%;opacity:.45;background-color:${goldColor};background-image:url('${solidFillDataUri(goldColor)}');background-size:100% 100%;z-index:-1;border-radius:2px;-webkit-print-color-adjust:exact;print-color-adjust:exact;"></span>`
      : '';
    const content = replaceVariables(term.term_content, contractData, contractDetails, currencyInfo, billboards.length, paymentsHtml);
    const titleSpan = `<span style="position:relative;display:inline-block;z-index:1;margin-left:calc(6px * ${scale});">${goldHighlight}<span style="font-weight:700;padding:0 calc(4px * ${scale});">${escapeHtmlText(term.term_title)}:</span></span>`;
    return `<div class="contract-term-paragraph" style="margin:0;padding:0;text-align:justify;text-align-last:right;text-justify:inter-word;letter-spacing:0;word-spacing:0;overflow-wrap:anywhere;font-size:calc(${fontSize}px * ${scale});line-height:calc(${lineHeight}px * ${scale});font-weight:400;">${titleSpan}<span style="white-space:pre-line;">${escapeHtmlText(content)}</span></div>`;
  }).join('');
  let termsHtml = `<div lang="ar" dir="rtl" data-contract-terms-height="${availableHeight}"
    style="display:grid;grid-template-columns:minmax(0,1fr);row-gap:calc(${spacing}px * ${scale});font-family:ContractDoran,Doran,'Noto Sans Arabic',sans-serif;color:#000;">${termParagraphs}</div>`;
  if (typeof document !== 'undefined' && document.body && termParagraphs) {
    const host = document.createElement('div');
    host.style.cssText = `position:fixed;left:-100000px;top:0;width:${termsWidth}px;visibility:hidden;`;
    host.innerHTML = termsHtml;
    document.body.appendChild(host);
    try {
      fitContractTerms(host);
      termsHtml = host.innerHTML;
    } finally {
      host.remove();
    }
  }
  
  // SVG overlay - نفس بنية المعاينة تماماً بدون تغييرات ديناميكية
  return `
    <svg 
      class="overlay-svg" 
      viewBox="0 0 ${DESIGN_W} ${DESIGN_H}" 
      preserveAspectRatio="xMidYMid slice" 
      xmlns="http://www.w3.org/2000/svg" 
      style="position: absolute; inset: 0; width: 100%; height: 100%; z-index: 10;"
    >
      <!-- العنوان الرئيسي - نفس المعاينة -->
      ${settings.header.visible ? `
        <text class="contract-header-doran" 
          x="${settings.header.x}" 
          y="${settings.header.y}" 
          font-family="Doran, sans-serif"
          font-weight="500" 
          font-size="${settings.header.fontSize}" 
          fill="#000" 
          text-anchor="${settings.header.textAlign || 'middle'}"
          dominant-baseline="middle"
        >${escapeSvgText(
          contractData.isOffer
            ? `عرض السعر رقم: ${contractData.contractNumber}${contractData.yearlyCode ? ` (\u2066${contractData.yearlyCode}\u2069)` : ''} — صالح لمدة 24 ساعة`
            : `${contractDocumentHeading(contractData.contractNumber, contractData.amendmentNumber)}${contractData.yearlyCode ? ` (${contractData.yearlyCode})` : ''} سنة ${contractData.year}`
        )}</text>
      ` : ''}
      
      <!-- التاريخ - نفس المعاينة -->
      ${settings.date.visible ? `
        <text class="contract-header-doran" 
          x="${settings.date.x}" 
          y="${settings.date.y}" 
          font-family="Doran, sans-serif"
          font-weight="500" 
          font-size="${settings.date.fontSize}" 
          fill="#000" 
          text-anchor="middle"
          dominant-baseline="middle"
        >التاريخ: ${escapeSvgText(contractData.startDate)}</text>
        <text class="contract-header-doran" 
          x="${settings.date.x}" 
          y="${contractHijriDateY(settings.date)}"
          font-family="Doran, sans-serif"
          font-weight="500" 
          font-size="${settings.date.fontSize}" 
          fill="#000" 
          text-anchor="middle"
          dominant-baseline="middle"
        >الموافق: ${(() => { try { const rawDate = contractData.rawStartDate || contractData.startDate; const d = rawDate ? new Date(rawDate) : new Date(); if (isNaN(d.getTime())) { const now = new Date(); const f = new Intl.DateTimeFormat('ar-SA-u-nu-latn', { calendar: 'islamic-umalqura', year: 'numeric', month: 'long', day: 'numeric', timeZone: 'Africa/Tripoli' }).format(now); return f.includes('هـ') ? f : f + ' هـ'; } const f = new Intl.DateTimeFormat('ar-SA-u-nu-latn', { calendar: 'islamic-umalqura', year: 'numeric', month: 'long', day: 'numeric', timeZone: 'Africa/Tripoli' }).format(d); return f.includes('هـ') ? f : f + ' هـ'; } catch { return ''; } })()}</text>
      ` : ''}
      
       <!-- نوع الإعلان - متطابق مع المعاينة في ContractTermsSettings -->
       ${settings.adType?.visible ? `
         ${labelBand('نوع الإعلان:', settings.adType.x, adTypeY!, settings.adType.fontSize)}
         <text 
           x="${settings.adType.x}" 
           y="${adTypeY}"
           font-family="ContractDoran, Doran, sans-serif"
           font-weight="bold" 
           font-size="${settings.adType.fontSize}" 
           fill="#1a1a2e" 
           text-anchor="start"
           dominant-baseline="middle"
           direction="rtl"
           style="unicode-bidi: plaintext;"
         >نوع الإعلان: ${escapeSvgText(contractData.adType || 'غير محدد')}</text>
       ` : ''}
       
       <!-- الطرف الأول - نفس المعاينة (fontSize + 4 للعنوان) -->
       ${settings.firstParty.visible ? `
         <g>
           ${labelBand('الطرف الأول:', settings.firstParty.x + (settings.firstParty.textAlign === 'start' ? 1 : settings.firstParty.textAlign === 'middle' ? .5 : 0) * measureTextWidthPx(`الطرف الأول: ${[settings.firstPartyData.companyName, settings.firstPartyData.address].filter(Boolean).join('، ')}`, settings.firstParty.fontSize + 4, 'ContractDoran, Doran, sans-serif', 700), settings.firstParty.y, settings.firstParty.fontSize + 4)}
           <text 
             x="${settings.firstParty.x}" 
             y="${settings.firstParty.y}" 
             font-family="ContractDoran, Doran, sans-serif"
             font-weight="bold" 
             font-size="${settings.firstParty.fontSize + 4}" 
             fill="#000" 
             text-anchor="${settings.firstParty.textAlign || 'end'}"
             dominant-baseline="middle"
           >الطرف الأول: ${escapeSvgText([settings.firstPartyData.companyName, settings.firstPartyData.address].filter(Boolean).join('، '))}</text>
           <text 
             x="${settings.firstParty.x}" 
             y="${settings.firstParty.y + (settings.firstParty.lineSpacing || 50)}" 
             font-family="ContractDoran, Doran, sans-serif"
             font-size="${settings.firstParty.fontSize}" 
             fill="#000" 
             text-anchor="${settings.firstParty.textAlign || 'end'}"
             dominant-baseline="middle"
           >${escapeSvgText(settings.firstPartyData.representative)}</text>
         </g>
       ` : ''}
       
        <!-- الطرف الثاني - اسم الشركة -->
        ${settings.secondParty.visible ? `
          <g>
             ${labelBand('الطرف الثاني:', settings.secondParty.x, settings.secondParty.y, settings.secondParty.fontSize)}
             <text 
               x="${settings.secondParty.x}" 
               y="${settings.secondParty.y}" 
               font-family="ContractDoran, Doran, sans-serif"
               font-weight="bold" 
               font-size="${settings.secondParty.fontSize}" 
               fill="#000" 
               text-anchor="start"
               dominant-baseline="middle"
               direction="rtl"
               style="unicode-bidi: plaintext;"
             >الطرف الثاني: ${toMixedDirectionSvgSpans(rtlSafe(contractData.customerCompany || contractData.customerName))}</text>
           </g>
        ` : ''}
        
        <!-- الطرف الثاني - اسم الزبون والهاتف -->
        ${settings.secondPartyCustomer?.visible ? `
          <g>
            <text 
              x="${settings.secondPartyCustomer.x}" 
              y="${settings.secondPartyCustomer.y}" 
              font-family="ContractDoran, Doran, sans-serif"
              font-size="${settings.secondPartyCustomer.fontSize}" 
              fill="#000" 
              text-anchor="start"
              dominant-baseline="middle"
              direction="rtl"
              style="unicode-bidi: plaintext;"
            >${escapeSvgText('يمثلها السيد ')}${toMixedDirectionSvgSpans(rtlSafe(contractData.customerName))}${escapeSvgText(' - هاتف: ')}${toMixedDirectionSvgSpans(rtlSafe(contractData.customerPhone || 'غير محدد'))}${settings.secondPartyCustomer?.suffixText ? escapeSvgText(` ${settings.secondPartyCustomer.suffixText}`) : ''}</text>
          </g>
        ` : ''}
      
    </svg>
    <div class="contract-terms-area" style="position:absolute;z-index:10;left:${termsLeft}px;top:${termsTop}px;width:${termsWidth}px;height:${availableHeight}px;overflow:hidden;">
      ${termsHtml}
    </div>
  `;
  
}

// ===== BUILD TABLE PAGE HTML (متطابق مع المعاينة في ContractTermsSettings) =====
function buildTablePageHTML(
  billboards: BillboardPrintData[],
  settings: PageSectionSettings,
  tableBgUrl: string,
  pageIndex: number,
  qrDataUrls: Map<string, string>,
  renderTarget: 'preview' | 'pdf' = 'preview',
  stationeryHeading = '',
  firstRowIndex = 0,
): string {
  const tblSettings = settings.tableSettings;
  const tableTerm = settings.tableTerm;
  const visibleColumns = tblSettings.columns.filter(col => col.visible);
  const borderWidthPx = Math.max((tblSettings.borderWidth ?? 1) * 0.6, 0.5);
  
  // تحويل mm إلى design px - نفس المعاينة بالضبط (rowHeight * 3.779)
  const topPositionPx = Math.max(760, tblSettings.topPosition * MM_TO_DESIGN_PX);
  const rowHeightPx = (tblSettings.rowHeight || 12) * MM_TO_DESIGN_PX;
  const headerRowHeightPx = (tblSettings.headerRowHeight || 14) * MM_TO_DESIGN_PX;
  const cellPaddingPx = tblSettings.cellPadding || 2;
  
  // Table term header (first page only)
  let tableTermHtml = '';
  if (pageIndex === 0 && tableTerm?.visible !== false) {
    const { html: tableTermMarkup, height: termWrapHeight } = buildTableTermInlineHtml(
      tableTerm as NonNullable<PageSectionSettings['tableTerm']>,
      renderTarget
    );
    
    tableTermHtml = `
      <div class="table-term-title-wrap" style="
        text-align: center;
        margin: 0 0 ${tableTerm?.marginBottom ?? 8}px 0;
        padding: 0;
        font-family: 'ContractDoran', 'Doran', sans-serif;
        direction: rtl;
        position: relative;
        left: ${tableTerm?.positionX ?? 0}px;
        top: ${(tableTerm?.positionY ?? 0) - 18}px;
        height: ${termWrapHeight}px;
        overflow: visible;
        line-height: normal;
        white-space: nowrap;
      ">
        ${tableTermMarkup}
      </div>
    `;
  }
  
  // Header row - نفس المعاينة بالضبط
  const headerCells = visibleColumns.map(col => {
    // نفس المعاينة تماماً (ContractTermsSettings): الألوان كما هي في الإعدادات
    const isHighlighted = (tblSettings.highlightedColumns || ['index']).includes(col.key);
    const headerBg = isHighlighted
      ? (tblSettings.highlightedColumnBgColor || '#1a1a2e')
      : (tblSettings.headerBgColor || '#ffffff');
    const headerFg = isHighlighted
      ? (tblSettings.highlightedColumnTextColor || '#ffffff')
      : (tblSettings.headerTextColor || (isColorLight(headerBg) ? '#000000' : '#ffffff'));
    
    // نفس المعاينة: fontSize بدون ضرب، استخدام solidFillDataUri لضمان طباعة الألوان
    return `
      <th style="
        width: ${col.width}%;
        padding: ${(col.padding ?? (cellPaddingPx || 2))}px;
        border: ${borderWidthPx}px solid ${tblSettings.borderColor || '#000000'};
        font-size: ${(col.headerFontSize || tblSettings.headerFontSize || 11)}px;
        font-weight: ${tblSettings.headerFontWeight || 'bold'};
        text-align: ${tblSettings.headerTextAlign || 'center'};
        vertical-align: middle;
        line-height: ${(col.lineHeight ?? 1.3)};
        overflow: hidden;
        position: relative;
        background-color: ${headerBg};
        color: ${headerFg};
      ">
        <img src="${solidFillDataUri(headerBg)}" alt="" aria-hidden="true" style="
          position: absolute;
          inset: 0;
          width: 100%;
          height: 100%;
          object-fit: cover;
          z-index: 0;
          pointer-events: none;
        " />
        <span style="position: relative; z-index: 1; color: ${headerFg}; font-weight: bold;">${col.label}</span>
      </th>
    `;
  }).join('');
  
  // Data rows - نفس المعاينة بالضبط
  // المعاينة تستخدم: idx % 2 === 1 ? alternateRowColor : white
  // أي الصف الأول (idx=0) أبيض، الصف الثاني (idx=1) متناوب...
  const dataRows = billboards.map((row, rowIndex) => {
    const globalIndex = firstRowIndex + rowIndex;
    const rowBgColor = rowIndex % 2 === 1 ? tblSettings.alternateRowColor : 'white';
    
    const cells = visibleColumns.map(col => {
      const isHighlighted = (tblSettings.highlightedColumns || ['index']).includes(col.key);
      // المعاينة: cellBg = isHighlighted ? highlightedColor : undefined (لا تضع backgroundColor للخلايا العادية)
      const cellBg = isHighlighted ? (tblSettings.highlightedColumnBgColor || '#1a1a2e') : undefined;
      const cellTextColor = isHighlighted ? (tblSettings.highlightedColumnTextColor || '#ffffff') : (tblSettings.cellTextColor || '#000000');
      
      // نفس المعاينة: rowHeightPx - 6 للصور
      const imgHeightPx = rowHeightPx - 6;
      const qrSizePx = rowHeightPx - 8;
      
      let cellContent = '';
      const noPadding = col.key === 'image' || col.key === 'location';
      
      switch (col.key) {
        case 'index':
          cellContent = String(globalIndex + 1);
          break;
        case 'code': {
          const codeVal = row.code || row.id || '';
          if (row.isReplacement) {
            cellContent = `
              <div style="display:flex; flex-direction:column; align-items:center; justify-content:center; gap:2px; line-height:1.2;">
                <span style="display:inline-block; background:#1d4ed8; color:#ffffff; font-size:0.85em; font-weight:bold; padding:1px 5px; border-radius:3px;">بديلة</span>
                <span>${codeVal}</span>
              </div>
            `;
          } else if (row.isPaused) {
            cellContent = `
              <div style="display:flex; flex-direction:column; align-items:center; justify-content:center; gap:2px; line-height:1.2;">
                <span style="display:inline-block; background:#dc2626; color:#ffffff; font-size:0.85em; font-weight:bold; padding:1px 5px; border-radius:3px;">موقوفة</span>
                <span style="text-decoration:line-through; opacity:0.85;">${codeVal}</span>
              </div>
            `;
          } else {
            cellContent = codeVal;
          }
          break;
        }
        case 'image':
          // استخدام الصورة الافتراضية إذا لم تكن هناك صورة
          const fallbackSettings: FallbackSettings = settings.fallbackSettings || DEFAULT_FALLBACK_SETTINGS;
          const imageToUse = row.image || (fallbackSettings.useDefaultImage ? fallbackSettings.defaultImageUrl : null);
          
          if (imageToUse) {
            cellContent = `<img src="${imageToUse}" alt="" onerror="this.style.display='none'" style="
              height: ${imgHeightPx}px;
              max-height: ${imgHeightPx}px;
              width: auto;
              max-width: 100%;
              object-fit: contain; max-width: 100%;
              display: block;
              margin: 0 auto;
            " />`;
          }
          break;
        case 'billboardName': {
          const nameVal = row.billboardName || '';
          if (row.isReplacement) {
            cellContent = renderReplacementLabel(nameVal, row.replacedBillboardName);
          } else if (row.isPaused) {
            cellContent = `
              <div style="display:flex; flex-direction:column; align-items:center; justify-content:center; gap:2px; line-height:1.2;">
                <span style="display:inline-block; background:#dc2626; color:#ffffff; font-size:0.85em; font-weight:bold; padding:1px 6px; border-radius:3px;">موقوفة</span>
                <span style="text-decoration:line-through; opacity:0.85;">${nameVal}</span>
              </div>
            `;
          } else {
            cellContent = nameVal;
          }
          break;
        }
        case 'municipality':
          cellContent = row.municipality || '';
          break;
        case 'district':
          cellContent = row.district || '';
          break;
        case 'name':
          cellContent = row.landmark || '';
          break;
        case 'size':
          cellContent = row.size || '';
          break;
        case 'faces':
          // Convert face count to Arabic text
          const getFaceCountText = (facesCount: any): string => {
            switch (String(facesCount)) {
              case '1': return 'وجه واحد';
              case '2': return 'وجهين';
              case '3': return 'ثلاثة أوجه';
              case '4': return 'أربعة أوجه';
              default: return facesCount || '';
            }
          };
          cellContent = getFaceCountText(row.faces);
          break;
        case 'price':
          // إعدادات عرض التخفيض
          const discountSettings: DiscountDisplaySettings = settings.discountDisplay || DEFAULT_DISCOUNT_DISPLAY;
          
          // ✅ FIX: إظهار الخصم إذا كان هناك خصم فعلي (hasDiscount && originalPrice)
          // حتى لو كان enabled=false في الإعدادات، نعرض الخصم إذا وجد
          const hasOriginal = !!(row.hasDiscount && row.originalPrice);
          const hasPrePause = !!(row.prePausePrice && row.prePausePrice !== row.price && row.prePausePrice !== row.originalPrice);
          if (hasOriginal || hasPrePause) {
            const originalPriceSvg = hasOriginal ? buildOriginalPriceInlineSvg(row.originalPrice!, discountSettings) : '';
            const prePausePriceSvg = hasPrePause ? buildOriginalPriceInlineSvg(row.prePausePrice!, discountSettings) : '';
            cellContent = `
              <div class="original-price-wrap" style="display: flex; flex-direction: column; align-items: center; justify-content: center; line-height: 1; gap: 0; padding: 0; margin: 0;">
                ${hasOriginal ? `<span style="display: block; line-height: 0; margin: 0; padding: 0;">${originalPriceSvg}</span>` : ''}
                ${hasPrePause ? `<span style="display: block; line-height: 0; margin: 0; padding: 0;">${prePausePriceSvg}</span>` : ''}
                <span style="
                  display: block;
                  text-align: center;
                  font-size: ${discountSettings.discountedPriceFontSize || 24}px;
                  color: ${discountSettings.discountedPriceColor || '#000000'};
                  font-weight: bold;
                  line-height: 1.05;
                  margin: 0;
                  padding: 0;
                ">${row.price || ''}</span>
              </div>
            `;
          } else {
            cellContent = row.price || '';
          }
          break;
        case 'endDate': {
          const formattedEndDate = formatLongArabicDate(row.rent_end_date || '');
          const formattedReplacementStartDate = formatLongArabicDate(row.replacementStartDate || '');
          if (row.isReplacement && row.replacementStartDate) {
            cellContent = `
              <div style="display:flex; flex-direction:column; align-items:center; gap:1px;">
                <span style="font-size:0.85em;">من ${formattedReplacementStartDate || row.replacementStartDate}</span>
                <span>إلى ${formattedEndDate || row.rent_end_date || ''}</span>
              </div>
            `;
          } else {
            cellContent = `
              <div style="font-weight: ${row.isEndDateCustom ? 'bold' : 'normal'};">
                ${formattedEndDate || row.rent_end_date || ''}
              </div>
              ${row.isEndDateCustom ? `
                <div style="
                  font-size: 16px;
                  color: #b8860b;
                  background: #fdfbf7;
                  border: 1px solid #e6d3a5;
                  padding: 2px 6px;
                  border-radius: 4px;
                  display: inline-block;
                  margin-top: 4px;
                  font-weight: bold;
                  font-family: 'ContractDoran', 'Doran', 'Tajawal', sans-serif;
                  line-height: 1;
                  white-space: nowrap;
                ">
                  تاريخ مخصص
                </div>
              ` : ''}
            `;
          }
          break;
        }
        case 'durationDays':
          cellContent = row.duration_days || '';
          break;
        case 'location':
          // استخدام رابط قوقل ماب الافتراضي إذا لم يكن هناك رابط
          const fallbackSettingsQR: FallbackSettings = settings.fallbackSettings || DEFAULT_FALLBACK_SETTINGS;
          const gpsLinkToUse = row.gpsLink || (fallbackSettingsQR.useDefaultQR ? fallbackSettingsQR.defaultGoogleMapsUrl : null);
          
          if (gpsLinkToUse) {
            const qrUrl = qrDataUrls.get(gpsLinkToUse);
            if (qrUrl) {
              cellContent = `<a href="${gpsLinkToUse}" target="_blank" rel="noopener" style="display:block;">
                <img src="${qrUrl}" alt="QR" style="width:${qrSizePx}px; height:${qrSizePx}px; object-fit:contain; display:block; margin:0 auto;" />
              </a>`;
            }
          }
          break;
        default:
          cellContent = '';
      }
      
      // نفس المعاينة: استخدام solidFillDataUri للأعمدة المميزة فقط
      const bgImageHtml = isHighlighted && cellBg ? `
        <img src="${solidFillDataUri(cellBg)}" alt="" aria-hidden="true" style="
          position: absolute;
          inset: 0;
          width: 100%;
          height: 100%;
          object-fit: cover;
          z-index: 0;
          pointer-events: none;
        " />
      ` : '';
      
      const colPadding = col.padding ?? cellPaddingPx;
      const lineHeight = col.lineHeight ?? 1.3;

      return `
        <td style="
          border: ${borderWidthPx}px solid ${tblSettings.borderColor};
          padding: ${noPadding ? 0 : colPadding}px;
          text-align: ${col.textAlign || tblSettings.cellTextAlign || 'center'};
          font-size: ${(col.fontSize || tblSettings.fontSize || 10)}px;
          font-family: 'ContractDoran', 'Doran', sans-serif; font-variant-numeric: tabular-nums;
          font-weight: ${tblSettings.fontWeight || 'normal'};
          background-color: ${cellBg || rowBgColor};
          color: ${cellTextColor};
          vertical-align: middle;
          line-height: ${lineHeight};
          white-space: normal;
          word-break: normal; overflow-wrap: anywhere;
          overflow: hidden;
          ${cellBg ? 'position: relative;' : ''}
        ">
          ${bgImageHtml}
          <div style="position: relative; z-index: 1; line-height: ${lineHeight}; white-space: normal; word-break: normal; overflow-wrap: anywhere;">${cellContent}</div>
        </td>
      `;
    }).join('');
    
    return `<tr style="break-inside:avoid;page-break-inside:avoid;min-height: ${rowHeightPx}px; height: auto; background-color: ${rowBgColor};">${cells}</tr>`;
  }).join('');
  
  const tableLeftMargin = (100 - (tblSettings.tableWidth || 90)) / 2;
  
  return `
    <div class="contract-preview-container" style="
      position: relative;
      width: ${DESIGN_W}px;
      height: ${DESIGN_H}px;
      overflow: hidden;
      background: white;
    ">
      ${tableBgUrl ? `<img src="${tableBgUrl}" alt="خلفية جدول اللوحات" style="
        position: absolute;
        top: 0;
        left: 0;
        width: ${DESIGN_W}px;
        height: ${DESIGN_H}px;
        object-fit: cover;
        z-index: 1;
      " onerror="console.warn('Failed to load table background')" />` : ''}
      ${stationeryHeading}
      
      <div class="contract-table-content" style="
        position: absolute;
        top: ${topPositionPx}px;
        left: ${tableLeftMargin}%;
        width: ${tblSettings.tableWidth || 90}%;
        z-index: 20;
      ">
        ${tableTermHtml}
        
        <table dir="rtl" style="
          width: 100%;
          border-collapse: collapse;
          border-spacing: 0;
          font-size: ${tblSettings.fontSize}px;
          font-family: 'ContractDoran', 'Doran', 'Noto Sans Arabic', Arial, sans-serif;
          table-layout: fixed;
        ">
          <colgroup>
            ${visibleColumns.map(col => `<col style="width: ${col.width}%;" />`).join('')}
          </colgroup>
          <thead style="display:table-header-group;">
            <tr style="break-inside:avoid;page-break-inside:avoid;height: ${headerRowHeightPx}px;">
              ${headerCells}
            </tr>
          </thead>
          <tbody>
            ${dataRows}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

// ===== MAIN PRINT FUNCTION =====
export async function generateUnifiedPrintHTML(options: UnifiedPrintOptions): Promise<string> {
  const { contractData, billboards, templateBgUrl, noStampBgUrl, tableBgUrl, noStampTableBgUrl, letterhead, renderTarget = 'preview' } = options;
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const originalSettings = options.settings;
  const configuredParty = originalSettings.firstPartyData;
  const configuredCompany = (configuredParty?.companyName || '').trim();
  const isGoldenKnight = !!letterhead && isGoldenKnightLetterhead(letterhead);
  const sameContractCompany = !!letterhead && (configuredCompany === letterhead.name.trim() || (!configuredCompany && isGoldenKnight));
  const brandColor = normalizeTemplateColor(letterhead?.brand_color);
  const secondaryColor = normalizeTemplateColor(letterhead?.secondary_color, '#191919');
  const settings: PageSectionSettings = letterhead ? {
    ...originalSettings,
    firstPartyData: {
      companyName: letterhead.name,
      address: letterhead.addresses.find(address => address.trim()) || '',
      representative: [letterhead.signer_name, letterhead.signer_title].filter(Boolean).join('، ')
        || (sameContractCompany ? configuredParty?.representative || '' : ''),
    },
    tableSettings: {
      ...originalSettings.tableSettings,
      headerBgColor: secondaryColor,
      headerTextColor: isColorLight(secondaryColor) !== isColorLight(brandColor)
        ? brandColor : isColorLight(secondaryColor) ? '#171717' : '#ffffff',
      highlightedColumnBgColor: brandColor,
      highlightedColumnTextColor: isColorLight(brandColor) ? '#171717' : '#ffffff',
    },
    ...(originalSettings.termsGoldLine
      ? { termsGoldLine: { ...originalSettings.termsGoldLine, color: brandColor } } : {}),
  } : originalSettings;

  await ensureTermFontsLoaded();
  const svgAssets = async (url?: string | null) => url && renderTarget === 'pdf' ? embedAssetForPdf(url) : url || '';
  const [embeddedBgUrl, embeddedTableBgUrl, logo, watermark, stamp, signature] = await Promise.all([
    letterhead ? '' : rasterizeSvgToDataUrl(noStampBgUrl || templateBgUrl),
    letterhead ? '' : rasterizeSvgToDataUrl(noStampTableBgUrl || tableBgUrl),
    letterhead ? svgAssets(letterhead.logo_url) : '',
    letterhead && letterhead.show_watermark && !isGoldenKnight ? svgAssets(letterhead.watermark_url) : '',
    options.showCompanyStamp !== false ? svgAssets(letterhead?.stamp_url) : '',
    options.showCompanySignature !== false ? svgAssets(letterhead?.signature_url) : '',
  ]);
  const branding = letterhead
    ? renderContractLetterhead({ ...letterhead, logo_url: logo, watermark_url: watermark }, origin, DESIGN_W, DESIGN_H)
    : undefined;
  const companyStamp = companyStampPosition(settings.companyStamp);
  const showCompanyStamp = companyStamp.visible && !!stamp;


  const rowsPerPage = settings.tableSettings.maxRows || 12;
  
  // Generate QR codes for all billboards
  const qrDataUrls = new Map<string, string>();
  const qrFg = settings.tableSettings.qrForegroundColor || '#000000';
  const qrBg = settings.tableSettings.qrBackgroundColor || '#ffffff';
  const fallbackSettings: FallbackSettings = settings.fallbackSettings || DEFAULT_FALLBACK_SETTINGS;
  
  for (const billboard of billboards) {
    // استخدام رابط GPS الموجود أو الرابط الافتراضي
    const gpsLink = billboard.gpsLink || (fallbackSettings.useDefaultQR ? fallbackSettings.defaultGoogleMapsUrl : null);
    if (gpsLink && !qrDataUrls.has(gpsLink)) {
      const qrUrl = await generateQRDataUrl(gpsLink, qrFg, qrBg, 150);
      qrDataUrls.set(gpsLink, qrUrl);
    }
  }
  
  // Build first page
  const firstPageDividerY = branding ? contractHeaderDividerY(settings) : undefined;
  const firstPageOverlay = buildFirstPageOverlay({ ...options, settings }, firstPageDividerY);
  const { bankAccounts } = !letterhead || sameContractCompany ? await fetchInvoiceExtras() : { bankAccounts: [] };
  const customHeading = options.documentLabels?.heading?.trim();
  const headingLines = customHeading ? customHeading.split(/\n+/).slice(0, 2)
    : contractData.isOffer ? ['عــــرض', 'ســــعــر'] : contractData.amendmentNumber
      ? ['ملحق عقد', 'مساحة إعلانية'] : ['عقد استئجار', 'مساحة إعلانية'];
  const useOfferHeading = contractData.isOffer && !customHeading;
  const stationeryHeading = settings.header.visible ? `<h2 class="contract-stationery-heading${useOfferHeading ? ' contract-stationery-heading--offer' : ''}" dir="rtl" style="--heading-accent:${brandColor}">
    ${headingLines.map(line => `<span>${escapeSvgText(line)}</span>`).join('')}
  </h2>` : '';
  const contractPageHtml = `
    <div class="contract-preview-container" style="
      position: relative;
      width: ${DESIGN_W}px;
      height: ${DESIGN_H}px;
      overflow: hidden;
      background: white;
    ">
      ${embeddedBgUrl ? `<img src="${embeddedBgUrl}" alt="قالب العقد" crossorigin="anonymous" referrerpolicy="no-referrer" style="
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        object-fit: cover;
        z-index: 0;
        display: block;
      " />` : ''}
      ${stationeryHeading}
      ${firstPageOverlay}

      ${renderContractBankAccount(bankAccounts)}
    </div>
  `;
  
  const signingTop = 3038;
  const tablePages: string[] = [];
  const probe = typeof document !== 'undefined' && billboards.length ? document.createElement('div') : null;
  if (probe) {
    probe.style.cssText = 'position:fixed;left:-100000px;top:0;visibility:hidden;pointer-events:none;';
    document.body.appendChild(probe);
  }
  try {
    for (let start = 0; start < billboards.length;) {
      const batch = billboards.slice(start, start + Math.max(1, Math.floor(rowsPerPage)));
      const render = (rows: BillboardPrintData[]) => buildTablePageHTML(rows, settings, embeddedTableBgUrl,
        tablePages.length, qrDataUrls, renderTarget, stationeryHeading, start);
      let html = render(batch);
      let count = batch.length;
      if (probe) {
        probe.innerHTML = html;
        const content = probe.querySelector<HTMLElement>('.contract-table-content')!;
        const rows = Array.from(content.querySelectorAll('tbody > tr'));
        const limit = content.parentElement!.getBoundingClientRect().top + signingTop - 60;
        const overflow = rows.findIndex(row => row.getBoundingClientRect().bottom > limit);
        if (overflow > 0) {
          count = overflow;
          html = render(batch.slice(0, count));
        } else if (overflow === 0) {
          count = 1;
          probe.innerHTML = render(batch.slice(0, 1));
          const single = probe.querySelector<HTMLElement>('.contract-table-content')!;
          single.style.top = Math.min(single.offsetTop, 760) + 'px';
          const scale = Math.min(1, (signingTop - 60 - single.offsetTop) / single.offsetHeight);
          single.style.transformOrigin = 'top center';
          single.style.transform = 'scale(' + scale + ')';
          html = probe.innerHTML;
        }
      }
      tablePages.push(html);
      start += count;
    }
  } finally {
    probe?.remove();
  }
  const signingHeight = 330;
  const signatureWidth = 315;
  const signatureHeight = 140;
  const signatureBaseline = signingTop + signingHeight / 2 + 44;
  const signingSeed = [contractData.contractNumber, contractData.yearlyCode, contractData.amendmentNumber].join('|');
  const companyMark = correspondenceSigningPlacement(`${signingSeed}|company`);
  const customerMark = correspondenceSigningPlacement(`${signingSeed}|customer`);
  const stampSizeMm = 25;
  const stampWidth = stampSizeMm * DESIGN_W / A4_WIDTH_MM;
  const stampPosition = (centerX: number, mark: typeof companyMark) => {
    const x = Math.round(centerX + mark.stampDx / 2 - stampWidth / 2);
    const y = Math.round(signingTop + (signingHeight - stampWidth) / 2 + (mark.stampDy - 2) / 2);
    return { x, y, width: stampWidth, rotation: (mark.stampRot * .29).toFixed(1) };
  };
  const companySeal = stampPosition(1744, companyMark);
  const customerStampPosition = stampPosition(486, customerMark);
  const customerStamp = renderCustomerStamp(contractData.customerStamp, contractData.isOffer, customerStampPosition);
  const signatureX = companySeal.x + 56 - signatureWidth;
  const firstPartyLabel = options.documentLabels?.firstParty?.trim() || 'الطرف الأول';
  const secondPartyLabel = options.documentLabels?.secondParty?.trim() || 'الطرف الثاني';
  const pageSeals = `<div class="contract-page-stamps" style="position:absolute;inset:0;pointer-events:none;z-index:30;">
    <div class="contract-signing" dir="rtl" style="top:${signingTop}px;height:${signingHeight}px;">
      <div data-contract-party="first"><strong>${escapeSvgText(firstPartyLabel)}</strong></div>
      <div data-contract-party="second"><strong>${escapeSvgText(secondPartyLabel)}</strong></div>
    </div>
    ${showCompanyStamp ? `<img class="contract-stamp-ink" data-company-stamp="true" data-contract-ink data-stamp-mm="${stampSizeMm}" src="${escapeSvgText(stamp)}" alt="ختم الشركة" style="position:absolute;left:${companySeal.x}px;top:${companySeal.y}px;width:${companySeal.width}px;height:${companySeal.width}px;object-fit:contain;transform:rotate(${companySeal.rotation}deg);" />` : ''}
    ${customerStamp ? `<svg class="contract-stamp-ink" data-contract-ink data-stamp-mm="${stampSizeMm}" viewBox="0 0 ${DESIGN_W} ${DESIGN_H}" style="position:absolute;inset:0;width:100%;height:100%;"><g transform="rotate(${customerStampPosition.rotation} ${customerStampPosition.x + customerStampPosition.width / 2} ${customerStampPosition.y + customerStampPosition.width / 2})">${customerStamp}</g></svg>` : ''}
    ${signature ? `<img class="contract-signature-ink" data-company-signature="true" data-contract-ink src="${escapeSvgText(signature)}" alt="توقيع الشركة" style="position:absolute;left:${signatureX + Math.round(companyMark.sigDx)}px;top:${signatureBaseline - signatureHeight + 18 + Math.round(companyMark.sigDy * 4)}px;width:${signatureWidth}px;height:${signatureHeight}px;object-fit:contain;object-position:right bottom;transform:rotate(${companyMark.sigRot.toFixed(1)}deg);" />` : ''}
  </div>`;
  const amendmentPages = options.printAllAmendments
    ? buildFormalAmendmentPages(options.amendmentHistory || [], embeddedTableBgUrl, contractData.contractNumber, options.currencyInfo.symbol, { includeSigningFields: false })
    : buildAmendmentHistoryPages(options.amendmentHistory || [], embeddedTableBgUrl, contractData.contractNumber);
  const designedPages = `<div class="print-page contract-first-page">${contractPageHtml}</div>`
    + tablePages.map((page, idx) => `<div class="print-page${idx === tablePages.length - 1 ? ' last-table-page' : ''}">${page}</div>`).join('')
    + amendmentPages;
  let pageIndex = 0;
  const stampedPages = designedPages.replace(/<div class="contract-preview-container"[^>]*>/g, opening => {
    const isFirstPage = pageIndex++ === 0;
    return opening + (branding?.renderPage(isFirstPage, firstPageDividerY) || '') + pageSeals;
  });

  // Collect styles from page
  const stylesHtml = typeof document !== 'undefined' 
    ? Array.from(document.querySelectorAll('style, link[rel="stylesheet"]'))
        .map((n) => (n as HTMLElement).outerHTML)
        .join('\n')
    : '';
  
  // تحويل A4 إلى px - استخدام قيمة ثابتة مضروبة في 1.5 كما طلب المستخدم
  const a4WidthPx = (210 / 25.4) * 96;
  const printScale = a4WidthPx / DESIGN_W;
  
  // ✅ حساب عدد اللوحات لكل مقاس
  const sizeCounts: Record<string, number> = {};
  billboards.forEach(b => {
    const size = b.size || 'غير محدد';
    sizeCounts[size] = (sizeCounts[size] || 0) + 1;
  });
  // ✅ استبدال x بـ × (علامة الضرب العربية) لتجنب مشاكل اتجاه النص
  // واستخدام LRI/PDI لعزل الأرقام والمقاسات
  const LRI = '\u2066'; // Left-to-Right Isolate
  const PDI = '\u2069'; // Pop Directional Isolate
  const sizesSummary = Object.entries(sizeCounts)
    .map(([size, count]) => `${LRI}${count} ${size.replace(/x/gi, '×')}${PDI}`)
    .join(' + ');
  
  // ✅ بناء العنوان مع الكود السنوي وتفاصيل المقاسات
  const yearlyCodePart = contractData.yearlyCode ? ` ${LRI}(${contractData.yearlyCode})${PDI}` : '';
  const documentTitle = contractData.amendmentNumber ? contractDocumentHeading(contractData.contractNumber, contractData.amendmentNumber) : `${contractData.isOffer ? 'عرض سعر' : 'عقد'} ${LRI}#${contractData.contractNumber}${PDI}`;
  const titleText = `${documentTitle}${yearlyCodePart} • ${contractData.adType || 'غير محدد'} • ${contractData.customerName} • ${sizesSummary || `${contractData.billboardsCount || 1} لوحة`} • ${contractData.currencyName || ''}`;
  
  return `
    <!DOCTYPE html>
    <html dir="ltr">
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <base href="${origin}/" />
      <title>${escapeSvgText(titleText)}</title>
      ${stylesHtml}
      ${branding?.head || ''}
      <style>
        :root { --print-scale: ${printScale}; }
        .contract-stationery-heading {
          position:absolute; z-index:5; top:252px; right:145px; width:545px; margin:0;
          display:flex; flex-direction:column; align-items:center; gap:18px;
          font-family:'ContractDoran','Doran',sans-serif; text-align:center;
          color:#171717; font-size:80px; font-weight:700; line-height:1.32;
        }
        .contract-stationery-heading span {
          position:relative; isolation:isolate; white-space:nowrap;
        }
        .contract-stationery-heading span::after {
          content:''; position:absolute; left:0; right:0; bottom:.13em;
          height:.11em; background:var(--heading-accent); z-index:-1;
        }
        .contract-stationery-heading--offer {
          width:680px; top:278px; gap:4px; font-size:96px; line-height:1.23;
        }
        .contract-stationery-heading--offer span::after {
          bottom:.06em; background:#d7b451; border-radius:2px;
        }
        .contract-signing {
          position:absolute; left:166px; right:161px;
          display:grid; grid-template-columns:repeat(2, minmax(0, 1fr));
          border:4px solid #292628; border-radius:0 0 60px 60px; color:#171717;
        }
        .contract-signing > div {
          display:flex; align-items:start; padding:20px 65px 0 0;
          font-size:39px; font-weight:700; line-height:1.45;
        }
        .contract-signing [data-contract-party="second"] { padding-right:95px; }
        .contract-signing strong { max-width:290px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
        .contract-stamp-ink { mix-blend-mode:multiply; opacity:.92; }
        .contract-signature-ink { mix-blend-mode:multiply; filter:contrast(1.5) saturate(1.2); transform-origin:center bottom; }

        /* ===== منع Chrome من إضافة --print-scale داخلي ===== */
        @page { 
          size: A4 portrait; 
          margin: 0 !important; 
        }
        
        html, body { 
          width: 210mm !important; 
          max-width: 210mm !important;
          height: auto !important; 
          margin: 0 !important; 
          padding: 0 !important; 
          background: white !important;
          overflow-x: hidden !important;
        }
        
        /* قفل صارم لجميع العناصر */
        *, *::before, *::after { 
          box-sizing: border-box !important;
          -webkit-print-color-adjust: exact !important; 
          print-color-adjust: exact !important; 
          color-adjust: exact !important; 
        }

        @import url('https://fonts.googleapis.com/css2?family=Tajawal:wght@400;500;700&family=Noto+Sans+Arabic:wght@400;700;900&family=Manrope:wght@400;600;700&display=swap');

        @font-face {
          font-family: 'Doran';
          src: url('${origin}/Doran-Regular.otf') format('opentype');
          font-weight: 400;
          font-style: normal;
          font-display: swap;
        }
        @font-face {
          font-family: 'Doran';
          src: url('${origin}/Doran-Bold.otf') format('opentype');
          font-weight: 700;
          font-style: normal;
          font-display: swap;
        }
        @font-face {
          font-family: 'Manrope';
          src: url('${origin}/Manrope-Regular.otf') format('opentype');
          font-weight: 400;
          font-style: normal;
          font-display: swap;
        }
        @font-face {
          font-family: 'Manrope';
          src: url('${origin}/Manrope-Bold.otf') format('opentype');
          font-weight: 700;
          font-style: normal;
          font-display: swap;
        }

        @font-face {
          font-family: 'Doran';
          src: url('${origin}/Doran-ExtraBold.otf') format('opentype');
          font-weight: 800;
          font-style: normal;
          font-display: swap;
        }

        body { font-family: 'ContractDoran', 'Doran', 'Tajawal', sans-serif; direction: ltr; }

/* Contract text uses Doran; digits use Manrope, including mixed Arabic text. */
@font-face { font-family: 'ContractDoran'; src: url('${origin}/Doran-Regular.otf') format('opentype'); font-weight: 400; font-style: normal; font-display: swap; }
@font-face { font-family: 'ContractDoran'; src: url('${origin}/Manrope-Regular.otf') format('opentype'); font-weight: 400; font-style: normal; font-display: swap; unicode-range: U+0030-0039; }
@font-face { font-family: 'ContractDoran'; src: url('${origin}/Doran-Medium.otf') format('opentype'); font-weight: 500; font-style: normal; font-display: swap; }
@font-face { font-family: 'ContractDoran'; src: url('${origin}/Manrope-Medium.otf') format('opentype'); font-weight: 500; font-style: normal; font-display: swap; unicode-range: U+0030-0039; }
@font-face { font-family: 'ContractDoran'; src: url('${origin}/Doran-Bold.otf') format('opentype'); font-weight: 600; font-style: normal; font-display: swap; }
@font-face { font-family: 'ContractDoran'; src: url('${origin}/Manrope-Bold.otf') format('opentype'); font-weight: 600; font-style: normal; font-display: swap; unicode-range: U+0030-0039; }
@font-face { font-family: 'ContractDoran'; src: url('${origin}/Doran-Bold.otf') format('opentype'); font-weight: 700; font-style: normal; font-display: swap; }
@font-face { font-family: 'ContractDoran'; src: url('${origin}/Manrope-Bold.otf') format('opentype'); font-weight: 700; font-style: normal; font-display: swap; unicode-range: U+0030-0039; }
@font-face { font-family: 'ContractDoran'; src: url('${origin}/Doran-ExtraBold.otf') format('opentype'); font-weight: 800; font-style: normal; font-display: swap; }
@font-face { font-family: 'ContractDoran'; src: url('${origin}/Manrope-ExtraBold.otf') format('opentype'); font-weight: 800; font-style: normal; font-display: swap; unicode-range: U+0030-0039; }

        .contract-term-paragraph {
          text-align: justify !important;
          text-align-last: right !important;
          font-weight: 400 !important;
          letter-spacing: 0 !important;
          word-spacing: 0 !important;
        }
        /* Keep imported application styles from changing contract typography. */
        .contract-preview-container,
        .contract-preview-container :is(div, span, h2, table, th, td, text) {
          font-family: 'ContractDoran', 'Doran', sans-serif !important;
        }
        @font-face {
          font-family: 'Doran';
          src: url('${origin}/Doran-Medium.otf') format('opentype');
          font-weight: 500;
          font-style: normal;
          font-display: swap;
        }
        .contract-preview-container .contract-header-doran {
          font-family: 'Doran', sans-serif !important;
          font-weight: 500;
        }
        .contract-preview-container .contract-account-number {
          font-family: 'Manrope', sans-serif !important;
        }


        /* صفحة طباعة A4 فعلية، لتفادي تجزئة العنصر إلى أكثر من صفحة */
        .print-page {
          width: 210mm !important;
          max-width: 210mm !important;
          min-width: 210mm !important;
          height: 297mm !important;
          max-height: 297mm !important;
          min-height: 297mm !important;
          position: relative;
          overflow: hidden !important;
          direction: ltr;
          page-break-after: always;
          page-break-inside: avoid;
          box-sizing: border-box !important;
          background: white;
        }

        .print-page:last-child {
          page-break-after: avoid !important;
        }
        
        /* منع أي overflow يسبب صفحة بيضاء إضافية */
        body::after {
          content: none !important;
          display: none !important;
        }

        /* نطبع نفس تصميم المعاينة (2480×3508) لكن نُصغّره ليلائم A4 */
        .print-page .contract-preview-container {
          position: absolute !important;
          left: 0 !important;
          top: 0 !important;
          right: auto !important;
          width: ${DESIGN_W}px !important;
          height: ${DESIGN_H}px !important;
          max-width: ${DESIGN_W}px !important;
          max-height: ${DESIGN_H}px !important;
          /* للشاشة نستخدم transform فقط */
          transform: scale(var(--print-scale)) !important;
          transform-origin: top left !important;
          margin: 0 !important;
          border-radius: 0 !important;
          box-shadow: none !important;
          direction: ltr;
          overflow: visible !important;
        }

        /* منع تحجيم الصور بشكل غير متوقع */
        .contract-preview-container img { 
          max-width: none !important; 
          max-height: 100% !important;
        }
        
        /* قفل الجدول داخل contract-preview-container */
        .contract-preview-container table {
          width: 100% !important;
          max-width: 100% !important;
          table-layout: fixed !important;
          border-collapse: collapse !important;
        }
        
        .contract-preview-container td,
        .contract-preview-container th {
          overflow: hidden !important;
          word-break: break-word !important;
        }
        
        /* للشاشة فقط */
        @media screen {
          .print-page {
            transform-origin: top left;
            margin: 20px auto;
            box-shadow: 0 2px 10px rgba(0,0,0,0.2);
          }
          ${renderTarget === 'preview' ? `
          @supports (transform: scale(calc(100vw / 2480px))) {
            html, body {
              width: 100% !important;
              max-width: 100% !important;
              min-width: 0 !important;
            }
            .print-page {
              width: min(210mm, 100vw) !important;
              min-width: 0 !important;
              height: calc(min(210mm, 100vw) * 297 / 210) !important;
              min-height: 0 !important;
            }
            .print-page .contract-preview-container {
              transform: scale(calc(min(210mm, 100vw) / ${DESIGN_W}px)) !important;
            }
          }` : ''}
        }

        /* ضمان ظهور الألوان والخلفيات في الطباعة */
        .contract-preview-container,
        .contract-preview-container * {
          -webkit-print-color-adjust: exact !important;
          print-color-adjust: exact !important;
          color-adjust: exact !important;
        }

        /* ضمان ظهور خلفيات الجدول */
        table, thead, tbody, tr, th, td {
          -webkit-print-color-adjust: exact !important;
          print-color-adjust: exact !important;
          color-adjust: exact !important;
        }


        @media screen {
          body {
            background: #f0f0f0;
            padding: 20px;
          }
          .print-page {
            background: white;
            margin: 20px auto;
            box-shadow: 0 2px 10px rgba(0,0,0,0.2);
          }
        }

        @media print {
          /* ===== قواعد الطباعة الأساسية ===== */
          html, body { 
            width: 210mm !important; 
            max-width: 210mm !important;
            min-width: 210mm !important;
            height: auto !important; 
            margin: 0 !important; 
            padding: 0 !important;
            background: white !important;
            overflow: visible !important;
          }
          
          .print-page {
            width: 210mm !important;
            max-width: 210mm !important;
            min-width: 210mm !important;
            height: 297mm !important;
            max-height: 297mm !important;
            min-height: 297mm !important;
            margin: 0 !important;
            padding: 0 !important;
            box-shadow: none !important;
            overflow: hidden !important;
            page-break-after: always !important;
            page-break-inside: avoid !important;
          }
          
          .print-page:last-child {
            page-break-after: avoid !important;
            margin-bottom: 0 !important;
            padding-bottom: 0 !important;
          }
          
          /* منع صفحة فارغة بعد آخر صفحة */
          body {
            height: auto !important;
          }
          
          body::after,
          html::after {
            content: none !important;
            display: none !important;
          }
          
          .print-page .contract-preview-container {
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: ${DESIGN_W}px !important;
            height: ${DESIGN_H}px !important;
            max-width: none !important;
            max-height: none !important;
            /* مهم: zoom يغيّر حجم الـ layout ويمنع Chrome من عمل تصغير إضافي عند تعدد الصفحات */
            zoom: var(--print-scale) !important;
            transform: none !important;
            transform-origin: top left !important;
            overflow: visible !important;
          }
          
          /* ===== قفل الجدول لمنع overflow وهمي ===== */
          .contract-preview-container table {
            width: 100% !important;
            max-width: 100% !important;
            table-layout: fixed !important;
            border-collapse: collapse !important;
          }
          
          .contract-preview-container col, 
          .contract-preview-container colgroup {
            max-width: 100% !important;
          }
          
          .contract-preview-container td,
          .contract-preview-container th {
            max-width: 100% !important;
            overflow: hidden !important;
            text-overflow: clip !important;
            word-break: break-word !important;
            overflow-wrap: anywhere !important;
          }
          
          /* ===== منع الصور من كسر الحدود ===== */
          .contract-preview-container td img, 
          .contract-preview-container td svg, 
          .contract-preview-container th img, 
          .contract-preview-container th svg {
            max-width: 100% !important;
            max-height: 100% !important;
            display: block !important;
          }
        }
      </style>
      <link href="https://fonts.googleapis.com/css2?family=Tajawal:wght@400;500;700&display=swap" rel="stylesheet">
    </head>
    <body data-keep-print-colors="true" data-contract-document="true">
      ${stampedPages}
      <script>
        function setDynamicPrintScale() {
          try {
            const probe = document.createElement('div');
            probe.style.width = '210mm';
            probe.style.height = '1mm';
            probe.style.position = 'absolute';
            probe.style.left = '-9999px';
            probe.style.top = '-9999px';
            probe.style.visibility = 'hidden';
            document.body.appendChild(probe);

            const measuredA4WidthPx = probe.getBoundingClientRect().width || probe.offsetWidth;
            document.body.removeChild(probe);

            if (measuredA4WidthPx && measuredA4WidthPx > 0) {
              const dynamicScale = measuredA4WidthPx / ${DESIGN_W};
              document.documentElement.style.setProperty('--print-scale', String(dynamicScale));
            }
          } catch (e) {
            // ignore
          }
        }

        window.addEventListener('load', function () {
          setDynamicPrintScale();

          function waitForCss() {
            const links = Array.from(document.querySelectorAll('link[rel="stylesheet"]'));
            return Promise.all(links.map((l) => new Promise((res) => {
              try {
                if (l.sheet) return res();
                l.addEventListener('load', () => res(), { once: true });
                l.addEventListener('error', () => res(), { once: true });
                setTimeout(() => res(), 1200);
              } catch (e) {
                res();
              }
            })));
          }

          const imgs = Array.from(document.images || []);
          const waitImgs = Promise.all(imgs.map((img) => img.complete ? Promise.resolve() : new Promise((res) => {
            img.onload = () => res();
            img.onerror = () => res();
          })));

          const waitFonts = (document.fonts && document.fonts.ready)
            ? document.fonts.ready.catch(function () { return; })
            : Promise.resolve();

          Promise.all([waitForCss(), waitImgs, waitFonts]).then(function () {
            setTimeout(function () { window.print(); }, 200);
          });
        });
      </script>
      <script>
        (function () {
          var fit = function () { (${fitContractTerms.toString()})(document); };
          fit();
          if (document.fonts) document.fonts.ready.then(fit);
          window.addEventListener('load', fit);
          window.addEventListener('beforeprint', fit);
        })();
      </script>
    </body>
    </html>
  `;
}

// ===== OPEN PRINT WINDOW =====
export async function openUnifiedPrintWindow(htmlContent: string, title?: string): Promise<void> {
  const { showPrintPreview } = await import('@/components/print/PrintPreviewDialog');
  showPrintPreview(htmlContent, title || 'طباعة العقد');
}
