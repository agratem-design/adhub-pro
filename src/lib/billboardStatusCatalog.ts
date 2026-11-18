/**
 * كتالوج حالات اللوحة — مصدر واحد للحوارات (فردي/جماعي).
 * القاعدة: الحالة للعرض فقط. الإخفاء من المتاح (is_visible_in_available) هو ما يُخفي.
 * اختيار حالة إزالة يفعّل الإخفاء تلقائياً، ويمكن إلغاؤه يدوياً.
 */
import { checkMaintenanceOrRemoval, isBillboardAdminHidden } from '@/services/billboardAvailabilityService';

export type StatusGroup = 'ok' | 'maintenance' | 'removal' | 'other';

export interface StatusOption {
  value: string;
  label: string;
  color: string;
  group: StatusGroup;
}

export const STATUS_GROUP_LABELS: Record<StatusGroup, string> = {
  ok: 'تشغيلية',
  maintenance: 'صيانة — تبقى في المتاح',
  removal: 'إزالة — تُخفى من المتاح',
  other: 'حالات مخصصة',
};

export const STATUS_GROUP_ORDER: StatusGroup[] = ['ok', 'maintenance', 'removal', 'other'];

const DEFAULTS: Omit<StatusOption, 'group'>[] = [
  { value: 'operational', label: 'بحالة جيدة', color: '#22c55e' },
  { value: 'maintenance', label: 'قيد الصيانة', color: '#f59e0b' },
  { value: 'repair_needed', label: 'تحتاج إصلاح', color: '#ef4444' },
  { value: 'out_of_service', label: 'خارج الخدمة', color: '#dc2626' },
  { value: 'متضررة اللوحة', label: 'متضررة اللوحة', color: '#ea580c' },
  { value: 'تحتاج ازالة لغرض التطوير', label: 'تحتاج إزالة للتطوير', color: '#d97706' },
  { value: 'لم يتم التركيب', label: 'لم يتم التركيب', color: '#9333ea' },
  { value: 'removed', label: 'تمت الإزالة', color: '#64748b' },
];

export function isRemovalStatusValue(value: string | null | undefined): boolean {
  if (!value) return false;
  return checkMaintenanceOrRemoval({ maintenance_status: value }).isRemoved;
}

export function statusGroupOf(value: string | null | undefined): StatusGroup {
  const v = String(value || '').trim();
  if (!v || v === 'operational') return 'ok';
  if (isRemovalStatusValue(v)) return 'removal';
  if (v === 'torn' || checkMaintenanceOrRemoval({ maintenance_status: v }).isMaintenance) return 'maintenance';
  return 'other';
}

/** يدمج الحالات المحفوظة في قاعدة البيانات مع الافتراضية (الافتراضية دائماً موجودة). */
export function mergeStatusOptions(dynamic: Array<{ name: string; label?: string | null; color?: string | null }> = []): StatusOption[] {
  const byValue = new Map<string, Omit<StatusOption, 'group'>>();
  DEFAULTS.forEach((d) => byValue.set(d.value, d));
  dynamic.forEach((s) => {
    if (!s?.name) return;
    const prev = byValue.get(s.name);
    byValue.set(s.name, { value: s.name, label: s.label || prev?.label || s.name, color: s.color || prev?.color || '#6b7280' });
  });
  return [...byValue.values()].map((o) => ({ ...o, group: statusGroupOf(o.value) }));
}

export function groupStatusOptions(options: StatusOption[]): Array<{ group: StatusGroup; items: StatusOption[] }> {
  return STATUS_GROUP_ORDER
    .map((group) => ({ group, items: options.filter((o) => o.group === group) }))
    .filter((g) => g.items.length > 0);
}

export const isHiddenFromAvailable = isBillboardAdminHidden;

/**
 * قيمة is_visible_in_available عند الحفظ:
 * - إخفاء ← false
 * - إظهار وحالة إزالة ← true (إظهار صريح، لأن الإزالة مخفية افتراضياً)
 * - إظهار وحالة عادية ← يبقى true إن كان (إظهار تسويقي قسري)، وإلا null
 */
export function visibilityValueOnSave(hide: boolean, status: string, current: boolean | null | undefined): boolean | null {
  if (hide) return false;
  if (isRemovalStatusValue(status)) return true;
  return current === true ? true : null;
}

/** حقول تحديث حالة لوحة واحدة (بدون الكتابة فوق حقل Status الخاص بالإيجار). */
export function buildBillboardStatusUpdate(params: {
  status: string;
  hide: boolean;
  billboard: any;
}): Record<string, any> {
  const { status, hide, billboard } = params;
  const update: Record<string, any> = {
    maintenance_status: status,
    is_visible_in_available: visibilityValueOnSave(hide, status, billboard?.is_visible_in_available),
  };
  // تنظيف القيمة القديمة: كانت الإزالة تكتب Status = «إزالة»
  const legacyStatus = String(billboard?.Status ?? '').trim();
  if (!isRemovalStatusValue(status) && (legacyStatus === 'إزالة' || legacyStatus === 'ازالة')) {
    update.Status = 'متاح';
  }
  return update;
}
