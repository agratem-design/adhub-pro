import { supabase } from '@/integrations/supabase/client';

export interface SuggestionOption {
  value: string;
  label: string;
  group?: 'frequent' | 'standard' | 'employees' | 'custom';
  badge?: string;
  count?: number;
}

/**
 * 🏛️ القائمة المرجعية الموحدة للمصارف الليبية الشائعة
 */
export const STANDARD_LIBYAN_BANKS: readonly string[] = [
  'مصرف الجمهورية',
  'مصرف التجارة والتنمية',
  'مصرف الوحدة',
  'المصرف التجاري الوطني',
  'مصرف الصحاري',
  'مصرف شمال أفريقيا',
  'مصرف الأمان',
  'مصرف النوران',
  'المصرف الإسلامي الليبي',
  'مصرف الواحة',
  'مصرف اليقين',
  'مصرف السراي للتجارة والاستثمار',
  'المصرف التجاري العربي',
  'مصرف الخليج الأول الليبي',
  'المصرف الليبي الخارجي',
  'مصرف الوفاء',
  'مصرف الإجماع العربي',
  'المصرف المتحد للتجارة والاستثمار',
];

/**
 * قاموس التوحيد الذكي لأسماء المصارف
 * يدمج الصيغ المختلفة (مع/بدون كلمة مصرف، الأخطاء الإملائية الشائعة) في اسم موحد ومعتمد
 */
const BANK_CANONICAL_MAP: Array<{ pattern: RegExp; canonical: string }> = [
  { pattern: /جمهور/i, canonical: 'مصرف الجمهورية' },
  { pattern: /تجار.*تنم|تنم.*تجار/i, canonical: 'مصرف التجارة والتنمية' },
  { pattern: /وحد/i, canonical: 'مصرف الوحدة' },
  { pattern: /تجار.*وطن|وطن.*تجار/i, canonical: 'المصرف التجاري الوطني' },
  { pattern: /صحار/i, canonical: 'مصرف الصحاري' },
  { pattern: /شمال.*[اإأآ]فريق/i, canonical: 'مصرف شمال أفريقيا' },
  { pattern: /[اإأآ]مان/i, canonical: 'مصرف الأمان' },
  { pattern: /نوران/i, canonical: 'مصرف النوران' },
  { pattern: /[اإأآ]سلام.*ليب|ليب.*[اإأآ]سلام/i, canonical: 'المصرف الإسلامي الليبي' },
  { pattern: /واح/i, canonical: 'مصرف الواحة' },
  { pattern: /يقين/i, canonical: 'مصرف اليقين' },
  { pattern: /سراي|atib|[اإأآ]تيب/i, canonical: 'مصرف السراي للتجارة والاستثمار' },
  { pattern: /تجار.*عرب/i, canonical: 'المصرف التجاري العربي' },
  { pattern: /خليج.*[اإأآ]ول/i, canonical: 'مصرف الخليج الأول الليبي' },
  { pattern: /ليب.*خارج|خارج.*ليب/i, canonical: 'المصرف الليبي الخارجي' },
  { pattern: /وفا[ءء]?/i, canonical: 'مصرف الوفاء' },
  { pattern: /[اإأآ]جماع/i, canonical: 'مصرف الإجماع العربي' },
  { pattern: /متحد/i, canonical: 'المصرف المتحد للتجارة والاستثمار' },
];

/**
 * توحيد اسم المصرف وإعادته للصيغة المعيارية
 */
export function normalizeBankName(raw: string): string {
  if (!raw) return '';
  const trimmed = raw.trim().replace(/\s+/g, ' ');
  for (const item of BANK_CANONICAL_MAP) {
    if (item.pattern.test(trimmed)) {
      return item.canonical;
    }
  }
  return trimmed;
}

/**
 * مفتاح بحث وتوحيد للنصوص العربية
 */
export function normalizeArabicKey(text: string): string {
  return (text || '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[\u064B-\u065F\u0640]/g, '') // إزالة التشكيل والتطويل
    .replace(/[^\u0600-\u06FFa-zA-Z0-9\s]/g, '');
}

const INVALID_RECEIVER_KEYWORDS = new Set([
  'لا يوجد',
  'بدون',
  'غير محدد',
  'نقدا',
  'نقد',
  'كاش',
  'شيك',
  'حوالة',
  'تحويل',
  'سداد',
  'دفعة',
  'فاتورة',
  'none',
  'null',
  'undefined',
  'test',
  'تجربة',
]);

/**
 * تنظيف والتحقق من اسم المستلم
 */
export function cleanReceiverName(raw: string): string | null {
  if (!raw) return null;
  const trimmed = raw
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/^[-_.:;,/\\ ]+|[-_.:;,/\\ ]+$/g, '');
  if (trimmed.length < 2) return null;
  // رفض إذا كانت أرقاماً أو رموزاً فقط
  if (/^[\d\s\-_.:;,/\\#@!%&*()]+$/.test(trimmed)) return null;
  if (INVALID_RECEIVER_KEYWORDS.has(trimmed.toLowerCase())) return null;
  return trimmed;
}

const STORAGE_KEY_BANKS = 'adhub_curated_banks_v2';
const STORAGE_KEY_RECEIVERS = 'adhub_curated_receivers_v2';

/**
 * قراءة خيارات المصارف المخزنة محلياً للاستجابة اللحظية
 */
export function getCachedBankSuggestions(): SuggestionOption[] {
  if (typeof window === 'undefined') {
    return STANDARD_LIBYAN_BANKS.map((b) => ({ value: b, label: b, group: 'standard' }));
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY_BANKS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // fallback
  }
  return STANDARD_LIBYAN_BANKS.map((b) => ({ value: b, label: b, group: 'standard' }));
}

/**
 * قراءة خيارات المستلمين المخزنة محلياً للاستجابة اللحظية
 */
export function getCachedReceiverSuggestions(): SuggestionOption[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY_RECEIVERS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // fallback
  }
  return [];
}

/**
 * تنظيم وتوحيد قائمة المصارف المستخرجة من قاعدة البيانات
 */
export function organizeBankSuggestions(rawEntries: Array<string | null | undefined>): SuggestionOption[] {
  const bankCounts = new Map<string, number>();

  // إحصاء المصارف وتوحيدها
  rawEntries.forEach((entry) => {
    if (!entry) return;
    const canonical = normalizeBankName(entry);
    if (canonical) {
      bankCounts.set(canonical, (bankCounts.get(canonical) || 0) + 1);
    }
  });

  const standardSet = new Set<string>(STANDARD_LIBYAN_BANKS);
  const result: SuggestionOption[] = [];

  // 1. المصارف الأكثر استخداماً (المسجلة في عمليات سابقة)
  const usedBanks = Array.from(bankCounts.entries())
    .sort((a, b) => b[1] - a[1]);

  usedBanks.forEach(([bank, count]) => {
    result.push({
      value: bank,
      label: bank,
      group: 'frequent',
      badge: `${count} سابقة`,
      count,
    });
  });

  // 2. باقي المصارف الليبية المعتمدة التي لم تستخدم بعد
  STANDARD_LIBYAN_BANKS.forEach((bank) => {
    if (!bankCounts.has(bank)) {
      result.push({
        value: bank,
        label: bank,
        group: 'standard',
        count: 0,
      });
    }
  });

  // حفظ في التخزين المحلي
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(STORAGE_KEY_BANKS, JSON.stringify(result));
    } catch {
      // ignore
    }
  }

  return result;
}

/**
 * تنظيم وتوحيد قائمة المستلمين السابقة بدقة واختصار
 * تحصر الخيارات في الأسماء المحددة الشائعة والموظفين دون تشويش
 */
export function organizeReceiverSuggestions(
  rawReceivers: Array<string | null | undefined>,
  employeeNames: Array<string | null | undefined> = []
): SuggestionOption[] {
  const groups = new Map<string, { canonical: string; count: number; isEmployee: boolean }>();

  // تسجيل الموظفين المعتمدين أولاً
  employeeNames.forEach((emp) => {
    const cleaned = cleanReceiverName(emp || '');
    if (!cleaned) return;
    const key = normalizeArabicKey(cleaned);
    if (!groups.has(key)) {
      groups.set(key, { canonical: cleaned, count: 0, isEmployee: true });
    } else {
      const g = groups.get(key)!;
      g.isEmployee = true;
    }
  });

  // إحصاء المدخلات السابقة وتوحيدها
  rawReceivers.forEach((raw) => {
    const cleaned = cleanReceiverName(raw || '');
    if (!cleaned) return;
    const key = normalizeArabicKey(cleaned);
    const existing = groups.get(key);
    if (existing) {
      existing.count += 1;
      // ترجيح الصيغة التي تحتوي على همزات أدق
      if (/[أإآ]/.test(cleaned) && !/[أإآ]/.test(existing.canonical)) {
        existing.canonical = cleaned;
      }
    } else {
      groups.set(key, { canonical: cleaned, count: 1, isEmployee: false });
    }
  });

  // فرز الخيارات: الأكثر تكراراً والموظفين أولاً
  const sorted = Array.from(groups.values()).sort((a, b) => {
    // الموظف المتكرر أولاً
    if (a.isEmployee && !b.isEmployee) return -1;
    if (!a.isEmployee && b.isEmployee) return 1;
    return b.count - a.count;
  });

  // تحديد القائمة بحد أقصى (20 اسماً معتمداً) لمنع الفوضى وتسهيل الاختيار الموحد
  const curated = sorted.slice(0, 20).map((item) => {
    let group: 'employees' | 'frequent' | 'custom' = 'custom';
    let badge: string | undefined;

    if (item.isEmployee) {
      group = 'employees';
      badge = item.count > 0 ? `موظف (${item.count})` : 'موظف';
    } else if (item.count > 1) {
      group = 'frequent';
      badge = `${item.count} مرات`;
    }

    return {
      value: item.canonical,
      label: item.canonical,
      group,
      badge,
      count: item.count,
    };
  });

  // حفظ في التخزين المحلي
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(STORAGE_KEY_RECEIVERS, JSON.stringify(curated));
    } catch {
      // ignore
    }
  }

  return curated;
}

/**
 * جلب وتحديث الخيارات المعتمدة من قاعدة البيانات في الخلفية
 */
export async function refreshFinancialSuggestions(): Promise<{
  banks: SuggestionOption[];
  receivers: SuggestionOption[];
}> {
  try {
    const [paymentsRes, expensesRes, employeesRes] = await Promise.all([
      supabase
        .from('customer_payments')
        .select('source_bank, destination_bank, receiver_name')
        .order('created_at', { ascending: false })
        .limit(400),
      supabase
        .from('expenses')
        .select('receiver_name')
        .order('created_at', { ascending: false })
        .limit(300),
      supabase
        .from('employees')
        .select('name')
        .eq('status', 'نشط')
        .limit(100),
    ]);

    const bankList: string[] = [];
    const receiverList: string[] = [];

    if (paymentsRes.data) {
      paymentsRes.data.forEach((p: any) => {
        if (p.source_bank) bankList.push(p.source_bank);
        if (p.destination_bank) bankList.push(p.destination_bank);
        if (p.receiver_name) receiverList.push(p.receiver_name);
      });
    }

    if (expensesRes.data) {
      expensesRes.data.forEach((e: any) => {
        if (e.receiver_name) receiverList.push(e.receiver_name);
      });
    }

    const employeeNames = (employeesRes.data || []).map((emp: any) => emp.name);

    const banks = organizeBankSuggestions(bankList);
    const receivers = organizeReceiverSuggestions(receiverList, employeeNames);

    return { banks, receivers };
  } catch (err) {
    console.warn('تعذر تحديث اقتراحات المصارف والمستلمين من السحابة:', err);
    return {
      banks: getCachedBankSuggestions(),
      receivers: getCachedReceiverSuggestions(),
    };
  }
}

/**
 * تسجيل مدخل جديد محلياً فور إدخاله ليكون متاحاً في الاقتراحات القادمة
 */
export function recordRecentSuggestion(type: 'bank' | 'receiver', rawValue: string) {
  if (!rawValue || typeof window === 'undefined') return;
  const value = type === 'bank' ? normalizeBankName(rawValue) : cleanReceiverName(rawValue);
  if (!value) return;

  try {
    const key = type === 'bank' ? STORAGE_KEY_BANKS : STORAGE_KEY_RECEIVERS;
    const existing = JSON.parse(localStorage.getItem(key) || '[]') as SuggestionOption[];
    const idx = existing.findIndex((item) => normalizeArabicKey(item.value) === normalizeArabicKey(value));

    if (idx >= 0) {
      existing[idx].count = (existing[idx].count || 0) + 1;
      existing[idx].badge = `${existing[idx].count} سابقة`;
      existing[idx].group = 'frequent';
      // نقل للأمام
      const item = existing.splice(idx, 1)[0];
      existing.unshift(item);
    } else {
      existing.unshift({
        value,
        label: value,
        group: 'frequent',
        badge: 'جديد',
        count: 1,
      });
    }

    localStorage.setItem(key, JSON.stringify(existing.slice(0, 25)));
  } catch {
    // ignore
  }
}
