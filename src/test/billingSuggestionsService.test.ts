import { describe, it, expect } from 'vitest';
import {
  normalizeBankName,
  normalizeArabicKey,
  cleanReceiverName,
  organizeBankSuggestions,
  organizeReceiverSuggestions,
  STANDARD_LIBYAN_BANKS,
} from '@/services/billingSuggestionsService';

describe('billingSuggestionsService', () => {
  it('correctly normalizes various forms of Libyan bank names', () => {
    expect(normalizeBankName('الجمهورية')).toBe('مصرف الجمهورية');
    expect(normalizeBankName('مصرف الجمهوريه')).toBe('مصرف الجمهورية');
    expect(normalizeBankName('بنك الجمهورية')).toBe('مصرف الجمهورية');
    expect(normalizeBankName('التجارة والتنمية')).toBe('مصرف التجارة والتنمية');
    expect(normalizeBankName('مصرف التجاره والتنميه')).toBe('مصرف التجارة والتنمية');
    expect(normalizeBankName('الوحدة')).toBe('مصرف الوحدة');
    expect(normalizeBankName('مصرف الوحده')).toBe('مصرف الوحدة');
    expect(normalizeBankName('المصرف التجاري الوطني')).toBe('المصرف التجاري الوطني');
    expect(normalizeBankName('التجاري الوطني')).toBe('المصرف التجاري الوطني');
    expect(normalizeBankName('شمال افريقيا')).toBe('مصرف شمال أفريقيا');
    expect(normalizeBankName('الامان')).toBe('مصرف الأمان');
    expect(normalizeBankName('السراي')).toBe('مصرف السراي للتجارة والاستثمار');
    expect(normalizeBankName('ATIB')).toBe('مصرف السراي للتجارة والاستثمار');
  });

  it('preserves clean custom bank names if not in standard list', () => {
    expect(normalizeBankName('  بنك تونس الدولي  ')).toBe('بنك تونس الدولي');
  });

  it('normalizes Arabic keys for grouping and matching', () => {
    expect(normalizeArabicKey('أحمد')).toBe('احمد');
    expect(normalizeArabicKey('فاطمة')).toBe('فاطمه');
    expect(normalizeArabicKey('عليّ')).toBe('علي');
    expect(normalizeArabicKey('  محمد   علي  ')).toBe('محمد علي');
  });

  it('cleans receiver names and excludes noise words', () => {
    expect(cleanReceiverName('   محمود الفرجاني   ')).toBe('محمود الفرجاني');
    expect(cleanReceiverName('')).toBeNull();
    expect(cleanReceiverName('---')).toBeNull();
    expect(cleanReceiverName('لا يوجد')).toBeNull();
    expect(cleanReceiverName('نقدا')).toBeNull();
    expect(cleanReceiverName('12345')).toBeNull();
  });

  it('organizes bank suggestions with frequently used banks at the top', () => {
    const raw = [
      'الجمهورية',
      'مصرف الجمهوريه',
      'الجمهورية',
      'مصرف الامان',
      'الامان',
      'مصرف التجارة والتنمية',
    ];

    const result = organizeBankSuggestions(raw);
    expect(result.length).toBeGreaterThanOrEqual(STANDARD_LIBYAN_BANKS.length);
    // الأكثر استخداماً (مصرف الجمهورية = 3)
    expect(result[0].value).toBe('مصرف الجمهورية');
    expect(result[0].count).toBe(3);
    expect(result[0].group).toBe('frequent');

    // الثاني (مصرف الأمان = 2)
    expect(result[1].value).toBe('مصرف الأمان');
    expect(result[1].count).toBe(2);
  });

  it('organizes receiver suggestions, deduplicates variations, and prioritizes employees', () => {
    const rawReceivers = [
      'أحمد محمد',
      'احمد محمد',
      'أحمد محمد',
      'سالم علي',
      'طارق محمود',
    ];
    const employees = ['سالم علي', 'مصطفى كمال'];

    const result = organizeReceiverSuggestions(rawReceivers, employees);

    // سالم علي هو موظف
    const salem = result.find((r) => r.value === 'سالم علي');
    expect(salem).toBeDefined();
    expect(salem?.group).toBe('employees');

    // أحمد محمد تم توحيده وحساب تكراره (3 مرات)
    const ahmed = result.find((r) => normalizeArabicKey(r.value) === 'احمد محمد');
    expect(ahmed).toBeDefined();
    expect(ahmed?.count).toBe(3);
    expect(ahmed?.group).toBe('frequent');
  });
});
