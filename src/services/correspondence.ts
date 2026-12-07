import { supabase } from '@/integrations/supabase/client';
import frameSvg from '@/assets/letterhead/letterhead-frame.svg?raw';
import logoSvg from '@/assets/letterhead/letterhead-logo.svg?raw';
import watermarkSvg from '@/assets/letterhead/letterhead-watermark.svg?raw';
import goldenKnightCorner from '@/assets/letterhead/golden-knight-contract-corner.svg?inline';
import goldenKnightLogo from '@/assets/letterhead/golden-knight-contract-logo.svg?inline';
import { isClassicTemplate, normalizeTemplateColor, templateFooterBand, templateFrameSvg } from '@/services/letterheadTemplates';

export type LetterDatePosition = 'header' | 'below' | 'footer';
export type LetterDateOrder = 'dmy' | 'ymd';

export const normalizeDatePosition = (v: unknown): LetterDatePosition => (v === 'footer' ? 'footer' : v === 'below' ? 'below' : 'header');
export const normalizeDateOrder = (v: unknown): LetterDateOrder => (v === 'ymd' ? 'ymd' : 'dmy');

export interface LetterheadCompany {
  id: string;
  name: string;
  name_en?: string | null;
  logo_url?: string | null;
  stamp_url?: string | null;
  signature_url?: string | null;
  watermark_url?: string | null;
  watermark_opacity?: number | null;
  commercial_register?: string | null;
  addresses: string[];
  phones: string[];
  email?: string | null;
  /** قالب الترويسة (يُحفظ في system_settings بمفتاح letterhead_template:<id>) */
  template?: string | null;
  /** اللون الثاني للقالب (بدلاً من الداكن الافتراضي) */
  secondary_color?: string | null;
  logo_side?: 'left' | 'right';
  /** موضع التاريخ: في الترويسة العلوية، تحت السجل والإشاري، أو أسفل الرسالة */
  date_position?: LetterDatePosition;
  /** ترتيب التاريخ: يوم/شهر/سنة أو سنة/شهر/يوم */
  date_order?: LetterDateOrder;
  /** رقم الترخيص (يظهر تحت السجل التجاري) */
  license_number?: string | null;
  /** إظهار السجل التجاري / رقم الترخيص في الرأس (افتراضياً نعم إن وُجدت القيمة) */
  show_register?: boolean;
  show_license?: boolean;
  /** إظهار اسم الشركة (والاسم الإنجليزي) أسفل الشعار في قوالب الترويسة */
  show_company_name?: boolean;
  /** خط اسم الشركة أسفل الشعار (إن تُرك فارغاً يُستخدم خط الكتابة) */
  company_name_font?: string | null;
  /** حجم خط اسم الشركة بالنقطة pt (إن تُرك فارغاً يُستخدم الحجم التلقائي) */
  company_name_size?: number | null;
  brand_color: string;
  font_family: string;
  /** خط الأرقام (إن تُرك فارغاً يُستخدم خط الكتابة) */
  number_font?: string | null;
  signer_name?: string | null;
  signer_title?: string | null;
  reference_prefix: string;
  show_watermark: boolean;
  is_default: boolean;
}

export type LetterCategory = 'letter' | 'proposal' | 'contract';

export interface Letter {
  id?: string;
  company_id: string;
  reference_number: string;
  letter_date: string;
  recipient?: string | null;
  greeting?: string | null;
  subject?: string | null;
  body: string;
  closing?: string | null;
  signer_name?: string | null;
  signer_title?: string | null;
  with_stamp?: boolean;
  with_signature?: boolean;
  /** letter = مراسلة، report = تقرير دوري */
  kind?: 'letter' | 'report';
  /** تصنيف المراسلة في الواجهة: خطاب رسمي / عرض أو اتفاقية / عقد */
  category?: LetterCategory;
  report_period?: string | null;
  period_start?: string | null;
  period_end?: string | null;
  /** تاريخ الأرشفة (null = نشطة) */
  archived_at?: string | null;
  created_at?: string;
}

/** full = الورقة كاملة، background = الترويسة فقط (لطباعة أوراق جاهزة)، text = الكتابة فقط فوق ورق مطبوع مسبقاً */
export type LetterPrintMode = 'full' | 'background' | 'text';
export const PRINT_MODE_LABELS: Record<LetterPrintMode, string> = { full: 'الورقة كاملة', background: 'الخلفية فقط', text: 'الكتابة فقط' };

/** خطوط مناسبة للأرقام */
export const NUMBER_FONTS = ['Roboto', 'Inter', 'Lato', 'Montserrat', 'Poppins', 'Open Sans', 'Source Sans 3', 'Oswald', 'Roboto Mono', 'Tajawal', 'Cairo', 'Almarai'];
export const LETTER_FONTS = ['Tajawal', 'Cairo', 'Almarai', 'Amiri', 'Scheherazade New', 'Noto Kufi Arabic', 'IBM Plex Sans Arabic', 'Readex Pro', 'Changa', 'El Messiri', 'Noto Naskh Arabic', 'Markazi Text', 'Doran'];
/** خطوط غير موجودة في Google Fonts (تعمل إن كانت مثبتة على الجهاز) */
const LOCAL_FONTS = new Set(['Doran']);

export const MISSING_TABLES_MESSAGE = 'جداول المراسلات غير موجودة بعد. طبّق ملف sql/03_correspondence.sql في محرر SQL في سوبابيس ثم أعد تحميل الصفحة.';
export const MISSING_STAMP_COLUMNS = 'لحفظ الختم والتوقيع وشعار الخلفية طبّق ملف sql/04_correspondence_stamp.sql في محرر SQL في سوبابيس.';
const isMissing = (e: any) => /letterhead_companies|letters/.test(String(e?.message || '')) && /does not exist|schema cache|not find/i.test(String(e?.message || ''));
const isMissingColumn = (e: any) => /(stamp_url|signature_url|watermark_url|watermark_opacity|number_font|with_stamp|with_signature|kind|report_period|period_start|period_end)/.test(String(e?.message || ''));
const STAMP_COMPANY_COLS = ['stamp_url', 'signature_url', 'watermark_url', 'watermark_opacity', 'number_font'];
const STAMP_LETTER_COLS = ['with_stamp', 'with_signature', 'kind', 'report_period', 'period_start', 'period_end'];
const omit = (o: Record<string, any>, keys: string[]) => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));

export async function loadCompanies(): Promise<LetterheadCompany[]> {
  const { data, error } = await (supabase as any).from('letterhead_companies').select('*').order('is_default', { ascending: false }).order('name');
  if (error) throw new Error(isMissing(error) ? MISSING_TABLES_MESSAGE : error.message);
  const extras = new Map<string, LetterheadExtras>();
  try {
    const { data: rows } = await (supabase as any).from('system_settings').select('setting_key, setting_value').like('setting_key', `${TEMPLATE_KEY}%`);
    for (const r of rows || []) extras.set(String(r.setting_key).slice(TEMPLATE_KEY.length), parseExtras(r.setting_value));
  } catch { /* القالب الكلاسيكي عند تعذّر القراءة */ }
  return (data || []).map((c: any) => ({ ...c, ...(extras.get(c.id) || parseExtras(null)), addresses: c.addresses || [], phones: c.phones || [] }));
}

export const letterheadCompaniesQuery = {
  queryKey: ['letterhead-companies'] as const,
  queryFn: loadCompanies,
};

export function defaultLetterheadCompany(companies: LetterheadCompany[]) {
  return companies.find(company => company.is_default) || companies[0];
}

export function isGoldenKnightLetterhead(company: Pick<LetterheadCompany, 'name' | 'name_en'>) {
  return /الفارس\s+الذهبي|golden\s+knight/i.test(`${company.name} ${company.name_en || ''}`);
}

/** إعدادات الترويسة الإضافية تُحفظ JSON في system_settings (لا تحتاج أعمدة جديدة) */
const TEMPLATE_KEY = 'letterhead_template:';
type LetterheadExtras = Pick<LetterheadCompany, 'template' | 'secondary_color' | 'logo_side' | 'date_position' | 'date_order' | 'license_number' | 'show_register' | 'show_license' | 'show_company_name' | 'company_name_font' | 'company_name_size'>;
const EXTRA_KEYS: (keyof LetterheadExtras)[] = ['template', 'secondary_color', 'logo_side', 'date_position', 'date_order', 'license_number', 'show_register', 'show_license', 'show_company_name', 'company_name_font', 'company_name_size'];
function parseExtras(raw: unknown): LetterheadExtras {
  let v: any = raw;
  if (typeof raw === 'string') { try { v = raw.trim().startsWith('{') ? JSON.parse(raw) : { t: raw }; } catch { v = { t: raw }; } }
  v = v || {};
  const size = Number(v.cns);
  return {
    template: v.t || null,
    secondary_color: v.s || null,
    logo_side: v.logoSide === 'right' ? 'right' : 'left',
    date_position: normalizeDatePosition(v.dp),
    date_order: normalizeDateOrder(v.do),
    license_number: v.ln || null,
    show_register: v.sr !== false,
    show_license: v.sl !== false,
    show_company_name: v.scn !== false,
    company_name_font: v.cnf || null,
    company_name_size: Number.isFinite(size) && size >= 8 && size <= 32 ? size : null,
  };
}

async function upsert(table: string, payload: Record<string, any>, id: string | undefined, fallbackCols: string[]) {
  const run = (p: Record<string, any>) => id
    ? (supabase as any).from(table).update(p).eq('id', id).select('*').single()
    : (supabase as any).from(table).insert(p).select('*').single();
  let { data, error } = await run(payload);
  let warning: string | null = null;
  if (error && isMissingColumn(error)) {
    const hadValues = fallbackCols.some(k => payload[k] != null && payload[k] !== true);
    ({ data, error } = await run(omit(payload, fallbackCols)));
    if (!error && hadValues) warning = MISSING_STAMP_COLUMNS;
  }
  return { data, error, warning };
}

export async function saveCompany(c: Partial<LetterheadCompany>): Promise<LetterheadCompany & { _warning?: string | null }> {
  const { template, secondary_color, logo_side, date_position, date_order, license_number, show_register, show_license, show_company_name, company_name_font, company_name_size, ...rest } = c;
  const payload = { ...rest, updated_at: new Date().toISOString() };
  const { data, error, warning } = await upsert('letterhead_companies', payload, c.id, STAMP_COMPANY_COLS);
  if (error) throw new Error(error.message);
  if (data.is_default) await (supabase as any).from('letterhead_companies').update({ is_default: false }).neq('id', data.id);
  let templateWarning: string | null = null;
  const parsedSize = Number(company_name_size);
  const extras: LetterheadExtras = {
    template: template || 'classic',
    secondary_color: secondary_color || null,
    logo_side: logo_side === 'right' ? 'right' : 'left',
    date_position: normalizeDatePosition(date_position),
    date_order: normalizeDateOrder(date_order),
    license_number: (license_number || '').trim() || null,
    show_register: show_register !== false,
    show_license: show_license !== false,
    show_company_name: show_company_name !== false,
    company_name_font: (company_name_font || '').trim() || null,
    company_name_size: Number.isFinite(parsedSize) && parsedSize >= 8 && parsedSize <= 32 ? parsedSize : null,
  };
  if (EXTRA_KEYS.some(k => c[k] !== undefined)) {
    const value = JSON.stringify({ t: extras.template, s: extras.secondary_color, logoSide: extras.logo_side, dp: extras.date_position, do: extras.date_order, ln: extras.license_number, sr: extras.show_register, sl: extras.show_license, scn: extras.show_company_name, cnf: extras.company_name_font, cns: extras.company_name_size });
    const { error: tErr } = await (supabase as any).from('system_settings').upsert({ setting_key: TEMPLATE_KEY + data.id, setting_value: value }, { onConflict: 'setting_key' });
    if (tErr) templateWarning = `تعذّر حفظ إعدادات قالب المراسلة: ${tErr.message}`;
  }
  return { ...data, ...extras, _warning: warning || templateWarning };
}

const CATEGORY_KEY = 'letter_category:';
const isValidCategory = (v: unknown): v is LetterCategory => v === 'letter' || v === 'proposal' || v === 'contract';

export async function loadLetters(companyId?: string | null): Promise<Letter[]> {
  let q = (supabase as any).from('letters').select('*').order('letter_date', { ascending: false }).order('created_at', { ascending: false }).limit(500);
  if (companyId) q = q.eq('company_id', companyId);
  const { data, error } = await q;
  if (error) throw new Error(isMissing(error) ? MISSING_TABLES_MESSAGE : error.message);
  const categories = new Map<string, LetterCategory>();
  try {
    const { data: rows } = await (supabase as any).from('system_settings').select('setting_key, setting_value').like('setting_key', `${CATEGORY_KEY}%`);
    for (const r of rows || []) {
      const cat = String(r.setting_value || '').trim();
      if (isValidCategory(cat)) categories.set(String(r.setting_key).slice(CATEGORY_KEY.length), cat);
    }
  } catch { /* يتعرف التصنيف تلقائياً من النص عند تعذر قراءة الإعدادات */ }
  return (data || []).map((l: any) => ({ ...l, category: categories.get(l.id) || detectLetterCategory(l) }));
}

/**
 * مراسلة بدون رقم إشاري: يُحفظ رمز داخلي فريد (لقيد التفرّد في قاعدة البيانات) لا يُطبع ولا يُعرض،
 * ولا يدخل في تسلسل الأرقام الإشارية.
 */
export const NO_REFERENCE_PREFIX = 'NOREF-';
export const hasNoReference = (ref: string | null | undefined) => String(ref || '').trim().startsWith(NO_REFERENCE_PREFIX);
export const newNoReference = () => `${NO_REFERENCE_PREFIX}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
/** الرقم الإشاري كما يُعرض للمستخدم */
export const displayReference = (ref: string | null | undefined) => (hasNoReference(ref) ? 'بدون رقم إشاري' : String(ref || ''));

export async function saveLetter(l: Letter): Promise<Letter> {
  const ref = l.reference_number.trim();
  if (!ref) throw new Error('الرقم الإشاري مطلوب — اكتب رقماً أو فعّل «بدون رقم إشاري»');
  const { category, ...rest } = l;
  const payload: Record<string, any> = { ...rest, reference_number: ref, updated_at: new Date().toISOString() };
  delete payload.created_at;
  const { data, error } = await upsert('letters', payload, l.id, STAMP_LETTER_COLS);
  if (error) {
    if (String(error.message).includes('letters_company_reference_unique')) throw new Error(`الرقم الإشاري ${ref} مستخدم سابقاً لهذه الشركة`);
    throw new Error(error.message);
  }
  const resolvedCategory: LetterCategory = isValidCategory(category) ? category : detectLetterCategory(l);
  if (data?.id && (l.kind || 'letter') !== 'report') {
    try {
      await (supabase as any).from('system_settings').upsert(
        { setting_key: CATEGORY_KEY + data.id, setting_value: resolvedCategory },
        { onConflict: 'setting_key' }
      );
    } catch { /* غير حرج إذا تعذر حفظ التصنيف في system_settings */ }
  }
  return { with_stamp: l.with_stamp, with_signature: l.with_signature, kind: l.kind, report_period: l.report_period, period_start: l.period_start, period_end: l.period_end, ...data, category: resolvedCategory };
}

export async function deleteLetter(id: string) {
  const { error } = await (supabase as any).from('letters').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

export const MISSING_ARCHIVE_COLUMN = 'لتفعيل الأرشفة طبّق ملف sql/29_letters_archive.sql في محرر SQL في سوبابيس ثم أعد تحميل الصفحة.';
/** أرشفة (أو استرجاع) مراسلة بدل حذفها نهائياً */
export async function archiveLetter(id: string, archived = true) {
  const { error } = await (supabase as any).from('letters').update({ archived_at: archived ? new Date().toISOString() : null }).eq('id', id);
  if (error) throw new Error(/archived_at/.test(String(error.message)) ? MISSING_ARCHIVE_COLUMN : error.message);
}

/** الرقم الإشاري التالي: البادئة + أكبر رقم مستخدم + 1 (مثل F171 ← F172) */
export function nextReference(prefix: string, letters: Letter[]): string {
  const p = prefix || '';
  let max = 0;
  // البادئة ثم أرقام فقط: «F12» يُحسب لـ F، أما «FR3» (تقارير) فلا يدخل في تسلسل المراسلات
  const re = new RegExp(`^${p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*(\\d+)\\s*$`);
  letters.forEach(l => {
    const m = String(l.reference_number || '').trim().match(re);
    if (m) max = Math.max(max, Number(m[1]));
  });
  return `${p}${max + 1}`;
}

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
/** يلفّ تسلسلات الأرقام (مثل 14/10/2025 أو 091.322.8908) بخط الأرقام */
const nums = (html: string) => html.replace(/[0-9\u0660-\u0669]+(?:[.,/:\-][0-9\u0660-\u0669]+)*/g, m => `<x-n>${m}</x-n>`);
const abs = (url: string | null | undefined, origin: string) => !url ? '' : /^(https?:|data:|blob:)/.test(url) ? url : `${origin}${url.startsWith('/') ? '' : '/'}${url}`;

/** مولّد عشوائي ثابت البذرة (نفس النص ⇒ نفس السلسلة) */
function seededRandom(seed: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}

export function correspondenceSigningPlacement(
  seed: string,
  options?: { hasStamp?: boolean; hasSig?: boolean },
) {
  const hasStamp = options?.hasStamp !== false;
  const hasSig = options?.hasSig !== false;
  const rnd = seededRandom(seed);
  // عند تفعيل التوقيع والختم معاً: التوقيع يميل قليلاً لليسار والختم لليمين نحو متن الصفحة لتراكب واقعي دون خروج عن الهامش
  // وعند إخفاء أحدهما: العنصر المنفرد يتمركز بتوازن تحت الصفة بدل ترك فراغ لعنصر غير ظاهر
  const stampRot = (rnd() < 0.5 ? -1 : 1) * (4 + rnd() * 8);       // 4°–12° يميناً أو يساراً
  const stampDx = hasStamp && hasSig
    ? 16 + rnd() * 14                                              // +16…+30pt يمين التوقيع نحو داخل الصفحة
    : -4 + rnd() * 12;                                             // -4…+8pt متمركز واقعياً تحت الصفة عند إخفاء التوقيع
  const stampDy = rnd() * 3;                                       // 0…+3pt للأسفل فقط
  const sigRot = -3 + rnd() * 4;                                   // -3°…+1° (اليد تميل للأعلى قليلاً)
  const sigDx = hasStamp && hasSig
    ? -(8 + rnd() * 8)                                             // -8…-16pt يبتعد قليلاً يساراً عن الختم
    : -4 + rnd() * 8;                                              // -4…+4pt متمركز على النقاط عند غياب الختم
  const sigDy = (rnd() * 2 - 1) * 1.2;                             // -1.2…+1.2pt
  return { stampRot, stampDx, stampDy, sigRot, sigDx, sigDy };
}

/* ---------- تلوين القالب بلون الشركة ---------- */
type HSL = [number, number, number];
function rgbToHsl(r: number, g: number, b: number): HSL {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
  if (mx === mn) return [0, 0, l];
  const d = mx - mn, s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  const h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}
function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const k = (n: number) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0), f(8), f(4)];
}
function hexToRgb(hex: string): [number, number, number] | null {
  const m = String(hex || '').trim().match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!m) return null;
  const h = m[1].length === 3 ? m[1].split('').map(c => c + c).join('') : m[1];
  return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255) as [number, number, number];
}
const TEMPLATE_GOLD = rgbToHsl(0.834, 0.703, 0.206);
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const recolorCache = new Map<string, string>();
/* أيقونات التذييل (الهاتف/البريد/العنوان) تُفصل عن القالب لتظهر فقط عند وجود بياناتها */
const FOOTER_ICON_START = { phone: 'M 385.859 789.429', email: 'M 384.937 810.066', address: 'M 269.113 802.984' } as const;
type FooterIcon = keyof typeof FOOTER_ICON_START;
/** حدود كل أيقونة في القالب الأصلي (x0, x1, y0, y1 بالنقطة) */
const FOOTER_ICON_BOX: Record<FooterIcon, [number, number, number, number]> = { phone: [378.6, 392.5, 771.7, 791.6], email: [376.8, 394.3, 801.6, 814.9], address: [259.5, 279, 779.3, 805] };
const FOOTER_ICONS = {} as Record<FooterIcon, string>;
const frameBase = (Object.keys(FOOTER_ICON_START) as FooterIcon[]).reduce((svg, k) => {
  const at = svg.indexOf(` d="${FOOTER_ICON_START[k]}`);
  const start = at < 0 ? -1 : svg.lastIndexOf('<path', at);
  const end = start < 0 ? -1 : svg.indexOf('/>', at);
  if (start < 0 || end < 0) { FOOTER_ICONS[k] = ''; return svg; }
  FOOTER_ICONS[k] = svg.slice(start, end + 2);
  return svg.slice(0, start) + svg.slice(end + 2);
}, frameSvg);

/** يستبدل درجات الذهبي في القالب بدرجات لون الشركة مع الحفاظ على التدرّج */
function recolorFrame(brand: string, src: string = frameBase): string {
  const rgb = hexToRgb(brand);
  if (!rgb) return src;
  const key = brand.toLowerCase() + (src === frameBase ? '' : `|${src}`);
  if (recolorCache.has(key)) return recolorCache.get(key)!;
  const [bh, bs, bl] = rgbToHsl(...rgb);
  const [gh, gs, gl] = TEMPLATE_GOLD;
  const out = src.replace(/rgb\(([\d.]+)%,\s*([\d.]+)%,\s*([\d.]+)%\)/g, (all, r, g, b) => {
    const [h, s, l] = rgbToHsl(+r / 100, +g / 100, +b / 100);
    if (s < 0.2) return all; // رمادي/أبيض/أسود يبقى كما هو
    const w = clamp01(s / gs);
    const nh = (bh + (h - gh) + 360) % 360;
    const ns = clamp01(s * (bs / gs));
    const nl = clamp01(l + (bl - gl) * w);
    const [nr, ng, nb] = hslToRgb(nh, ns, nl);
    return `rgb(${(nr * 100).toFixed(2)}%, ${(ng * 100).toFixed(2)}%, ${(nb * 100).toFixed(2)}%)`;
  });
  recolorCache.set(key, out);
  return out;
}

/* ---------- أبعاد القالب (بالنقطة pt، صفحة A4 = 595.28 × 841.89) ---------- */
const PAGE_W = 595.276;
const BODY = { top: 150, side: 28, bottomWithSign: 648, bottomWithStamp: 622, bottomPlain: 748 };
const box = (left: number, right: number, cy: number, h = 18) => `left:${left}pt;width:${right - left}pt;top:${cy - h / 2}pt;height:${h}pt;line-height:${h}pt;`;

export interface RenderOptions {
  mode?: LetterPrintMode;
  /** ترك اليوم والشهر فارغين للكتابة اليدوية مع إبقاء السنة */
  yearOnlyDate?: boolean;
  /** موضع التاريخ: في الترويسة العلوية، تحت السجل والإشاري، أو أسفل الرسالة */
  datePosition?: LetterDatePosition;
  /** ترتيب التاريخ: يوم/شهر/سنة أو سنة/شهر/يوم */
  dateOrder?: LetterDateOrder;
  /** تقارير متعددة الصفحات: يُوزَّع النص على صفحات بنفس الترويسة بدلاً من تصغير الخط */
  paginate?: boolean;
  /** تنسيق مبسّط في النص: «## عنوان»، «- بند»، جداول «| a | b |» */
  markup?: boolean;
  /** إظهار «صفحة X من N» في أسفل كل صفحة حتى لو كانت صفحة واحدة */
  alwaysPageNumbers?: boolean;
  /** إخفاء الرقم الإشاري من الورقة (التقارير الدورية: يكفي التاريخ) */
  hideReference?: boolean;
  /** إخفاء خانة التوقيع (الاسم والصفة والنقاط)؛ الختم وصورة التوقيع يتبعان اختيار المستخدم */
  hideSign?: boolean;
  /** إخفاء سطر الموجَّه إليه (مثل «السادة/ مجلس الإدارة المحترمين») */
  hideRecipient?: boolean;
  /** إخفاء سطر التحية */
  hideGreeting?: boolean;
  /** إخفاء سطر الختام (مثل «وتفضلوا بقبول فائق الاحترام») */
  hideClosing?: boolean;
}

/** تحويل نص منسوخ من إكسل (أعمدة مفصولة بـ Tab) إلى جدول «| a | b |» — يعيد null إن لم يكن جدولاً */
export function tsvToMarkupTable(text: string): string | null {
  const src = String(text || '').replace(/\r\n?/g, '\n').replace(/\n+$/, '');
  if (!src.includes('\t')) return null;
  // تحليل TSV مع دعم الخلايا المقتبسة التي تحتوي أسطراً
  const rows: string[][] = [];
  let row: string[] = [], cell = '', q = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (q) {
      if (ch === '"' && src[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"' && cell === '') q = true;
    else if (ch === '\t') { row.push(cell); cell = ''; }
    else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  row.push(cell); rows.push(row);
  const clean = rows.map(r => r.map(c => c.replace(/\s*\n\s*/g, ' ').replace(/\|/g, '/').trim())).filter(r => r.some(Boolean));
  if (!clean.length) return null;
  const cols = Math.max(...clean.map(r => r.length));
  // حذف الأعمدة الفارغة تماماً في الأطراف
  let from = 0, to = cols - 1;
  while (from < to && clean.every(r => !r[from])) from++;
  while (to > from && clean.every(r => !r[to])) to--;
  return clean.map(r => `| ${Array.from({ length: to - from + 1 }, (_, i) => r[from + i] || '').join(' | ')} |`).join('\n');
}

/** تنظيف Markdown المنسوخ من ChatGPT وغيره (أسوار الكود والرموز المضمّنة) */
export function cleanPastedMarkdown(text: string): string {
  return String(text || '').replace(/\r\n?/g, '\n').split('\n')
    .filter(l => !/^\s*```/.test(l))
    .map(l => l.replace(/`([^`]*)`/g, '$1').replace(/__(.+?)__/g, '**$1**'))
    .join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

export interface PastedLetterParts {
  recipient?: string;
  greeting?: string;
  subject?: string;
  body: string;
  closing?: string;
  signer_name?: string;
  signer_title?: string;
  /** yyyy-mm-dd من سطر «التاريخ:» */
  letter_date?: string;
  /** تصنيف تلقائي للمستند الملصوق */
  category?: LetterCategory;
}

/** بعد normAr (الهمزات ← ا، بدون تنوين) */
const ORDINALS = 'اولا|ثانيا|ثالثا|رابعا|خامسا|سادسا|سابعا|ثامنا|تاسعا|عاشرا|اخيرا';
/** نص السطر بدون رموز التنسيق */
const plainLine = (l: string) => l.replace(/^#{1,6}\s+/, '').replace(/\*\*/g, '').replace(/^[\s>]+/, '').trim();
const normDigits = (s: string) => s.replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x0660));
const normAr = (s: string) => s.replace(/[إأآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[ً-ْـ]/g, '').replace(/\s+/g, ' ').trim();

/** بداية كتلة توقيعات الأطراف في متن العقد ونهايتها، و«||» يفصل بين الأطراف */
export const SIGNATURES_OPEN = ':::توقيعات';
export const SIGNATURES_CLOSE = ':::';
/** فاصل الأطراف داخل كتلة التوقيعات (لا يشبه صف جدول حتى لا يحوّله المحرر إلى جدول فارغ ويحذفه) */
export const SIGNATURES_SEP = '+++';
/** سطر فاصل بين الأطراف: «+++» أو «||» القديم أو بقايا جدول حوّله المحرر */
const isSigSep = (l: string) => l === SIGNATURES_SEP || /^\|/.test(l);
/** يقسم أسطر كتلة التوقيعات إلى أعمدة: عند الفاصل، أو عند كل سطر يبدأ بـ «الطرف …» أو «عن …» */
function splitSignatureColumns(lines: string[]): string[][] {
  const cols: string[][] = [];
  let cur: string[] = [];
  const push = () => { if (cur.length) cols.push(cur); cur = []; };
  for (const raw of lines) {
    const l = raw.trim();
    if (!l) continue;
    if (isSigSep(l)) { push(); continue; }
    const p = plainLine(l);
    if (cur.length && isSignaturePartyLine(p) && (!isSignatureField(p) || /^الطرف/.test(p))) push();
    cur.push(l);
  }
  push();
  return cols;
}
/** سطر يبدأ خانة طرف في التوقيعات: «الطرف الأول»، «الطرف الثاني – المستأجر»، «عن شركة …»، «عن بلدية …»، «الجهة …» */
export const isSignaturePartyLine = (p: string) => p.length <= 80 && /^(الطرف\s+\S+|عن\s+(?!ها[:：])\S+|الجهة\s+\S+|المؤجر|المستأجر|ممثل\s+\S+)/.test(p)
  && !/[:：]\s*\S.{30,}$/.test(p);
const isSignatureField = (p: string) => /^[^:：]{2,25}[:：]/.test(p);
/** كتلة توقيعات من مجموعات الأطراف (أول سطر في كل مجموعة عنوان الطرف) */
export function signatureBlock(groups: string[][]): string {
  return [SIGNATURES_OPEN, ...groups.map(g => g.join('\n')).join(`\n${SIGNATURES_SEP}\n`).split('\n'), SIGNATURES_CLOSE].join('\n');
}
/** أسطر محددة ← مجموعات أطراف (تبدأ مجموعة جديدة عند كل «الطرف …/عن …») */
export function signatureGroups(lines: string[]): string[][] {
  const groups: string[][] = [];
  for (const l of lines) {
    const p = plainLine(l);
    if (!p || p === SIGNATURES_OPEN || p === SIGNATURES_CLOSE || p === SIGNATURES_SEP) continue;
    // «الطرف الأول: شركة …» عنوان طرف، أما «عن: …» ونحوها فحقل
    const party = isSignaturePartyLine(p) && (!isSignatureField(p) || /^الطرف/.test(p));
    if (party || !groups.length) groups.push([`**${p}**`]);
    else groups[groups.length - 1].push(p.replace(/\s*[.…_]{3,}\s*$/, '').trim());
  }
  return groups;
}
/**
 * ذيل توقيعات الأطراف في نص ملصوق: يبدأ بسطر «الطرف …/عن …/المؤجر…»، وكل ما بعده
 * عناوين أطراف أو حقول «الاسم: ……» أو أسطر قصيرة (اسم الجهة)، وفيه حقلان على الأقل.
 */
export function findSignatureSection(lines: string[], from = 0, to = lines.length): { start: number; block: string } | null {
  for (let k = from; k < to; k++) {
    const p = plainLine(lines[k]);
    if (!p || !isSignaturePartyLine(p)) continue;
    const rest = lines.slice(k + 1, to).map(plainLine).filter(Boolean);
    const ok = rest.every(x => isSignaturePartyLine(x) || isSignatureField(x) || (x.length <= 70 && !/[.。]$/.test(x)));
    if (ok && rest.filter(isSignatureField).length >= 2) return { start: k, block: signatureBlock(signatureGroups(lines.slice(k, to))) };
  }
  return null;
}

/** هل المتن يحتوي كتلة توقيعات أطراف (:::توقيعات) */
export const hasSignaturesBlock = (body: string | null | undefined) =>
  String(body || '').split('\n').some(l => l.trim() === SIGNATURES_OPEN);

/** هل المتن عقد (فيه عنوان «# عقد …» أو كتلة توقيعات عقد) */
export const isContractBody = (body: string | null | undefined) => {
  const s = String(body || '');
  if (/^\s*#\s+عقد\s/.test(s)) return true;
  if (!hasSignaturesBlock(s)) return false;
  const hasContractSignals = /(^|\n)\s*(#{1,6}\s+)?(\*\*)?(البند|المادة)\s+(الأول|الثاني|الثالث|1|2)|الطرف\s+(الأول|الثاني)/.test(s);
  const hasProposalTitle = /^\s*#\s*(عرض|مقترح|مذكرة|دراسة|برنامج)(?:\s|$)/.test(s);
  return hasContractSignals && !hasProposalTitle;
};

/** هل المراسلة عرض فني/مالي أو مقترح تعاون أو اتفاقية */
export const isProposalBody = (body: string | null | undefined, subject?: string | null) => {
  const b = String(body || '');
  const sub = String(subject || '').trim();
  if (isContractBody(b)) return false;
  const titleLine = (b.trim().match(/^#\s+(.+)/)?.[1] || '').replace(/\*\*/g, '').trim();
  const proposalStartRe = /^(عرض|مقترح|مذكرة|اتفاقية|دراسة|برنامج)(\s|$)/;
  if (proposalStartRe.test(titleLine) || proposalStartRe.test(sub)) return true;
  if (/(عرض\s+(مقدم|مقدّم|أسعار|فني|تعاون)|البيانات\s+والتكاليف|بنود\s+وآلية\s+التعاون|الاعتماد\s+والتوقيع)/.test(`${sub}\n${b}`)) return true;
  if (hasSignaturesBlock(b)) return true;
  return false;
};

/** استنتاج تصنيف المراسلة (خطاب رسمي / عرض أو اتفاقية / عقد) */
export function detectLetterCategory(l: Pick<Letter, 'subject' | 'body' | 'category'>): LetterCategory {
  if (isValidCategory(l.category)) return l.category;
  if (isContractBody(l.body) || /^\s*(#\s+)?عقد\s/.test(String(l.subject || '').trim())) return 'contract';
  if (isProposalBody(l.body, l.subject)) return 'proposal';
  return 'letter';
}

/**
 * عقد منسوخ (مثل «# عقد إيجار…» ثم «البند الأول…» ثم توقيع الطرفين) ← حقول مراسلة بتنسيق العقد:
 * العنوان يصبح الموضوع وعنواناً في وسط الصفحة، البنود عناوين، والتوقيعات في الذيل تصبح كتلة توقيعات للطرفين.
 * الموجَّه إليه والتحية والختام والموقّع الفردي تُفرَّغ (العقد لا يحتاجها). يعيد null إن لم يكن النص عقداً.
 */
export function splitPastedContract(markup: string): PastedLetterParts | null {
  const lines = String(markup || '').replace(/\r/g, '').split('\n');
  const firstAt = lines.findIndex(l => plainLine(l));
  if (firstAt < 0) return null;
  const title = plainLine(lines[firstAt]);
  const titled = /^عقد\s/.test(title) && title.length <= 120;
  const clauses = lines.filter(l => /^(البند|المادة)\s/.test(plainLine(l))).length;
  const parties = lines.some(l => /^الطرف (الأول|الثاني)/.test(plainLine(l)));
  if (!(titled && (clauses >= 1 || parties)) && !(clauses >= 2 && parties)) return null;

  let end = lines.length;
  while (end > firstAt && !plainLine(lines[end - 1])) end--;
  const sig = findSignatureSection(lines, firstAt + 1, end);
  const signatures = sig?.block || '';
  if (sig) end = sig.start;

  const body = lines.slice(firstAt + 1, end).map(l => {
    const t = l.trim();
    if (!t) return '';
    const p = plainLine(t);
    if (/^#{1,6}\s/.test(t) || (/^\*\*[^*]+\*\*[:：]?$/.test(t) && /^(البند|المادة)\s/.test(p))) return `## ${p}`;
    return t;
  }).join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return {
    subject: title, recipient: '', greeting: '', closing: '', signer_name: '', signer_title: '', category: 'contract',
    body: [`# ${title}`, body, signatures].filter(Boolean).join('\n\n'),
  };
}

/**
 * تقسيم مراسلة كاملة منسوخة (من ChatGPT وغيره) إلى حقولها:
 * يحفظ عنوان المستند (# عرض …)، «إلى…» ← الموجَّه إليه، «الموضوع:» ← الموضوع، «تحية…» ← التحية،
 * «وتفضلوا…» ← الختام، وتوقيعات الأطراف في الذيل ← كتلة توقيعات، مع الحفاظ على مستويات العناوين وتداخل القوائم.
 * يعيد null إن لم يكن النص مراسلة.
 */
export function splitPastedLetter(markup: string, companyNames: string[] = []): PastedLetterParts | null {
  const contract = splitPastedContract(markup);
  if (contract) return contract;
  const lines = String(markup || '').replace(/\r/g, '').split('\n');
  const names = companyNames.filter(Boolean).map(normAr);
  const isCompany = (p: string) => p.length <= 80 && (names.some(n => normAr(p) === n || normAr(p).includes(n)) || /^شركة\s/.test(p));
  const reRecipient = /^(إلى|الى|إلي)\s*[:：]?\s*\S|^(السيد|السادة|الأخ|الأخوة|الإخوة|الأستاذ|حضرة|معالي|سعادة)(\s|\/|$)/;
  const reSubject = /^الموضوع\s*[:：\-–/]\s*/;
  const reGreeting = /^(تحية|السلام عليكم|بعد التحية)/;
  const reClosing = /^(و?تفضلوا|و?تقبلوا|مع (خالص|فائق)|وشكرا|شاكرين|والسلام عليكم|ودمتم)/;
  const reMeta = /^(التاريخ|الرقم الإشاري|الرقم الاشاري|الإشاري|المرجع|الرقم)\s*[:：]/;
  const reDocBanner = /^(عرض|مقترح|مذكرة|اتفاقية|دراسة|برنامج|تقرير|بيان|قرار|إعلان|اعلان)(?:\s|$)/;
  const parts: PastedLetterParts = { body: '' };
  let docTitle = '';

  // الرأس: من الأعلى حتى أول سطر من متن المراسلة
  let i = 0;
  for (; i < lines.length; i++) {
    const rawTrim = lines[i].trim();
    const p = plainLine(lines[i]);
    if (!p) continue;
    // عنوان مستند H1 أعلى العرض/المقترح (# عرض مقدّم من شركة...) يُحفظ ولا يُحذف كاسم شركة مكرر
    if (/^#\s+/.test(rawTrim) && !docTitle && !parts.recipient && !parts.subject && !parts.greeting) {
      if (!isCompany(p) || reDocBanner.test(p)) docTitle = p;
      continue;
    }
    if (reSubject.test(p) && !parts.subject) { parts.subject = p.replace(reSubject, '').trim(); continue; }
    if (reGreeting.test(p) && !parts.greeting) { parts.greeting = p; continue; }
    if (reMeta.test(p)) {
      const d = /^التاريخ/.test(p) && normDigits(p).match(/(\d{1,2})\s*[/\-.]\s*(\d{1,2})\s*[/\-.]\s*(\d{4})/);
      if (d && +d[2] >= 1 && +d[2] <= 12 && +d[1] >= 1 && +d[1] <= 31) parts.letter_date = `${d[3]}-${d[2].padStart(2, '0')}-${d[1].padStart(2, '0')}`;
      continue;
    }
    if (!parts.recipient && !parts.greeting && reRecipient.test(p) && p.length <= 150) { parts.recipient = p; continue; }
    if (!parts.recipient && !parts.subject && !parts.greeting && isCompany(p)) continue;
    break;
  }

  // الذيل: آخر سطر ختام قريب من النهاية
  let end = lines.length;
  while (end > i && !plainLine(lines[end - 1])) end--;
  // توقيعات الأطراف في الذيل («عن شركة …/عن بلدية …» أو «الطرف الأول/الثاني») ← كتلة توقيعات
  const sig = findSignatureSection(lines, i, end);
  if (sig) { end = sig.start; while (end > i && !plainLine(lines[end - 1])) end--; }
  let closeAt = -1;
  for (let k = end - 1, seen = 0; k >= i && seen < 16; k--) {
    const p = plainLine(lines[k]);
    if (!p) continue;
    seen++;
    if (reClosing.test(p) && p.length <= 160) { closeAt = k; break; }
  }
  let attachments = '';
  if (closeAt >= 0) {
    parts.closing = plainLine(lines[closeAt]);
    const after = lines.slice(closeAt + 1, end);
    // «المرفقات:» وما بعدها قائمة مرفقات (تُلحق بآخر المتن)
    const attAt = after.findIndex(l => /^(ال)?مرفقات\s*[:：]?$/.test(plainLine(l)));
    if (attAt >= 0) {
      const items = after.slice(attAt + 1).map(l => l.trim()).filter(Boolean);
      if (items.length) attachments = `## المرفقات\n${items.join('\n')}`;
    }
    const tail = (attAt >= 0 ? after.slice(0, attAt) : after).map(plainLine)
      .filter(p => p && !isCompany(p) && !/^[.…\-_]+$/.test(p) && !/^(التوقيع|الختم|التوقيع والختم)\s*[:：]?[\s.…_\-]*$/.test(p));
    const reTitle = /(مدير|المدير|رئيس|الرئيس|الإدارة|الادارة|مسؤول|المسؤول|نائب|مشرف|المشرف|قسم|إدارة)/;
    const titleAt = tail.findIndex(p => reTitle.test(p));
    if (tail.length >= 2 && titleAt > 0) { parts.signer_name = tail.slice(0, titleAt).join(' ').slice(0, 80); parts.signer_title = tail.slice(titleAt).join(' - ').slice(0, 80); }
    else if (tail.length) parts.signer_title = tail.join(' - ').slice(0, 80);
    end = closeAt;
  }

  if (!parts.subject && !parts.greeting && !parts.closing && !parts.recipient && !(docTitle && sig)) return null;
  if (sig) {
    parts.signer_name = '';
    parts.signer_title = '';
    if (closeAt < 0) parts.closing = '';
  }

  // المتن: الحفاظ على مستويات #/##/### وتداخل القوائم، وتمييز العناوين دون تحويل البنود أو الإجماليات لعناوين
  const reOrdinal = new RegExp(`^(${ORDINALS})\\s*[:：\\-–.]`);
  const bodyLines = lines.slice(i, end).map(l => {
    const indent = l.match(/^(\s*)/)?.[1].replace(/\t/g, '  ') || '';
    const t = l.trim();
    if (!t) return '';
    const p = plainLine(t);
    const hMatch = t.match(/^(#{1,4})\s+/);
    if (hMatch) return `${hMatch[1]} ${p}`;
    if (/^([-•*]|[0-9٠-٩]{1,2}[.)])\s+/.test(t)) return `${indent.length >= 2 ? '   ' : ''}${t}`;
    const isNumberedBold = /^\*\*\s*[0-9٠-٩]{1,2}[.)-]\s+/.test(t);
    const isKeyValueBold = /^\*\*[^*:：]{2,40}[:：]\s*\S/.test(t);
    const fullBold = /^\*\*[^*]+\*\*[:：]?$/.test(t) && !/[.。]\s*\*\*$/.test(t) && !isNumberedBold && !isKeyValueBold;
    if (p.length <= 90 && (reOrdinal.test(normAr(p)) || fullBold)) return `## ${p}`;
    return t;
  });
  const merged = [...(docTitle ? [`# ${docTitle}`, ''] : []), ...bodyLines];
  parts.body = merged.join('\n').concat(attachments ? `\n\n${attachments}` : '', sig ? `\n\n${sig.block}` : '').replace(/\n{3,}/g, '\n\n').trim();
  parts.category = isProposalBody(parts.body, parts.subject) ? 'proposal' : 'letter';
  return parts;
}

/** تحويل HTML المنسوخ (ChatGPT / إكسل / Word / Google Sheets) إلى التنسيق المبسّط مع الحفاظ على العناوين والقوائم المتداخلة والجداول */
export function htmlToMarkup(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('style,script,meta,title,link').forEach(e => e.remove());
  const out: string[] = [];
  const inline = (n: Node): string => {
    if (n.nodeType === 3) return (n.textContent || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ');
    if (n.nodeType !== 1) return '';
    const el = n as HTMLElement;
    if (el.tagName === 'BR') return '\n';
    const inner = Array.from(el.childNodes).map(inline).join('');
    if (/^(B|STRONG)$/.test(el.tagName) && inner.trim()) return `**${inner.trim()}**`;
    if (/^(I|EM)$/.test(el.tagName) && inner.trim()) return `*${inner.trim()}*`;
    return inner;
  };
  const oneLine = (el: Element) => inline(el).replace(/\s*\n\s*/g, ' ').trim();
  const cellText = (el: Element) => oneLine(el).replace(/\*\*/g, '').replace(/\|/g, '/');
  const walkList = (listEl: Element, ordered: boolean, depth = 0) => {
    let idx = Math.max(1, Number(listEl.getAttribute('start') || 1) || 1);
    const pad = depth > 0 ? '   '.repeat(depth) : '';
    Array.from(listEl.children).filter(c => c.tagName === 'LI').forEach(li => {
      const nested: Element[] = [];
      let text = '';
      li.childNodes.forEach(ch => {
        if (ch.nodeType === 1 && /^(UL|OL)$/.test((ch as Element).tagName)) nested.push(ch as Element);
        else text += inline(ch);
      });
      const clean = text.replace(/\s*\n\s*/g, ' ').trim();
      if (clean) out.push(`${pad}${ordered ? `${idx++}.` : '-'} ${clean}`);
      else if (ordered) idx++;
      nested.forEach(nl => walkList(nl, nl.tagName === 'OL', depth + 1));
    });
    if (depth === 0) out.push('');
  };
  const BLOCK = /^(P|DIV|H[1-6]|UL|OL|TABLE|BLOCKQUOTE|PRE|SECTION|ARTICLE|HEADER|FOOTER|MAIN|HR|GOOGLE-SHEETS-HTML-ORIGIN)$/;
  const walk = (parent: Node) => {
    let buf = '';
    const flush = () => { const t = buf.split('\n').map(x => x.trim()).join('\n').trim(); if (t) out.push(t, ''); buf = ''; };
    parent.childNodes.forEach(n => {
      const el = n as HTMLElement;
      if (n.nodeType !== 1 || !BLOCK.test(el.tagName)) { buf += inline(n); return; }
      flush();
      const tag = el.tagName;
      if (tag === 'TABLE') {
        const rows = Array.from(el.querySelectorAll('tr')).filter(tr => tr.closest('table') === el)
          .map(tr => Array.from(tr.children).filter(c => /^T[HD]$/.test(c.tagName)).map(cellText)).filter(r => r.some(Boolean));
        const cols = Math.max(0, ...rows.map(r => r.length));
        if (rows.length) out.push(...rows.map(r => `| ${Array.from({ length: cols }, (_, i) => r[i] || '').join(' | ')} |`), '');
      } else if (/^H([1-6])$/.test(tag)) {
        const lvl = Math.min(4, Number(tag[1]));
        const t = oneLine(el).replace(/\*\*/g, '');
        if (t) out.push(`${'#'.repeat(lvl)} ${t}`, '');
      } else if (tag === 'UL' || tag === 'OL') {
        walkList(el, tag === 'OL', 0);
      } else if (tag === 'BLOCKQUOTE') {
        const t = oneLine(el);
        if (t) out.push(`> ${t}`, '');
      } else if (tag !== 'HR') walk(el);
    });
    flush();
  };
  walk(doc.body);
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** رقم/مبلغ في خانة جدول (يُوسَّط في الطباعة ويُجمع في صف الإجمالي) */
export const parseCellNumber = (c: string): number | null => {
  const s = String(c || '').replace(/\*\*/g, '').replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x0660)).replace(/٫/g, '.').replace(/[,٬\s]/g, '').replace(/(د\.?ل|LYD|دينار)$/i, '');
  return /^-?\d+(\.\d+)?%?$/.test(s) ? Number(s.replace('%', '')) : null;
};
const isNumericCell = (c: string) => parseCellNumber(c) !== null;
/** «الإجمالي» / «المجموع» وما يبدأ بهما (مثل «الإجمالي العام للوحات المعتمدة») */
export const isTotalLabel = (c: string) => /^(\*\*)?\s*(الإجمالي|الاجمالي|إجمالي|اجمالي|المجموع)(\s[^|]{0,60})?\s*[:：]?\s*(\*\*)?$/.test(c.trim());

export type ImageAlign = 'center' | 'right' | 'left';
export interface LetterImageBlock { url: string; caption: string; width: number; align: ImageAlign }

/** يحلل سطر صورة بصيغة «![وصف|75|center](url)» — يعيد null إن لم يكن سطر صورة */
export function parseImageLine(line: string): LetterImageBlock | null {
  const m = String(line || '').trim().match(/^!\[([^\]]*)\]\((.+)\)$/);
  if (!m) return null;
  const url = m[2].trim().replace(/%29/g, ')');
  if (!url) return null;
  const parts = m[1].split('|').map(x => x.trim());
  let align: ImageAlign = 'center';
  let width = 75;
  if (parts.length > 1 && /^(center|right|left)$/i.test(parts[parts.length - 1])) align = parts.pop()!.toLowerCase() as ImageAlign;
  if (parts.length > 1 && /^\d{1,3}$/.test(parts[parts.length - 1])) {
    const w = parseInt(parts.pop()!, 10);
    if (w >= 10 && w <= 100) width = w;
  }
  return { url, caption: parts.join(' - ').trim(), width, align };
}

/** يحوّل بيانات الصورة إلى سطر نصي يُحفظ داخل متن المراسلة */
export function serializeImageLine(img: { url: string; caption?: string; width?: number; align?: ImageAlign }): string {
  const cap = String(img.caption || '').replace(/\s*\n\s*/g, ' ').replace(/[|\]\[]/g, '/').trim();
  const w = Math.max(10, Math.min(100, Math.round(Number(img.width) || 75)));
  const a: ImageAlign = img.align === 'right' || img.align === 'left' ? img.align : 'center';
  const meta = a !== 'center' ? `|${w}|${a}` : w !== 75 ? `|${w}` : '';
  return `![${cap}${meta}](${String(img.url || '').trim().replace(/\)/g, '%29')})`;
}

/** تحويل النص المبسّط إلى كتل HTML (عناوين/فقرات/قوائم/اقتباس/جداول/صور/توقيعات) */
export function renderMarkup(text: string, origin = '', sign: { stamp?: string; signature?: string; companyName?: string } = {}): string {
  const lines = String(text || '').replace(/\r/g, '').split('\n');
  const out: string[] = [];
  let para: string[] = [], quote: string[] = [], list: string[] = [], olist: string[] = [], table: string[][] = [];
  let listSub = false;
  /** رقم أول بند في القائمة المرقّمة الحالية (حتى لا يعود الترقيم إلى 1 بعد نقاط فرعية) */
  let olStart = 1;
  let sigs: string[] | null = null;
  let bid = 0;
  /** خانة فارغة للتعبئة اليدوية بدل سلسلة النقاط «……» */
  const fills = (html: string) => html.replace(/[.…_]{5,}/g, m => `<span class="fill" style="min-width:${Math.min(18, Math.max(3, m.length * 0.3)).toFixed(1)}em"></span>`);
  /** نص مع خط الأرقام وتغميق «**نص**» وإمالة «*نص*» */
  const fmt = (s: string) => fills(nums(esc(s)))
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^\w*])\*([^\s*](?:[^*\n]*?[^\s*])?)\*(?!\*)/g, '$1<em>$2</em>');
  const cell = (c: string) => fmt(c.trim());
  const flushPara = () => {
    if (!para.length) return;
    if (para.length === 1) {
      const single = para[0].trim();
      const plain = plainLine(single);
      if (/^\*\*[^*]+\*\*[:：.]?$/.test(single)) {
        if (/^(إجمالي|اجمالي|الإجمالي|المجموع)(?:\s|[:：]|$)/.test(plain)) {
          out.push(`<p class="callout-total" data-bid="b${bid++}">${fmt(single)}</p>`);
          para = []; return;
        }
        if (/^[0-9٠-٩]{1,2}[.)\-]\s+/.test(plain)) {
          out.push(`<p class="item-head" data-bid="b${bid++}">${fmt(single)}</p>`);
          para = []; return;
        }
        if (/^[^:：]{2,35}[:：]\s*\S/.test(plain)) {
          out.push(`<p class="meta-badge" data-bid="b${bid++}">${fmt(single)}</p>`);
          para = []; return;
        }
      }
    }
    out.push(`<p data-bid="b${bid++}">${para.map(l => fmt(l.trim())).join('<br/>')}</p>`);
    para = [];
  };
  const flushQuote = () => {
    if (!quote.length) return;
    out.push(`<blockquote class="note-box" data-bid="b${bid++}">${quote.map(l => fmt(l)).join('<br/>')}</blockquote>`);
    quote = [];
  };
  const flushList = () => {
    if (list.length) { out.push(`<ul${listSub ? ' class="sub-list"' : ''} data-bid="b${bid++}">${list.map(l => `<li>${fmt(l)}</li>`).join('')}</ul>`); list = []; listSub = false; }
    if (olist.length) { out.push(`<ol data-bid="b${bid++}"${olStart > 1 ? ` start="${olStart}"` : ''}>${olist.map(l => `<li>${fmt(l)}</li>`).join('')}</ol>`); olist = []; }
  };
  /** توقيعات الأطراف جنباً إلى جنب؛ ختم الشركة وتوقيعها في خانة الشركة (أو الطرف الأول) */
  const flushSigs = () => {
    if (!sigs) return;
    const cols = splitSignatureColumns(sigs);
    const cname = sign.companyName ? normAr(sign.companyName) : '';
    const matchedCol = cname ? cols.findIndex(c => c.some(l => normAr(plainLine(l)).includes(cname))) : -1;
    const companyCol = matchedCol >= 0 ? matchedCol : 0;
    const col = (c: string[], k: number) => {
      const fields = c.map(l => l.match(/^([^:：]{2,25})[:：]\s*(.*)$/));
      let sigAnchor = -1, stampAnchor = -1, lastField = -1;
      fields.forEach((f, i) => {
        if (!f) return;
        lastField = i;
        if (/توقيع/.test(f[1])) sigAnchor = i;
        if (/ختم/.test(f[1])) stampAnchor = i;
      });
      const combinedAnchor = sigAnchor === stampAnchor ? sigAnchor : (stampAnchor < 0 ? sigAnchor : sigAnchor < 0 ? stampAnchor : -1);
      const fallbackAnchor = combinedAnchor >= 0 ? combinedAnchor : lastField;
      const separate = sigAnchor >= 0 && stampAnchor >= 0 && sigAnchor !== stampAnchor;
      const stampTag = sign.stamp ? `<img class="stamp" src="${esc(sign.stamp)}" alt=""/>` : '';
      const sigTag = sign.signature ? `<img class="sig-img" src="${esc(sign.signature)}" alt=""/>` : '';
      const hasMarks = k === companyCol && (sign.stamp || sign.signature);
      const imgsForRow = (i: number) => {
        if (!hasMarks) return '';
        if (separate) {
          if (i === stampAnchor && stampTag) return `<span class="sig-imgs">${stampTag}</span>`;
          if (i === sigAnchor && sigTag) return `<span class="sig-imgs sig-only">${sigTag}</span>`;
          return '';
        }
        return i === fallbackAnchor ? `<span class="sig-imgs">${stampTag}${sigTag}</span>` : '';
      };
      const rows = c.map((l, i) => {
        const f = fields[i];
        if (!f) return `<div class="sig-head">${fmt(l)}</div>`;
        const cleanVal = /^[.…_–\s-]{3,}$/.test(f[2].trim()) ? '' : f[2].trim();
        return `<div class="sig-field"><span>${fmt(f[1])}:</span><span class="sig-val">${cleanVal ? fmt(cleanVal) : ''}${imgsForRow(i)}</span></div>`;
      }).join('');
      const colFallback = hasMarks && lastField < 0 ? `<span class="sig-imgs">${stampTag}${sigTag}</span>` : '';
      return `<div class="sig-col">${rows}${colFallback}</div>`;
    };
    if (cols.length) out.push(`<div class="sigs" data-bid="b${bid++}" style="--sig-cols:${cols.length}">${cols.map(col).join('')}</div>`);
    sigs = null;
  };
  const flushTable = () => {
    if (!table.length) return;
    const [head, ...rows] = table;
    const td = (c: string) => `<td${isNumericCell(c) ? ' class="num"' : ''}>${cell(c)}</td>`;
    out.push(`<table data-bid="b${bid++}"><thead><tr>${head.map(c => `<th>${cell(c)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr${r.slice(0, 2).some(c => isTotalLabel(c || '')) ? ' class="total"' : ''}>${r.map(td).join('')}</tr>`).join('')}</tbody></table>`);
    table = [];
  };
  const flush = () => { flushPara(); flushQuote(); flushList(); flushTable(); };
  for (const raw of lines) {
    const l = raw.trimEnd();
    const indent = raw.match(/^(\s*)/)?.[1].replace(/\t/g, '  ').length || 0;
    const t = l.trim();
    if (sigs) { if (t === SIGNATURES_CLOSE) flushSigs(); else sigs.push(t); continue; }
    if (t === SIGNATURES_OPEN) { flush(); sigs = []; continue; }
    if (!t) { flush(); continue; }
    const imgBlock = parseImageLine(t);
    if (imgBlock) {
      flush();
      const src = origin ? abs(imgBlock.url, origin) : imgBlock.url;
      out.push(`<figure class="letter-img align-${imgBlock.align}" data-bid="b${bid++}"><img src="${esc(src)}" alt="${esc(imgBlock.caption)}" style="width:${imgBlock.width}%"/>${imgBlock.caption ? `<figcaption>${fmt(imgBlock.caption)}</figcaption>` : ''}</figure>`);
      continue;
    }
    // فواصل Markdown (--- / ***) وأسوار الكود لا تُطبع
    if (/^(-{3,}|\*{3,}|_{3,}|```.*)$/.test(t)) { flush(); continue; }
    // اقتباس / ملاحظة فنية (> نص)
    if (/^>\s*/.test(t)) { flushPara(); flushList(); flushTable(); quote.push(t.replace(/^>\s*/, '')); continue; }
    // «# عنوان» = عنوان المستند في الوسط، «## …» عناوين الأقسام، «### …» عناوين فرعية
    if (/^#\s+/.test(t)) { flush(); out.push(`<h2 class="doc-title" data-bid="b${bid++}">${fmt(t.replace(/^#\s+/, '').replace(/\*\*/g, ''))}</h2>`); continue; }
    if (/^##\s+/.test(t)) { flush(); out.push(`<h3 data-bid="b${bid++}">${fmt(t.replace(/^##\s+/, '').replace(/\*\*/g, ''))}</h3>`); continue; }
    if (/^###\s+/.test(t)) { flush(); out.push(`<h4 data-bid="b${bid++}">${fmt(t.replace(/^###\s+/, '').replace(/\*\*/g, ''))}</h4>`); continue; }
    if (/^#{4,6}\s+/.test(t)) { flush(); out.push(`<h5 data-bid="b${bid++}">${fmt(t.replace(/^#{4,6}\s+/, '').replace(/\*\*/g, ''))}</h5>`); continue; }
    if (/^[-•*]\s+/.test(t)) {
      flushPara(); flushQuote(); flushTable();
      const sub = indent >= 2;
      if (olist.length || (list.length && listSub !== sub)) flushList();
      listSub = sub;
      list.push(t.replace(/^[-•*]\s+/, ''));
      continue;
    }
    if (/^[0-9٠-٩]{1,2}[.)]\s+/.test(t)) {
      flushPara(); flushQuote(); flushTable(); if (list.length) flushList();
      if (!olist.length) olStart = Number(normDigits(t.match(/^[0-9٠-٩]{1,2}/)![0])) || 1;
      olist.push(t.replace(/^[0-9٠-٩]{1,2}[.)]\s+/, '')); continue;
    }
    if (/^\|.*\|$/.test(t)) {
      flushPara(); flushQuote(); flushList();
      const cells = t.slice(1, -1).split('|');
      if (cells.every(c => /^\s*:?-{2,}:?\s*$/.test(c))) continue;
      table.push(cells); continue;
    }
    flushQuote(); flushList(); flushTable(); para.push(t);
  }
  flush(); flushSigs();
  return out.join('\n');
}

/** رسمة القالب وحدها (للمصغّرات في اختيار القالب) */
export function templatePreviewSvg(id: string | null | undefined, color: string, secondary?: string | null): string {
  return isClassicTemplate(id) ? recolorFrame(color || '#D4A72C') : templateFrameSvg(id, color, secondary);
}

/** القالب الكلاسيكي: عناوين الرأس جزء من الرسمة — تُزال عند إخفاء السجل أو الإشاري أو التاريخ */
function classicFrame(color: string, showRegister: boolean, showReference = true, showDate = true): string {
  const svg = recolorFrame(color);
  if (showRegister && showReference && showDate) return svg;
  // عناوين «التاريخ/» (حول y≈58 والشرطتان x≈431,478) و«الرقم الإشاري/» (حول y≈81) و«سجل تجاري رقم/» (حول y≈104) مرسومة في القالب
  return svg.replace(/<path[^>]* d="M ([\d.]+) ([\d.]+)[^"]*"[^>]*\/>/g, (all, x, y) => (
    (!showDate && +x > 425 && +y > 48 && +y < 68)
    || (+x > 470 && ((!showRegister && +y > 95 && +y < 113) || (!showReference && +y > 70 && +y < 92)))
      ? ''
      : all
  ));
}

/** قيم السجل التجاري ورقم الترخيص المعروضة في الرأس حسب الخيارات */
function headerIds(company: LetterheadCompany) {
  const register = company.show_register !== false ? String(company.commercial_register || '').trim() : '';
  const license = company.show_license !== false ? String(company.license_number || '').trim() : '';
  return { register, license };
}

const LICENSE_CY = 127;

/** تذييل الترويسة: كل حقل (عنوان/هاتف/بريد) يظهر مع أيقونته فقط إن وُجد، سطراً لكل قيمة،
 *  والحقول الموجودة توزَّع بالتساوي على عرض التذييل (من اليمين: العنوان ثم الهاتف ثم البريد) */
const FOOTER_BOX = { left: 37, right: 557, top: 765, bottom: 821 };
/** `band`: القالب يضع التذييل داخل شريط ملوّن → نص وأيقونات بيضاء ومنطقة التذييل داخل الشريط */
function footerContact(color: string, phones: string[], email: string, addresses: string[], band?: { top: number } | null): string {
  const fb = band ? { ...FOOTER_BOX, top: band.top + 4, bottom: 829 } : FOOTER_BOX;
  const groups = [
    { k: 'address' as const, lines: addresses, ltr: false },
    { k: 'phone' as const, lines: phones, ltr: true },
    { k: 'email' as const, lines: email ? [email] : [], ltr: true },
  ].filter(g => g.lines.length);
  if (!groups.length) return '';
  const maxLines = Math.max(...groups.map(g => g.lines.length));
  const avail = fb.bottom - fb.top - 2;
  const fs = maxLines <= 2 ? 10.5 : maxLines === 3 ? 9.75 : 9;
  const lh = Math.min(fs * 1.5, avail / maxLines);
  const icon = (k: FooterIcon) => {
    const [x0, x1, y0, y1] = FOOTER_ICON_BOX[k];
    const s = Math.min(1, (lh * Math.max(1, Math.min(2, maxLines))) / (y1 - y0), 18 / (y1 - y0));
    return FOOTER_ICONS[k]
      ? `<svg class="fi" xmlns="http://www.w3.org/2000/svg" viewBox="${x0} ${y0} ${x1 - x0} ${y1 - y0}" style="width:${((x1 - x0) * s).toFixed(2)}pt;height:${((y1 - y0) * s).toFixed(2)}pt">${band ? FOOTER_ICONS[k].replace(/fill="[^"]*"/g, 'fill="#ffffff"') : recolorFrame(color, FOOTER_ICONS[k])}</svg>` : '';
  };
  const cells = groups.map(g => `<div class="fcell fcell-${g.k}">${icon(g.k)}<div class="ftxt${g.ltr ? ' ltr' : ''}">${g.lines.map(t => `<div>${g.ltr ? esc(t) : nums(esc(t))}</div>`).join('')}</div></div>`).join('');
  return `<div class="foot${band ? ' on-band' : ''}" style="left:${fb.left}pt;width:${fb.right - fb.left}pt;top:${fb.top}pt;height:${fb.bottom - fb.top}pt;font-size:${fs}pt;line-height:${lh.toFixed(2)}pt">${cells}</div>`;
}

function letterheadIdentity(company: LetterheadCompany, logo: string) {
  const showCompanyName = company.show_company_name !== false;
  return (logo || showCompanyName) ? `<div class="template-identity${logo ? ' has-logo' : ''}${!showCompanyName ? ' logo-only' : ''}">
    ${logo ? `<img src="${esc(logo)}" alt="${showCompanyName ? '' : esc(company.name)}"/>` : ''}
    ${showCompanyName ? `<div class="identity-name">${esc(company.name)}</div>${company.name_en ? `<div class="identity-english" dir="ltr">${esc(company.name_en)}</div>` : ''}` : ''}
  </div>` : '';
}

function letterheadWatermark(company: LetterheadCompany, url: string, useClassicArtwork: boolean) {
  if (!company.show_watermark) return '';
  const opacity = Math.max(0.02, Math.min(0.4, Number(company.watermark_opacity) || 0.06));
  if (url) return `<img class="wm-img" src="${esc(url)}" alt="" style="opacity:${opacity}"/>`;
  return useClassicArtwork ? `<div class="layer wm" style="opacity:${(opacity / 0.06).toFixed(2)}">${watermarkSvg}</div>` : '';
}

function renderLetterheadFooter(company: LetterheadCompany, color: string) {
  const phones = (company.phones || []).map(p => String(p ?? '').trim()).filter(Boolean);
  const addresses = (company.addresses || []).map(a => String(a ?? '').trim()).filter(Boolean);
  return footerContact(color, phones, String(company.email ?? '').trim(), addresses, templateFooterBand(company.template, company.secondary_color));
}

function letterheadFonts(origin: string, fonts: string[]) {
  const doran = fonts.includes('Doran')
    ? `<style>${[['Light', 300], ['Regular', 400], ['Medium', 500], ['Bold', 700], ['ExtraBold', 800]].map(([n, w]) => `@font-face{font-family:'Doran';src:url('${origin}/Doran-${n}.otf') format('opentype');font-weight:${w};font-display:block}`).join('')}</style>`
    : '';
  const links = [...new Set(fonts)].filter(font => !LOCAL_FONTS.has(font)).map(font => `<link href="https://fonts.googleapis.com/css2?family=${encodeURIComponent(font).replace(/%20/g, '+')}:wght@400;500;700;800&display=swap" rel="stylesheet">`).join('');
  return links + doran;
}

function letterheadTypography(company: LetterheadCompany) {
  const cleanFont = (value?: string | null) => (value || '').replace(/['"\\;{}<>]/g, '').trim();
  const font = cleanFont(company.font_family) || 'Tajawal';
  const numFont = cleanFont(company.number_font) || font;
  const identityFont = company.show_company_name !== false ? cleanFont(company.company_name_font) || font : font;
  const nameSize = Number(company.company_name_size);
  return { font, numFont, identityFont, nameSize: nameSize >= 8 && nameSize <= 32 ? nameSize : null };
}

function letterheadArtworkStyles(font: string, numFont: string, identityFont: string, nameSize: number | null, scope = '') {
  const identityStack = [...new Set([identityFont, font, 'Tajawal'])].map(family => `'${family}'`).join(', ');
  return `
  ${scope} .layer { position: absolute; inset: 0; pointer-events: none; }
  ${scope} .layer svg { width: 100%; height: 100%; display: block; }
  ${scope} .wm-img { position: absolute; left: 50%; top: 52%; width: 150mm; max-height: 170mm; object-fit: contain; transform: translate(-50%, -50%); opacity: .06; }
  ${scope} .logo-svg { position: absolute; left: 28pt; top: 24pt; width: 280pt; height: 96pt; }
  ${scope} .logo-svg svg { width: 100%; height: 100%; display: block; }
  ${scope} .logo-img { position: absolute; left: 30pt; top: 26pt; width: 276pt; height: 92pt; object-fit: contain; object-position: left center; }
  /* Omit the classic frame's fixed metadata labels when the live fields move left. */
  ${scope} .classic-base-without-labels { clip-path: polygon(0 0, 100% 0, 100% 4.5%, 60% 4.5%, 60% 14%, 100% 14%, 100% 100%, 0 100%); }
  ${scope}.logo-on-right .logo-svg, ${scope}.logo-on-right .logo-img, ${scope}.logo-on-right .template-identity { left: auto; right: 28pt; }
  ${scope}.logo-on-right .logo-img, ${scope}.logo-on-right .template-identity img { object-position: right center; }
  ${scope}.logo-on-right .template-identity { direction: rtl; align-items: flex-start; text-align: right; }
  ${scope} .template-identity { position: absolute; left: 28pt; top: 33pt; width: 270pt; height: 96pt; display: flex; flex-direction: column; direction: ltr; align-items: flex-start; justify-content: center; text-align: left; }
  ${scope} .template-identity img { width: 100%; height: 52pt; min-height: 30pt; flex-shrink: 1; object-fit: contain; object-position: left center; }
  ${scope} .template-identity.logo-only img { height: 82pt; }
  ${scope} .identity-name { max-width: 100%; direction: rtl; font-family: ${identityStack}, sans-serif; font-size: ${nameSize ?? 21}pt; line-height: 1.24; font-weight: 800; overflow-wrap: anywhere; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; }
  ${scope} .has-logo .identity-name { font-size: ${nameSize ?? 13}pt; -webkit-line-clamp: 1; margin-top: 4pt; }
  ${scope} .identity-english { max-width: 100%; font-family: ${identityStack}, sans-serif; color: #575157; font-size: 9.5pt; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  ${scope} .foot { position: absolute; display: flex; direction: rtl; align-items: center; font-family: '${font}', 'Tajawal', sans-serif; font-weight: 500; color: #2a2728; }
  ${scope} .foot.on-band { color: #ffffff; font-weight: 500; }
  ${scope} .foot .fcell { flex: 1 1 0; min-width: 0; display: flex; align-items: center; justify-content: center; gap: 7pt; }
  ${scope} .foot .fi { flex: none; display: block; }
  ${scope} .foot .ftxt { white-space: nowrap; overflow: hidden; text-align: right; }
  ${scope} .foot .ftxt.ltr { direction: ltr; text-align: left; font-family: '${numFont}', '${font}', sans-serif; letter-spacing: .4pt; }
  ${scope}.paper-designed .foot { gap: 10pt; }
  ${scope}.paper-designed .fcell-email { flex-grow: 1.3; }
  ${scope}.paper-designed .ftxt { white-space: normal; overflow-wrap: anywhere; }
  ${scope}.paper-designed .ftxt.ltr { letter-spacing: 0; }
`;
}

/** The original contract stationery with the selected correspondence company's identity. */
export function renderContractLetterhead(company: LetterheadCompany, origin: string, width: number, height: number) {
  const color = normalizeTemplateColor(company.brand_color);
  const isGoldenKnight = isGoldenKnightLetterhead(company);
  const originalGold = isGoldenKnight && color.toLowerCase() === '#d4a72c';
  const uploadedLogo = abs(company.logo_url, origin);
  const logo = uploadedLogo || (isGoldenKnight ? goldenKnightLogo : '');
  const watermark = abs(company.watermark_url, origin) || uploadedLogo;
  const showCompanyName = company.show_company_name !== false && (!logo || !isClassicTemplate(company.template));
  const { identityFont, nameSize } = letterheadTypography(company);
  const dividerEdge = originalGold ? '#c0a150' : color;
  const dividerCenter = originalGold ? '#dab64a' : color;
  const scale = width / (210 / 25.4 * 96);
  const frameHeight = 843.12;
  return {
    renderPage: (firstPage: boolean, firstPageDividerY?: number) => `<div class="contract-letterhead" data-contract-letterhead dir="rtl"
      style="position:absolute;top:0;left:0;width:210mm;height:${height / scale}px;transform:scale(${scale});transform-origin:top left;pointer-events:none;">
      ${isGoldenKnight ? '' : letterheadWatermark(company, watermark, false)}
      ${isGoldenKnight ? `<img class="layer" data-golden-knight-corner src="${esc(goldenKnightCorner)}" alt="" style="width:100%;height:100%;object-fit:fill;" />` : ''}
      <svg class="layer contract-frame" xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="7.94 0 594.76 ${frameHeight}" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id="contract-footer-band">
            <stop stop-color="${originalGold ? '#fef493' : color}" stop-opacity="${originalGold ? 1 : .5}"/>
            <stop offset="1" stop-color="${originalGold ? '#d7ac3d' : color}"/>
          </linearGradient>
          <linearGradient id="contract-header-divider">
            <stop stop-color="${dividerEdge}" stop-opacity=".15"/>
            <stop offset=".24" stop-color="${dividerEdge}"/>
            <stop offset=".5" stop-color="${dividerCenter}"/>
            <stop offset=".76" stop-color="${dividerEdge}"/>
            <stop offset="1" stop-color="${dividerEdge}" stop-opacity=".15"/>
          </linearGradient>
        </defs>
        ${firstPageDividerY !== undefined
          ? `<path class="contract-header-divider" d="M39.84 0 Q299.66 -2 559.47 0 L559.47 .5 H39.84 Z" fill="url(#contract-header-divider)" transform="translate(0 ${firstPage ? (firstPageDividerY * frameHeight / height).toFixed(2) : 171.5})"/>`
          : `<path class="contract-header-divider" d="M39.84 171.5 Q299.66 165.5 559.47 171.5 L559.47 172.5 H39.84 Z" fill="url(#contract-header-divider)"${firstPage ? ' transform="translate(0 -29)"' : ''}/>`}
        <rect x="7.94" y="825.7" width="594.76" height="17.42" fill="url(#contract-footer-band)"/>
      </svg>
      ${letterheadIdentity({ ...company, show_company_name: showCompanyName }, logo)}
    </div>`,
    head: `${showCompanyName ? letterheadFonts(origin, [identityFont]) : ''}<style>
      ${letterheadArtworkStyles('ContractDoran', 'ContractDoran', identityFont, nameSize, '.contract-letterhead')}
      .contract-letterhead .wm-img { height:170mm; }
      .contract-letterhead .template-identity { left:24pt; top:32pt; width:290pt; height:115pt; }
      .contract-letterhead .template-identity img { height:73pt; }
      .contract-letterhead .template-identity.logo-only img { height:104pt; }
      .contract-preview-container .contract-letterhead .identity-name {
        font-family:'${identityFont}', 'ContractDoran', sans-serif !important;
        text-align:left; -webkit-line-clamp:2; flex-shrink:0;
      }
      .contract-preview-container .contract-letterhead .identity-english {
        font-family:'Manrope', Arial, sans-serif !important;
        font-weight:600; line-height:1.35; margin-top:2pt; flex-shrink:0;
      }
    </style>`,
  };
}

/** صفحة المراسلة A4 على قالب الترويسة الرسمي — مصدر واحد للمعاينة والطباعة */
export function renderLetterHtml(company: LetterheadCompany, letter: Letter, origin: string, opts: RenderOptions = {}): string {
  // «بدون رقم إشاري» ← لا يُطبع الرقم ولا عنوانه
  if (hasNoReference(letter.reference_number)) opts = { ...opts, hideReference: true };
  const mode = opts.mode || 'full';
  const paginate = !!opts.paginate;
  const showBg = mode !== 'text';
  const showText = mode !== 'background';
  const color = normalizeTemplateColor(company.brand_color);
  const classic = isClassicTemplate(company.template);
  const logoOnRight = company.logo_side === 'right';
  const datePosition: LetterDatePosition = opts.datePosition || company.date_position || 'header';
  const dateOrder: LetterDateOrder = opts.dateOrder || company.date_order || 'dmy';
  const classicHeaderPositions = classic && !logoOnRight && datePosition !== 'below';
  const { font, numFont, identityFont: activeIdentityFont, nameSize: customNameSize } = letterheadTypography(company);
  const [y, mo, d] = String(letter.letter_date || '').slice(0, 10).split('-');
  const showHeaderDate = datePosition !== 'footer';
  const showFooterDate = datePosition === 'footer';
  const dayVal = opts.yearOnlyDate ? '' : esc(d || '');
  const monthVal = opts.yearOnlyDate ? '' : esc(mo || '');
  const yearVal = esc(y || '');
  const blankSlot = '<span class="fd-blank"></span>';
  const fdParts = dateOrder === 'ymd'
    ? [yearVal || blankSlot, opts.yearOnlyDate ? blankSlot : (monthVal || blankSlot), opts.yearOnlyDate ? blankSlot : (dayVal || blankSlot)]
    : [opts.yearOnlyDate ? blankSlot : (dayVal || blankSlot), opts.yearOnlyDate ? blankSlot : (monthVal || blankSlot), yearVal || blankSlot];
  const footerDateHtml = showText && showFooterDate
    ? `<div class="footer-date"><span class="footer-date-lbl">التاريخ:</span><span class="footer-date-val" dir="ltr">${fdParts.join('<span class="fd-sep">/</span>')}</span></div>`
    : '';
  const customLogo = abs(company.logo_url, origin);
  const wmUrl = abs(company.watermark_url, origin) || customLogo;
  const stamp = abs(company.stamp_url, origin);
  const sigImg = abs(company.signature_url, origin);
  // توقيعات الأطراف داخل المتن (الختم والتوقيع في خانة الشركة) بدل خانة الموقّع الفردية
  const contractSigs = !!opts.markup && hasSignaturesBlock(letter.body);
  const rawBody = String(letter.body || '');
  const leadingTitleMatch = opts.markup ? rawBody.match(/^\s*#\s+([^\n]+)(?:\r?\n+)?/) : null;
  const docTitle = leadingTitleMatch ? leadingTitleMatch[1].replace(/\*\*/g, '').trim() : '';
  const bodyWithoutLeadingTitle = leadingTitleMatch ? rawBody.slice(leadingTitleMatch[0].length) : rawBody;
  const withStamp = letter.with_stamp !== false && !!stamp;
  const withSig = letter.with_signature !== false && !!sigImg;
  const bodyHtml = opts.markup
    ? renderMarkup(bodyWithoutLeadingTitle, origin, contractSigs ? { stamp: withStamp ? stamp : '', signature: withSig ? sigImg : '', companyName: company.name } : {})
    : rawBody.split(/\n\s*\n/).filter(p => p.trim()).map((p, i) => `<p data-bid="p${i}">${nums(esc(p.trim())).replace(/\n/g, '<br/>')}</p>`).join('');
  const signer = opts.hideSign || contractSigs ? '' : (letter.signer_name ?? '') || company.signer_name || '';
  const signerTitle = opts.hideSign || contractSigs ? '' : (letter.signer_title ?? '') || company.signer_title || '';
  const hasSign = !contractSigs && !!(signer || signerTitle || withStamp || withSig);
  const { stampRot, stampDx, stampDy, sigRot, sigDx, sigDy } = correspondenceSigningPlacement(
    `${letter.id || ''}|${letter.reference_number || ''}|${letter.letter_date || ''}`,
    { hasStamp: withStamp, hasSig: withSig },
  );
  const bodyBottom = !hasSign ? BODY.bottomPlain : withStamp ? BODY.bottomWithStamp : BODY.bottomWithSign;
  const signMaxTop = bodyBottom + 2;
  const signVars = `--sign-top-max:${signMaxTop}pt;--stamp-rot:${stampRot.toFixed(1)}deg;--stamp-dx:${stampDx.toFixed(1)}pt;--stamp-dy:${stampDy.toFixed(1)}pt;--sig-rot:${sigRot.toFixed(1)}deg;--sig-dx:${sigDx.toFixed(1)}pt;--sig-dy:${sigDy.toFixed(1)}pt`;
  const fonts = letterheadFonts(origin, [font, numFont, activeIdentityFont]);

  const ids = headerIds(company);
  const headerOffset = logoOnRight ? 302 : 0;
  const headerBox = (cy: number, height?: number) => box(330 - headerOffset, 456 - headerOffset, cy, height);
  const headerLbl = (cy: number, label: string) => `<div class="abs tpl-lbl" style="${box(468 - headerOffset, 567 - headerOffset, cy)}">${label}</div>`;
  const headerValue = (cy: number, value: string) => `<div class="abs template-value" style="${headerBox(cy)}">${esc(value)}</div>`;
  const classicLogo = customLogo ? `<img class="logo-img" src="${esc(customLogo)}" alt="${esc(company.name)}"/>` : `<div class="logo-svg">${logoSvg}</div>`;
  const identity = letterheadIdentity(company, customLogo);
  const classicLicenseRow = ids.register ? LICENSE_CY : 104.5;
  const classicHeader = `<div class="layer">${classicFrame(color, !!ids.register, !opts.hideReference, showHeaderDate)}</div>
    ${classicLogo}
    ${ids.register ? `<div class="abs meta-bg" style="${box(370, 481, 104.5)}">${esc(ids.register)}</div>` : ''}
    ${ids.license ? `<div class="abs classic-license" style="${box(480, 564, classicLicenseRow)}">رقم الترخيص/</div><div class="abs meta-bg" style="${box(370, 477, classicLicenseRow)}">${esc(ids.license)}</div>` : ''}`;
  const dateTemplateCls = dateOrder === 'ymd' ? 'template-date ymd' : 'template-date';
  const headerSlots = [58, 81, 104.5, LICENSE_CY] as const;
  let dateRow = 58, refRow = 81, regRow = 104.5, licRow = classicLicenseRow;
  if (datePosition !== 'header') {
    let idx = 0;
    if (!opts.hideReference) refRow = headerSlots[idx++];
    if (ids.register) regRow = headerSlots[idx++];
    if (ids.license) licRow = headerSlots[idx++];
    if (showHeaderDate) dateRow = headerSlots[idx++];
  }
  const templateHeader = `
    ${classic ? `<div class="layer classic-base-without-labels">${classicFrame(color, false, false, false)}</div>${classicLogo}` : `<div class="layer">${templateFrameSvg(company.template, color, company.secondary_color)}</div>${identity}`}
    ${showHeaderDate ? headerLbl(dateRow, 'التاريخ') : ''}${opts.hideReference ? '' : headerLbl(refRow, 'الرقم الإشاري')}
    ${ids.register ? headerLbl(regRow, 'السجل التجاري') + headerValue(regRow, ids.register) : ''}
    ${ids.license ? headerLbl(licRow, 'رقم الترخيص') + headerValue(licRow, ids.license) : ''}
    ${showHeaderDate ? `<div class="abs template-value ${dateTemplateCls} date-separators" style="${headerBox(dateRow)}"><span></span><span>/</span><span></span><span>/</span></div><div class="abs template-rule" style="${headerBox(dateRow + 7, 1)}"></div>` : ''}
    ${opts.hideReference ? '' : `<div class="abs template-rule" style="${headerBox(refRow + 7, 1)}"></div>`}`;
  const background = !showBg ? '' : `
  ${letterheadWatermark(company, wmUrl, classic)}
  ${classicHeaderPositions ? classicHeader : templateHeader}
  ${renderLetterheadFooter(company, color)}`;

  const meta = !showText ? '' : classicHeaderPositions ? `
  ${showHeaderDate ? `<div class="abs meta" style="${box(478, 527, 58)}">${dateOrder === 'ymd' ? dayVal : yearVal}</div>
  <div class="abs meta" style="${box(433, 474, 58)}">${monthVal}</div>
  <div class="abs meta" style="${box(384, 427, 58)}">${dateOrder === 'ymd' ? yearVal : dayVal}</div>` : ''}
  ${opts.hideReference ? '' : `<div class="abs meta" style="${box(399, 494, 81)}">${esc(letter.reference_number)}</div>`}` : `
  ${showHeaderDate ? `<div class="abs template-value ${dateTemplateCls}" style="${headerBox(dateRow)}">
    ${dateOrder === 'ymd'
      ? `<span>${yearVal}</span><span></span><span>${monthVal}</span><span></span><span>${dayVal}</span>`
      : `<span>${dayVal}</span><span></span><span>${monthVal}</span><span></span><span>${yearVal}</span>`}
  </div>` : ''}
  ${opts.hideReference ? '' : headerValue(refRow, letter.reference_number)}`;

  const blocks = `
      ${docTitle ? `<h2 class="doc-title" data-bid="dt">${nums(esc(docTitle))}</h2>` : ''}
      ${letter.recipient && !opts.hideRecipient ? `<div class="to" data-bid="to">${nums(esc(letter.recipient))}</div>` : ''}
      ${letter.greeting && !opts.hideGreeting ? `<div class="greet" data-bid="gr">${nums(esc(letter.greeting))}</div>` : ''}
      ${letter.subject && letter.subject.trim() !== docTitle ? `<div class="subject" data-bid="sj">الموضوع: ${nums(esc(letter.subject))}</div>` : ''}
      ${bodyHtml}
      ${letter.closing && !opts.hideClosing ? `<div class="closing" data-bid="cl">${nums(esc(letter.closing))}</div>` : ''}
      ${!hasSign && footerDateHtml ? `<div class="footer-date-flow" data-bid="fd">${footerDateHtml}</div>` : ''}`;
  const bodyBox = (inner: string, bottom: number, ids = false) => !showText ? '' : `
  <div ${ids ? 'id="body" ' : ''}class="content body${!paginate ? ' letter-body' : ''}" style="top:${BODY.top}pt;left:${BODY.side}pt;right:${BODY.side}pt;height:${bottom - BODY.top}pt">
    <div ${ids ? 'id="flow" ' : ''}class="flow">${inner}</div>
  </div>`;

  const signLineClass = !withStamp && !withSig
    ? ' plain-sign'
    : !withStamp && withSig
      ? ' sig-only-sign'
      : withStamp && !withSig
        ? ' stamp-only-sign'
        : '';
  const sign = !showText || !hasSign ? '' : `<div class="sign-wrap" style="${signVars}">
  <div class="sign${signLineClass}">
    ${signer ? `<div class="sn">${esc(signer)}</div>` : ''}
    ${signerTitle ? `<div class="st">${esc(signerTitle)}</div>` : ''}
    ${withSig || withStamp || !opts.hideSign ? `<div class="sig-line">${withStamp ? `<img class="stamp" src="${esc(stamp)}" alt=""/>` : ''}${withSig ? `<img class="sig-img" src="${esc(sigImg)}" alt=""/>` : ''}${opts.hideSign ? '' : '<div class="dots">……………………………………</div>'}</div>` : ''}
  </div>
  ${footerDateHtml}
</div>`;

  const pageOpen = `<div class="paper page lp${classic ? '' : ' paper-designed'}${logoOnRight ? ' logo-on-right' : ''}" data-print-page data-mode="${mode}">`;
  const pagesHtml = paginate
    ? `<div id="pages">${pageOpen}${background}${meta}${bodyBox(blocks, BODY.bottomPlain)}</div></div>
<template id="page-tpl">${pageOpen}${background}${meta}${bodyBox('', BODY.bottomPlain)}</div></template>
<template id="sign-tpl">${sign}</template>`
    : `${pageOpen}${background}${meta}${bodyBox(blocks, bodyBottom, true)}${sign}</div>`;

  // تصغير خط الحقول ذات العرض الثابت حتى يظهر النص كاملاً بدل قصّه (الرقم الإشاري، السجل، الاسم، الصفة، التذييل)
  const fitTextScript = `
function flowBottomPt(f) {
  if (!f) return 0;
  var last = f.lastElementChild;
  if (!last) return f.offsetHeight * 0.75;
  return Math.min(f.offsetHeight, last.offsetTop + last.offsetHeight) * 0.75;
}
function fitLetterText() {
  var els = document.querySelectorAll('.abs, .foot .ftxt, .identity-name, .identity-english, .sign .sn, .sign .st');
  Array.prototype.forEach.call(els, function (el) {
    el.style.fontSize = '';
    var base = parseFloat(getComputedStyle(el).fontSize) || 0, size = base, min = base * 0.6;
    function over() { return el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1; }
    while (size > min && over()) { size -= 0.5; el.style.fontSize = size + 'px'; }
  });
}`;

  const script = paginate ? `
(function () {
  var PLAIN = ${BODY.bottomPlain - BODY.top}, SIGNH = ${bodyBottom - BODY.top};
  var tpl = document.getElementById('page-tpl'), signTpl = document.getElementById('sign-tpl');
  var first = document.querySelector('.lp');
  var firstFlow = first && first.querySelector('.flow');
  var SRC = firstFlow ? firstFlow.innerHTML : '';
  function pages() { return Array.prototype.slice.call(document.querySelectorAll('.lp')); }
  function bodyOf(p) { return p.querySelector('.body'); }
  function flowOf(p) { return p.querySelector('.flow'); }
  function hostOf(p) { return (p.closest && p.closest('.page-scale-wrapper')) || p; }
  // هامش أمان أسفل الصفحة حتى لا يُقص السطر الأخير عند اختلاف قياس الخط بين المعاينة والطباعة
  function over(p) { var b = bodyOf(p), f = flowOf(p); return !!(b && f && f.scrollHeight > b.clientHeight - 8); }
  function newPageAfter(p) {
    var n = tpl.content.firstElementChild.cloneNode(true), h = hostOf(p);
    h.parentNode.insertBefore(n, h.nextSibling);
    return n;
  }
  function contOf(nf, el) {
    var c = nf.firstElementChild;
    return c && el.getAttribute('data-bid') && c.getAttribute('data-bid') === el.getAttribute('data-bid') ? c : null;
  }
  function moveOne(p, next) {
    var f = flowOf(p), nf = flowOf(next), last = f.lastElementChild;
    if (!last) return false;
    var tag = last.tagName, cont = contOf(nf, last);
    if ((tag === 'UL' || tag === 'OL') && last.children.length > 1) {
      if (!cont) { cont = last.cloneNode(false); nf.insertBefore(cont, nf.firstChild); }
      cont.insertBefore(last.lastElementChild, cont.firstChild);
      if (tag === 'OL') cont.start = (last.start || 1) + last.children.length;
      return true;
    }
    if (tag === 'TABLE' && last.tBodies[0] && last.tBodies[0].rows.length > 1) {
      if (!cont) { cont = last.cloneNode(false); if (last.tHead) cont.appendChild(last.tHead.cloneNode(true)); cont.appendChild(document.createElement('tbody')); nf.insertBefore(cont, nf.firstChild); }
      var tb = last.tBodies[0]; cont.tBodies[0].insertBefore(tb.rows[tb.rows.length - 1], cont.tBodies[0].firstChild); return true;
    }
    if (tag === 'P' && (f.children.length === 1 || cont)) {
      var words = last.innerHTML.split(' ');
      if (words.length > 6) {
        if (!cont) { cont = last.cloneNode(false); cont.innerHTML = ''; nf.insertBefore(cont, nf.firstChild); }
        var take = words.splice(Math.max(1, words.length - 4));
        last.innerHTML = words.join(' ');
        cont.innerHTML = take.join(' ') + (cont.innerHTML ? ' ' + cont.innerHTML : '');
        return true;
      }
    }
    if (cont && tag === 'P') { cont.innerHTML = last.innerHTML + ' ' + cont.innerHTML; f.removeChild(last); }
    else if (cont && (tag === 'UL' || tag === 'OL')) { while (last.lastElementChild) cont.insertBefore(last.lastElementChild, cont.firstChild); f.removeChild(last); }
    else if (cont && tag === 'TABLE' && last.tBodies[0]) { var rows = last.tBodies[0].rows; while (rows.length) cont.tBodies[0].insertBefore(rows[rows.length - 1], cont.tBodies[0].firstChild); f.removeChild(last); }
    else nf.insertBefore(last, nf.firstChild);
    var prev = f.lastElementChild;
    if (prev && /^H[1-6]$/.test(prev.tagName) && f.children.length > 1) nf.insertBefore(prev, nf.firstChild);
    return true;
  }
  function layout() {
    if (!first) return;
    var fitStyle = document.getElementById('fit-pag-style');
    if (!fitStyle) {
      fitStyle = document.createElement('style');
      fitStyle.id = 'fit-pag-style';
      (document.head || document.body || first.parentNode).appendChild(fitStyle);
    }
    var guard = 0;
    function fill(k, h) {
      var p = pages()[k];
      bodyOf(p).style.height = h + 'pt';
      while (over(p) && guard++ < 20000) {
        var next = pages()[k + 1] || newPageAfter(p);
        if (!moveOne(p, next)) break;
      }
    }
    function applyPagStyle(step) {
      fitStyle.textContent = !step ? '' :
        '.paper .content { font-size: ' + step.f + 'pt; line-height: ' + step.lh + '; }' +
        (step.tight ? ' .paper .content .to, .paper .content .greet, .paper .content .subject { margin-bottom: .45em; } .paper .content p, .paper .letter-body p, .paper .content ul, .paper .content ol { margin-bottom: .5em; }' : '');
    }
    function runPaginate(step) {
      pages().slice(1).forEach(function (p) { var h = hostOf(p); h.parentNode.removeChild(h); });
      Array.prototype.slice.call(document.querySelectorAll('.lp .sign-wrap, .lp .pno')).forEach(function (e) { e.parentNode.removeChild(e); });
      applyPagStyle(step);
      if (firstFlow) firstFlow.innerHTML = SRC;
      guard = 0;
      if (firstFlow) {
        // كل الصفحات بالارتفاع الكامل، ثم تُترك مساحة التوقيع في الصفحة الأخيرة فقط
        for (var k = 0; k < pages().length && guard < 20000; k++) fill(k, PLAIN);
        for (var j = pages().length - 1; j < pages().length && guard < 20000; j++) fill(j, SIGNH);
      }
    }
    runPaginate(null);
    var basePages = pages();
    if (firstFlow && basePages.length > 1) {
      var lastBaseFlow = flowOf(basePages[basePages.length - 1]);
      var lastPt = lastBaseFlow ? flowBottomPt(lastBaseFlow) : 0;
      // إذا تبقّى في الصفحة الأخيرة الختم/التوقيع فقط أو آخر 1–3 أسطر (~95pt)، نصغّر الخط تدريجياً لضمّها للصفحة السابقة
      if (lastPt <= 95) {
        var steps = [
          { f: 12, lh: 1.62, tight: false },
          { f: 11.5, lh: 1.56, tight: false },
          { f: 11, lh: 1.52, tight: true },
          { f: 10.5, lh: 1.48, tight: true },
          { f: 10, lh: 1.44, tight: true },
          { f: 9.5, lh: 1.4, tight: true }
        ];
        var shrunk = false;
        for (var s = 0; s < steps.length; s++) {
          runPaginate(steps[s]);
          if (pages().length < basePages.length) { shrunk = true; break; }
        }
        if (!shrunk) runPaginate(null);
      }
    }
    var all = pages(), lastPage = all[all.length - 1];
    if (signTpl && signTpl.content.firstElementChild) {
      lastPage.appendChild(signTpl.content.firstElementChild.cloneNode(true));
      // تقريب التوقيع والتاريخ من آخر سطر في الصفحة الأخيرة متى ما وُجدت مساحة أسفل النص
      lastPage.classList.remove('short-letter');
      lastPage.style.removeProperty('--letter-sign-top');
      var lf = flowOf(lastPage);
      var signTop = Math.min(${signMaxTop}, ${BODY.top} + flowBottomPt(lf) + 14);
      if (lf && signTop < ${signMaxTop}) {
        lastPage.classList.add('short-letter');
        lastPage.style.setProperty('--letter-sign-top', signTop.toFixed(2) + 'pt');
      }
    }
    if (all.length > 1 || ${!!opts.alwaysPageNumbers}) all.forEach(function (p, i) { var d = document.createElement('div'); d.className = 'pno'; d.textContent = 'صفحة ' + (i + 1) + ' من ' + all.length; p.appendChild(d); });
    fitLetterText();
    try { window.dispatchEvent(new Event('resize')); } catch (e) {}
    report(all.length);
  }
  function report(n) {
    try { window.parent && window.parent !== window && window.parent.postMessage({ type: 'letter-fit', scale: 1, overflow: false, pages: n, height: document.documentElement.scrollHeight }, '*'); } catch (e) {}
  }
  layout();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(layout);
  window.addEventListener('load', function () { setTimeout(layout, 50); });
})();` : `
(function () {
  var body = document.getElementById('body');
  var flow = document.getElementById('flow');
  function fit() {
    fitLetterText();
    if (!body || !flow) { report(1, false); return; }
    var paper = body.closest('.paper');
    paper.classList.remove('short-letter');
    paper.style.removeProperty('--letter-sign-top');
    var size = 14;
    body.style.fontSize = size + 'pt';
    while (flow.scrollHeight > body.clientHeight + 1 && size > 9.5) { size -= 0.25; body.style.fontSize = size + 'pt'; }
    var signTop = Math.min(${signMaxTop}, ${BODY.top} + flowBottomPt(flow) + 14);
    if (signTop < ${signMaxTop}) {
      paper.classList.add('short-letter');
      paper.style.setProperty('--letter-sign-top', signTop.toFixed(2) + 'pt');
    }
    report(size / 14, flow.scrollHeight > body.clientHeight + 1);
  }
  function report(scale, overflow) {
    try { window.parent && window.parent !== window && window.parent.postMessage({ type: 'letter-fit', scale: scale, overflow: overflow, pages: 1, height: document.documentElement.scrollHeight }, '*'); } catch (e) {}
  }
  fit();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit);
  window.addEventListener('load', fit);
})();`;

  return `<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"/>
<title>${letter.kind === 'report' ? 'تقرير' : 'مراسلة'} ${hasNoReference(letter.reference_number) ? esc(letter.subject || '') : esc(letter.reference_number)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
${fonts}
<style>
  @page { size: A4; margin: 0; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: #fff; -webkit-text-size-adjust: 100%; text-size-adjust: 100%; }
  body { font-family: '${font}', 'Tajawal', sans-serif; color: #1f1d1e; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .paper { position: relative; width: 210mm; height: 297mm; margin: 0 auto; overflow: hidden; background: #fff; }
${letterheadArtworkStyles(font, numFont, activeIdentityFont, customNameSize)}
  .abs { position: absolute; white-space: nowrap; overflow: hidden; }
  x-n, .meta, .meta-bg, .contact { font-family: '${numFont}', '${font}', sans-serif; }
  .meta, .meta-bg { text-align: center; font-size: 11pt; font-weight: 800; letter-spacing: .4pt; direction: ltr; }
  .meta-bg { font-weight: 500; font-size: 10pt; letter-spacing: .3pt; text-align: right; }
  .tpl-lbl, .classic-license { font-size: 10pt; font-weight: 700; color: #524e51; text-align: right; }
  .classic-license { font-weight: 400; color: #1f1d1e; }
  .template-value { font-family: '${numFont}', '${font}', sans-serif; direction: ltr; text-align: center; font-size: 10.5pt; font-weight: 700; text-overflow: ellipsis; }
  .template-date { display: grid; grid-template-columns: 24pt 10pt 24pt 10pt 36pt; justify-content: center; }
  .template-date.ymd { grid-template-columns: 36pt 10pt 24pt 10pt 24pt; }
  .date-separators { color: #807b80; font-weight: 400; }
  .template-rule { background: #dddadd; }
  .contact { direction: ltr; text-align: left; font-size: 9.5pt; letter-spacing: .7pt; max-width: 182pt; }
  .addr { text-align: right; font-size: 9pt; line-height: 13.5pt; white-space: nowrap; max-width: 210pt; overflow: hidden; }
  .content { position: absolute; overflow: hidden; font-size: ${paginate ? 12.5 : 14}pt; line-height: ${paginate ? 1.68 : 1.72}; }
  .content .flow { position: relative; }
  .letter-body > .flow { display: flow-root; }
  .letter-body { text-align: right; }
  .content .to, .content .greet, .content .subject { text-align: right; font-weight: 800; margin: 0 0 ${paginate ? '.7em' : '1em'}; }
  .content p { margin: 0 0 ${paginate ? '.75em' : '1em'}; text-align: justify; }
  .letter-body p { text-align: right; margin-bottom: .8em; }
  .paper-designed .content { overflow-wrap: anywhere; }
  .paper-designed .content .to { margin-bottom: .35em; }
  .paper-designed .content .greet { font-weight: 500; margin-bottom: .75em; }
  .paper-designed .content .subject { padding: 5pt 9pt; border-right: 2pt solid transparent; margin-bottom: .85em; }
  .paper-designed[data-mode="full"] .content .subject { background: ${color}16; border-right-color: ${color}; }
  .content h3 { font-size: 1.08em; font-weight: 800; margin: .9em 0 .45em; padding-right: 8pt; border-right: 3pt solid ${color}; line-height: 1.4; }
  .content h4 { font-size: 1em; font-weight: 800; margin: .75em 0 .35em; padding-right: 7pt; border-right: 2pt solid ${color}88; color: #2d292a; line-height: 1.4; }
  .content h5 { font-size: .95em; font-weight: 700; margin: .6em 0 .25em; color: #3d383a; line-height: 1.4; }
  .content h2.doc-title { text-align: center; font-size: 1.35em; font-weight: 800; margin: .1em 0 .8em; line-height: 1.4; }
  .content h2.doc-title::after { content: ''; display: block; width: 64pt; height: 2pt; margin: .3em auto 0; background: ${color}; border-radius: 2pt; }
  .content blockquote.note-box { margin: .5em 0 .8em; padding: 6pt 10pt; border-right: 2.5pt solid ${color}; background: ${color}0e; border-radius: 2pt; font-size: .96em; }
  .content p.item-head { margin: .65em 0 .2em; font-weight: 800; break-after: avoid; }
  .content p.meta-badge { display: inline-block; margin: .1em 0 .65em; padding: 3pt 9pt; background: ${color}14; border: .6pt solid ${color}55; border-radius: 3pt; font-weight: 700; }
  .content p.callout-total { margin: .6em 0 .85em; padding: 5pt 10pt; background: ${color}18; border-right: 3pt solid ${color}; font-weight: 800; break-inside: avoid; }
  .content .fill { display: inline-block; height: 1em; vertical-align: baseline; border-bottom: .8pt dotted #6b666a; }
  .content ol { margin: 0 0 .7em; padding: 0 1.4em 0 0; }
  .content ol li::marker { font-family: '${numFont}', '${font}', sans-serif; font-weight: 700; }
  .content .sigs { display: grid; grid-template-columns: repeat(var(--sig-cols, 2), minmax(0, 1fr)); gap: 18pt; margin: 1.1em 0 .4em; break-inside: avoid; }
  .content .sig-col { position: relative; padding: 8pt 10pt 26pt; border-top: 1.5pt solid ${color}; background: ${color}0d; min-height: 105pt; }
  .content .sig-head { font-weight: 700; text-align: center; line-height: 1.5; }
  .content .sig-head:first-child { font-weight: 800; margin-bottom: .2em; }
  .content .sig-field { display: flex; align-items: flex-end; gap: 4pt; margin-top: .85em; white-space: nowrap; }
  .content .sig-val { position: relative; flex: 1; min-height: 1.2em; border-bottom: .8pt dotted #6b666a; white-space: normal; }
  .content .sig-col > .sig-imgs { position: absolute; inset: auto 0 6pt 0; }
  .content .sig-imgs { display: block; pointer-events: none; }
  /* مثبّتان على سطر التوقيع: الختم في طرفه الأيسر والتوقيع في وسطه */
  .content .sig-imgs .stamp { position: absolute; left: 0; bottom: -22pt; width: 72pt; height: 72pt; object-fit: contain; mix-blend-mode: multiply; opacity: .92; transform: rotate(-8deg); z-index: 2; }
  .content .sig-imgs .sig-img { position: absolute; left: 34%; bottom: -4pt; height: 36pt; max-width: 45%; object-fit: contain; mix-blend-mode: multiply; z-index: 3; }
  .content .sig-imgs.sig-only .sig-img { left: 26%; max-width: 55%; }
  .content ul { margin: 0 0 .7em; padding: 0 1.2em 0 0; }
  .content ul.sub-list { margin: -.35em 0 .6em; padding: 0 2.5em 0 0; list-style-type: circle; }
  .content li { margin: 0 0 .25em; }
  .content li::marker { color: ${color}; }
  .content table { width: 100%; border-collapse: collapse; margin: .2em 0 .9em; font-size: .86em; line-height: 1.45; }
  .content th { background: ${color}22; font-weight: 800; }
  .content th, .content td { border: .6pt solid ${color}88; padding: 3pt 5pt; text-align: right; vertical-align: top; }
  .content th { text-align: center; }
  .content td.num { text-align: center; white-space: nowrap; }
  .content tr.total td { font-weight: 800; background: ${color}14; border-top: 1.2pt solid ${color}; }
  .content .closing { font-weight: 700; }
  .content figure.letter-img { margin: .3em 0 .9em; text-align: center; break-inside: avoid; }
  .content figure.letter-img.align-right { text-align: right; }
  .content figure.letter-img.align-left { text-align: left; }
  .content figure.letter-img img { display: inline-block; max-width: 100%; height: auto; max-height: 300pt; object-fit: contain; border-radius: 2pt; }
  .content figure.letter-img figcaption { margin-top: .25em; font-size: .8em; color: #555; text-align: center; line-height: 1.4; }
  .sign-wrap { position: absolute; inset: 0; pointer-events: none; }
  .sign { position: absolute; left: 30pt; width: 175pt; top: var(--sign-top-max, 650pt); height: auto; text-align: center; font-size: 13pt; line-height: 1.45; overflow: visible; z-index: 2; }
  .sign .sn, .sign .st { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; position: relative; z-index: 1; }
  /* التوقيع يجلس على سطر النقاط بدون تداخل مع الاسم أو الصفة، والختم بمقاس واقعي متوازن 30 مم */
  .sign .sig-line { position: relative; height: 34pt; }
  .sign.stamp-only-sign .sig-line { height: 24pt; }
  .sign.sig-only-sign .sig-line { height: 28pt; }
  .sign.sig-only-sign .sig-line .sig-img { max-height: 24pt; }
  .sign.plain-sign .sig-line { height: 16pt; }
  .sign .sig-line .sig-img { position: absolute; left: 50%; bottom: -2pt; transform: translate(calc(-50% + var(--sig-dx, 0pt)), var(--sig-dy, 0pt)) rotate(var(--sig-rot, 0deg)); transform-origin: center bottom; max-height: 28pt; max-width: 120pt; object-fit: contain; mix-blend-mode: multiply; filter: contrast(1.4) saturate(1.15); z-index: 4; }
  .sign .dots { position: absolute; left: 0; right: 0; bottom: 0; line-height: 1; letter-spacing: 1px; color: #555; font-size: 11pt; z-index: 1; }
  /* الختم بمقاس 30 مم يبدأ أسفل كلمة الصفة بمسافة آمنة ولا يتجاوز خط التذييل */
  .sign .sig-line .stamp { position: absolute; left: 50%; top: 5pt; width: 30mm; height: 30mm; object-fit: contain; mix-blend-mode: multiply; opacity: .88; image-rendering: auto; transform: translate(calc(-50% + var(--stamp-dx, 0pt)), var(--stamp-dy, 0pt)) rotate(var(--stamp-rot, 0deg)); transform-origin: center center; z-index: 3; }
  .sign.stamp-only-sign .sig-line .stamp { top: 4pt; }
  .footer-date { position: absolute; right: 28pt; top: calc(var(--sign-top-max, 650pt) + 4pt); display: inline-flex; align-items: baseline; gap: 6pt; font-size: 11.5pt; line-height: 1.4; color: #1f1d1e; z-index: 2; }
  .footer-date-lbl { font-weight: 700; color: #524e51; }
  .footer-date-val { font-family: '${numFont}', '${font}', sans-serif; font-weight: 700; direction: ltr; unicode-bidi: isolate; display: inline-flex; align-items: baseline; gap: 3pt; }
  .fd-sep { color: #807b80; font-weight: 400; }
  .fd-blank { display: inline-block; width: 20pt; border-bottom: .8pt dotted #6b666a; height: .9em; }
  .footer-date-flow { margin-top: 14pt; text-align: right; break-inside: avoid; }
  .footer-date-flow .footer-date { position: static; }
  .short-letter .sign-wrap { inset: auto; top: var(--letter-sign-top); left: 28pt; right: 28pt; height: auto; }
  .short-letter .sign { position: absolute; left: 2pt; top: 0; width: 175pt; height: auto; overflow: visible; }
  .short-letter .footer-date { top: 4pt; right: 0; }
  .pno { position: absolute; left: 0; right: 0; top: 750pt; text-align: center; font-size: 8pt; color: #777; }
  /* طباعة الترويسة فقط (بدون نصوص): لا عدّاد صفحات */
  [data-mode="background"] .pno { display: none; }
  @media screen { body { background: #e9e9e9; padding: 8mm 0; } .paper { box-shadow: 0 2px 18px rgba(0,0,0,.18); } .paper + .paper { margin-top: 8mm; } }
</style></head><body>
${pagesHtml}
<script>${fitTextScript}
${script}
</script>
</body></html>`;
}
