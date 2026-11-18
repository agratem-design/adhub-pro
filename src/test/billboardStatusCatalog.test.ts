import { describe, it, expect } from 'vitest';
import {
  buildBillboardStatusUpdate,
  groupStatusOptions,
  isHiddenFromAvailable,
  isRemovalStatusValue,
  mergeStatusOptions,
  statusGroupOf,
  visibilityValueOnSave,
} from '@/lib/billboardStatusCatalog';

describe('billboardStatusCatalog — الإخفاء هو المانع الوحيد', () => {
  it('يصنّف الحالات في مجموعات', () => {
    expect(statusGroupOf('operational')).toBe('ok');
    expect(statusGroupOf('')).toBe('ok');
    expect(statusGroupOf('maintenance')).toBe('maintenance');
    expect(statusGroupOf('torn')).toBe('maintenance');
    expect(statusGroupOf('removed')).toBe('removal');
    expect(statusGroupOf('لم يتم التركيب')).toBe('removal');
    expect(statusGroupOf('تحتاج إزالة لغرض التطوير')).toBe('removal'); // بالهمزة
    expect(statusGroupOf('حالة مخصصة')).toBe('other');
  });

  it('يدمج الحالات المخصصة مع الافتراضية دون فقدها', () => {
    const opts = mergeStatusOptions([{ name: 'removed', label: 'أُزيلت', color: '#000' }, { name: 'حالة مخصصة' }]);
    expect(opts.find((o) => o.value === 'removed')?.label).toBe('أُزيلت');
    expect(opts.find((o) => o.value === 'maintenance')).toBeTruthy();
    expect(groupStatusOptions(opts).map((g) => g.group)).toEqual(['ok', 'maintenance', 'removal', 'other']);
  });

  it('قيمة الإظهار عند الحفظ', () => {
    expect(visibilityValueOnSave(true, 'operational', null)).toBe(false);
    expect(visibilityValueOnSave(false, 'removed', false)).toBe(true); // إزالة مع إظهار صريح
    expect(visibilityValueOnSave(false, 'maintenance', false)).toBe(null);
    expect(visibilityValueOnSave(false, 'operational', true)).toBe(true); // يحافظ على الإظهار القسري
  });

  it('لا يكتب Status = إزالة، وينظّف القيمة القديمة عند الرجوع', () => {
    const toRemoval = buildBillboardStatusUpdate({ status: 'removed', hide: true, billboard: { Status: 'محجوز' } });
    expect(toRemoval).toEqual({ maintenance_status: 'removed', is_visible_in_available: false });

    const restore = buildBillboardStatusUpdate({ status: 'operational', hide: false, billboard: { Status: 'إزالة', is_visible_in_available: false } });
    expect(restore).toEqual({ maintenance_status: 'operational', is_visible_in_available: null, Status: 'متاح' });
  });

  it('الإزالة مخفية افتراضياً، والصيانة لا تُخفي', () => {
    expect(isHiddenFromAvailable({ maintenance_status: 'removed' })).toBe(true);
    expect(isHiddenFromAvailable({ maintenance_status: 'removed', is_visible_in_available: true })).toBe(false);
    expect(isHiddenFromAvailable({ maintenance_status: 'maintenance' })).toBe(false);
    expect(isHiddenFromAvailable({ maintenance_status: 'operational', is_visible_in_available: false })).toBe(true);
    expect(isHiddenFromAvailable({ maintenance_status: 'operational', maintenance_type: 'تمت الإزالة' })).toBe(false);
    expect(isRemovalStatusValue('removed')).toBe(true);
    expect(isRemovalStatusValue('maintenance')).toBe(false);
  });
});
