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
  'حساب الزبون',
  'مصرف الجمهورية',
  'مصرف التجارة والتنمية',
  'مصرف الوحدة',
  'المصرف التجاري الوطني',
  'مصرف الصحاري',
  'مصرف شمال أفريقيا',
  'مصرف الأندلس',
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
 * 🏦 القائمة الثابتة المعتمدة لحسابات الاستلام (المصرف المحول إليه)
 * محصورة في الخيارات الموحدة لمنع تكرار الإدخالات باختلاف الكتابة
 */
export const STANDARD_DESTINATION_ACCOUNTS: readonly string[] = [
  'حساب الفارس الذهبي الجمهورية',
  'حساب الفارس الذهبي الإسلامي',
  'حساب الفارس الذهبي',
  'حساب جمال الإسلامي',
  'حساب جمال الجمهورية',
  'حساب جمال التجارة والتنمية',
  'حساب جمال الهاشمي',
  'حساب عبدالملك اليقين',
  'حساب عبدالملك الأندلس',
  'حساب عبدالملك',
  'حساب البحباح',
  'مصرف الجمهورية',
  'المصرف الإسلامي الليبي',
  'مصرف التجارة والتنمية',
  'مصرف اليقين',
  'مصرف الأندلس',
  'مصرف الوحدة',
];

/**
 * قاموس التوحيد الذكي لأسماء المصارف (المصرف المحول منه)
 * يدمج الصيغ المختلفة (مع/بدون كلمة مصرف، الأخطاء الإملائية الشائعة) في اسم موحد ومعتمد
 */
const BANK_CANONICAL_MAP: Array<{ pattern: RegExp; canonical: string }> = [
  { pattern: /زبون|زبن|حسابه/i, canonical: 'حساب الزبون' },
  { pattern: /جمهور/i, canonical: 'مصرف الجمهورية' },
  { pattern: /تجار.*تنم|تنم.*تجار/i, canonical: 'مصرف التجارة والتنمية' },
  { pattern: /وحد/i, canonical: 'مصرف الوحدة' },
  { pattern: /تجار.*وطن|وطن.*تجار/i, canonical: 'المصرف التجاري الوطني' },
  { pattern: /صحار/i, canonical: 'مصرف الصحاري' },
  { pattern: /شمال.*[اإأآ]فريق|شمال.*افرق/i, canonical: 'مصرف شمال أفريقيا' },
  { pattern: /[اإأآ]ندلس|انلدس/i, canonical: 'مصرف الأندلس' },
  { pattern: /[اإأآ]مان/i, canonical: 'مصرف الأمان' },
  { pattern: /نوران/i, canonical: 'مصرف النوران' },
  { pattern: /[اإأآ]سلام.*ليب|ليب.*[اإأآ]سلام|^[اإأآ]?لمصرف\s*[اإأآ]?ل?[اإأآ]سلام|^[اإأآ]سلامي$/i, canonical: 'المصرف الإسلامي الليبي' },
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
 * قاموس التوحيد الذكي لحسابات الاستلام (المصرف المحول إليه)
 * يطابق الحسابات المحددة (الشركة / الأشخاص + المصرف) قبل المصارف العامة
 */
const DESTINATION_ACCOUNT_CANONICAL_MAP: Array<{ pattern: RegExp; canonical: string }> = [
  // حسابات الفارس الذهبي
  { pattern: /(فارس|شرك[ةه]).*(جمهور|جمعور)|(جمهور|جمعور).*(فارس|شرك[ةه])/i, canonical: 'حساب الفارس الذهبي الجمهورية' },
  { pattern: /(فارس|شرك[ةه]).*([اإأآ]?سلام|لسللم)|([اإأآ]?سلام|لسللم).*(فارس|شرك[ةه])/i, canonical: 'حساب الفارس الذهبي الإسلامي' },
  { pattern: /^(حساب\s*)?(ال)?فارس(\s*الذهبي)?$|^(حساب\s*)?الشرك[ةه]$/i, canonical: 'حساب الفارس الذهبي' },

  // حسابات جمال
  { pattern: /جمال.*([اإأآ]?سلام|لسللم)|([اإأآ]?سلام|لسللم).*جمال/i, canonical: 'حساب جمال الإسلامي' },
  { pattern: /جمال.*(جمهور|جمعور)|(جمهور|جمعور).*جمال/i, canonical: 'حساب جمال الجمهورية' },
  { pattern: /جمال.*تجار|تجار.*جمال/i, canonical: 'حساب جمال التجارة والتنمية' },
  { pattern: /جمال|زحيلق|ازحيلق/i, canonical: 'حساب جمال الهاشمي' },

  // حسابات عبدالملك
  { pattern: /عبد\s*ا?لملك.*يقين|يقين.*عبد\s*ا?لملك/i, canonical: 'حساب عبدالملك اليقين' },
  { pattern: /عبد\s*ا?لملك.*[اإأآ]ندلس|[اإأآ]ندلس.*عبد\s*ا?لملك/i, canonical: 'حساب عبدالملك الأندلس' },
  { pattern: /عبد\s*ا?لملك/i, canonical: 'حساب عبدالملك' },

  // حساب البحباح
  { pattern: /بحباح/i, canonical: 'حساب البحباح' },

  // المصارف العامة
  { pattern: /جمهور|جمعور/i, canonical: 'مصرف الجمهورية' },
  { pattern: /[اإأآ]?سلام|سلامي|لسللم/i, canonical: 'المصرف الإسلامي الليبي' },
  { pattern: /تجار.*تنم|تنم.*تجار/i, canonical: 'مصرف التجارة والتنمية' },
  { pattern: /يقين/i, canonical: 'مصرف اليقين' },
  { pattern: /[اإأآ]ندلس|انلدس/i, canonical: 'مصرف الأندلس' },
  { pattern: /وحد/i, canonical: 'مصرف الوحدة' },
];

/**
 * توحيد اسم المصرف (المحول منه) وإعادته للصيغة المعيارية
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
 * توحيد اسم حساب الاستلام (المحول إليه) وإعادته للصيغة الثابتة المعتمدة
 */
export function normalizeDestinationBankName(raw: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim().replace(/\s+/g, ' ');
  // التحقق من التطابق المباشر مع القائمة الثابتة أولاً
  const exact = STANDARD_DESTINATION_ACCOUNTS.find((acc) => acc === trimmed);
  if (exact) return exact;
  for (const item of DESTINATION_ACCOUNT_CANONICAL_MAP) {
    if (item.pattern.test(trimmed)) {
      return item.canonical;
    }
  }
  return null;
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

const STORAGE_KEY_BANKS = 'adhub_curated_banks_v3';
const STORAGE_KEY_DEST_BANKS = 'adhub_curated_dest_banks_v3';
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
 * قراءة خيارات حسابات الاستلام (المحول إليه) الثابتة المخزنة محلياً
 */
export function getCachedDestinationBankSuggestions(): SuggestionOption[] {
  if (typeof window === 'undefined') {
    return STANDARD_DESTINATION_ACCOUNTS.map((b) => ({ value: b, label: b, group: 'standard' }));
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY_DEST_BANKS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // fallback
  }
  return STANDARD_DESTINATION_ACCOUNTS.map((b) => ({ value: b, label: b, group: 'standard' }));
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
 * تنظيم وتوحيد قائمة حسابات الاستلام (المحول إليه) وحصرها في الخيارات الثابتة المعتمدة فقط
 */
export function organizeDestinationBankSuggestions(
  rawEntries: Array<string | null | undefined>
): SuggestionOption[] {
  const counts = new Map<string, number>();

  rawEntries.forEach((entry) => {
    if (!entry) return;
    const canonical = normalizeDestinationBankName(entry);
    if (canonical) {
      counts.set(canonical, (counts.get(canonical) || 0) + 1);
    }
  });

  const result: SuggestionOption[] = [];

  // 1. الحسابات الثابتة المستخدمة مرتبة حسب الأكثر استخداماً
  const usedAccounts = STANDARD_DESTINATION_ACCOUNTS
    .filter((acc) => (counts.get(acc) || 0) > 0)
    .sort((a, b) => (counts.get(b) || 0) - (counts.get(a) || 0));

  usedAccounts.forEach((acc) => {
    const count = counts.get(acc) || 0;
    result.push({
      value: acc,
      label: acc,
      group: 'frequent',
      badge: `${count} سابقة`,
      count,
    });
  });

  // 2. باقي الحسابات الثابتة المعتمدة
  STANDARD_DESTINATION_ACCOUNTS.forEach((acc) => {
    if (!counts.has(acc)) {
      result.push({
        value: acc,
        label: acc,
        group: 'standard',
        count: 0,
      });
    }
  });

  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(STORAGE_KEY_DEST_BANKS, JSON.stringify(result));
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
  destinationBanks: SuggestionOption[];
  receivers: SuggestionOption[];
}> {
  try {
    const [paymentsRes, expensesRes, employeesRes] = await Promise.all([
      supabase
        .from('customer_payments')
        .select('source_bank, destination_bank, receiver_name')
        .order('created_at', { ascending: false })
        .limit(1000),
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

    const sourceBankList: string[] = [];
    const destinationBankList: string[] = [];
    const receiverList: string[] = [];

    if (paymentsRes.data) {
      paymentsRes.data.forEach((p: any) => {
        if (p.source_bank) sourceBankList.push(p.source_bank);
        if (p.destination_bank) destinationBankList.push(p.destination_bank);
        if (p.receiver_name) receiverList.push(p.receiver_name);
      });
    }

    if (expensesRes.data) {
      expensesRes.data.forEach((e: any) => {
        if (e.receiver_name) receiverList.push(e.receiver_name);
      });
    }

    const employeeNames = (employeesRes.data || []).map((emp: any) => emp.name);

    const banks = organizeBankSuggestions(sourceBankList);
    const destinationBanks = organizeDestinationBankSuggestions(destinationBankList);
    const receivers = organizeReceiverSuggestions(receiverList, employeeNames);

    return { banks, destinationBanks, receivers };
  } catch (err) {
    console.warn('تعذر تحديث اقتراحات المصارف والمستلمين من السحابة:', err);
    return {
      banks: getCachedBankSuggestions(),
      destinationBanks: getCachedDestinationBankSuggestions(),
      receivers: getCachedReceiverSuggestions(),
    };
  }
}

/**
 * تسجيل مدخل جديد محلياً فور إدخاله ليكون متاحاً في الاقتراحات القادمة
 */
export function recordRecentSuggestion(type: 'bank' | 'destination_bank' | 'receiver', rawValue: string) {
  if (!rawValue || typeof window === 'undefined') return;
  const value =
    type === 'bank'
      ? normalizeBankName(rawValue)
      : type === 'destination_bank'
        ? normalizeDestinationBankName(rawValue)
        : cleanReceiverName(rawValue);
  if (!value) return;

  try {
    const key =
      type === 'bank'
        ? STORAGE_KEY_BANKS
        : type === 'destination_bank'
          ? STORAGE_KEY_DEST_BANKS
          : STORAGE_KEY_RECEIVERS;
    const existing = JSON.parse(localStorage.getItem(key) || '[]') as SuggestionOption[];
    const idx = existing.findIndex((item) => normalizeArabicKey(item.value) === normalizeArabicKey(value));

    if (idx >= 0) {
      existing[idx].count = (existing[idx].count || 0) + 1;
      existing[idx].badge = `${existing[idx].count} سابقة`;
      existing[idx].group = 'frequent';
      // نقل للأمام
      const item = existing.splice(idx, 1)[0];
      existing.unshift(item);
    } else if (type !== 'destination_bank') {
      existing.unshift({
        value,
        label: value,
        group: 'frequent',
        badge: 'جديد',
        count: 1,
      });
    }

    localStorage.setItem(key, JSON.stringify(existing.slice(0, 30)));
  } catch {
    // ignore
  }
}
