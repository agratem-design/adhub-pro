import React, { useEffect, useMemo, useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Wrench, Plus, EyeOff, Eye, Loader2, X } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import {
  STATUS_GROUP_LABELS,
  groupStatusOptions,
  isRemovalStatusValue,
  mergeStatusOptions,
} from '@/lib/billboardStatusCatalog';

interface MaintenanceForm {
  status: string;
  type: string;
  description: string;
  priority: string;
  hideFromAvailable: boolean;
}

interface MaintenanceStatusRow {
  id: string;
  name: string;
  label: string;
  color: string;
}

interface MaintenanceDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selectedBillboard: any;
  setSelectedBillboard?: (b: any) => void;
  maintenanceForm: MaintenanceForm;
  setMaintenanceForm: React.Dispatch<React.SetStateAction<MaintenanceForm>>;
  onSubmit: () => Promise<void>;
  loadBillboards?: (opts?: any) => Promise<void>;
  onLocalUpdate?: (id: number | string, updates: Record<string, any>) => void;
}

const PRIORITIES = [
  { value: 'low', label: 'منخفضة' },
  { value: 'normal', label: 'عادية' },
  { value: 'high', label: 'عالية' },
  { value: 'urgent', label: 'عاجلة' },
];

/**
 * نافذة «حالة اللوحة».
 * الحالة للعرض فقط. مفتاح «إخفاء من المتاح» هو ما يُخفي اللوحة،
 * ويُفعَّل تلقائياً عند اختيار حالة إزالة (ويمكن إلغاؤه).
 */
export const MaintenanceDialog: React.FC<MaintenanceDialogProps> = ({
  open,
  onOpenChange,
  selectedBillboard,
  maintenanceForm,
  setMaintenanceForm,
  onSubmit,
}) => {
  const [dynamicStatuses, setDynamicStatuses] = useState<MaintenanceStatusRow[]>([]);
  const [customStatus, setCustomStatus] = useState('');
  const [showCustomInput, setShowCustomInput] = useState(false);
  const [saving, setSaving] = useState(false);
  const [autoHideNote, setAutoHideNote] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      loadStatuses();
      setAutoHideNote(null);
      setShowCustomInput(false);
    } else {
      // تنظيف pointer-events من body بعد إغلاق Radix Dialog لمنع تجميد الواجهة
      const t = setTimeout(() => {
        if (document.body.style.pointerEvents === 'none') document.body.style.pointerEvents = '';
        document.body.style.removeProperty('overflow');
      }, 250);
      return () => clearTimeout(t);
    }
  }, [open]);

  const loadStatuses = async () => {
    const { data } = await supabase.from('maintenance_statuses').select('*').order('created_at');
    if (data) setDynamicStatuses(data as MaintenanceStatusRow[]);
  };

  const options = useMemo(() => mergeStatusOptions(dynamicStatuses), [dynamicStatuses]);
  const grouped = useMemo(() => groupStatusOptions(options), [options]);
  const colorOf = (v: string) => options.find((o) => o.value === v)?.color || '#6b7280';
  const labelOf = (v: string) => options.find((o) => o.value === v)?.label || v;

  const changeStatus = (value: string) => {
    const wasRemoval = isRemovalStatusValue(maintenanceForm.status);
    const isRemoval = isRemovalStatusValue(value);
    setMaintenanceForm((prev) => {
      let hide = prev.hideFromAvailable;
      if (isRemoval && !wasRemoval) hide = true;
      if (!isRemoval && wasRemoval) hide = false;
      return { ...prev, status: value, hideFromAvailable: hide };
    });
    if (isRemoval && !wasRemoval) setAutoHideNote('فُعّل الإخفاء تلقائياً لأن الحالة إزالة. يمكنك إلغاؤه.');
    else if (!isRemoval && wasRemoval) setAutoHideNote('أُلغي الإخفاء تلقائياً لأن الحالة لم تعد إزالة.');
    else setAutoHideNote(null);
  };

  const addCustomStatus = async () => {
    const name = customStatus.trim();
    if (!name) return;
    const existing = options.find((s) => s.value === name || s.label === name);
    if (existing) {
      changeStatus(existing.value);
    } else {
      const { error } = await supabase.from('maintenance_statuses').insert({ name, label: name, color: '#6b7280' });
      if (error) {
        toast.error('تعذر حفظ الحالة الجديدة');
        return;
      }
      await loadStatuses();
      changeStatus(name);
      toast.success(`تمت إضافة حالة «${name}»`);
    }
    setCustomStatus('');
    setShowCustomInput(false);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSubmit();
    } finally {
      setSaving(false);
    }
  };

  const currentStatus = selectedBillboard?.maintenance_status;
  const hide = maintenanceForm.hideFromAvailable;

  return (
    <Dialog open={open} onOpenChange={(v) => !saving && onOpenChange(v)}>
      <DialogContent dir="rtl" className="max-w-md p-0 gap-0 overflow-hidden">
        <DialogHeader className="p-4 border-b">
          <DialogTitle className="flex items-center gap-2 text-base">
            <Wrench className="h-5 w-5 text-primary" />
            حالة اللوحة
          </DialogTitle>
          {selectedBillboard && (
            <DialogDescription asChild>
              <div className="flex flex-wrap items-center gap-1.5 pt-1 text-xs">
                <span className="font-semibold text-foreground">
                  {selectedBillboard.Billboard_Name || `لوحة رقم ${selectedBillboard.ID}`}
                </span>
                {(selectedBillboard.Nearest_Landmark || selectedBillboard.District) && (
                  <span className="text-muted-foreground">· {selectedBillboard.Nearest_Landmark || selectedBillboard.District}</span>
                )}
              </div>
            </DialogDescription>
          )}
          {selectedBillboard && (
            <div className="flex flex-wrap gap-1.5 pt-2">
              <Badge variant="outline" className="gap-1.5 text-[11px]" style={{ borderColor: colorOf(currentStatus || 'operational') }}>
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: colorOf(currentStatus || 'operational') }} />
                الحالية: {labelOf(currentStatus || 'operational')}
              </Badge>
            </div>
          )}
        </DialogHeader>

        <div className="p-4 space-y-4 max-h-[65vh] overflow-y-auto">
          {/* 1. الحالة + الأولوية */}
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_8rem] gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="billboard-status">الحالة</Label>
              {showCustomInput ? (
                <div className="flex gap-1">
                  <Input
                    id="billboard-status"
                    className="h-9 text-sm"
                    placeholder="اسم الحالة الجديدة"
                    value={customStatus}
                    onChange={(e) => setCustomStatus(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && addCustomStatus()}
                    autoFocus
                  />
                  <Button size="sm" className="h-9 px-2" onClick={addCustomStatus} aria-label="إضافة الحالة">
                    <Plus className="h-4 w-4" />
                  </Button>
                  <Button size="sm" variant="ghost" className="h-9 px-2" onClick={() => setShowCustomInput(false)} aria-label="إلغاء الإضافة">
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              ) : (
                <div className="flex gap-1">
                  <Select value={maintenanceForm.status} onValueChange={changeStatus}>
                    <SelectTrigger id="billboard-status" className="h-9 flex-1">
                      <SelectValue placeholder="اختر الحالة" />
                    </SelectTrigger>
                    <SelectContent>
                      {grouped.map(({ group, items }) => (
                        <SelectGroup key={group}>
                          <SelectLabel className="text-[11px] text-muted-foreground">{STATUS_GROUP_LABELS[group]}</SelectLabel>
                          {items.map((s) => (
                            <SelectItem key={s.value} value={s.value}>
                              <span className="flex items-center gap-2">
                                <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: s.color }} />
                                {s.label}
                              </span>
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button size="sm" variant="outline" className="h-9 px-2" onClick={() => setShowCustomInput(true)} title="إضافة حالة جديدة" aria-label="إضافة حالة جديدة">
                    <Plus className="h-4 w-4" />
                  </Button>
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="billboard-priority">الأولوية</Label>
              <Select value={maintenanceForm.priority} onValueChange={(v) => setMaintenanceForm((p) => ({ ...p, priority: v }))}>
                <SelectTrigger id="billboard-priority" className="h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PRIORITIES.map((p) => (
                    <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* 2. الظهور في المتاح — المصدر الوحيد للإخفاء */}
          <div className={`rounded-lg border p-3 transition-colors ${hide ? 'border-destructive/40 bg-destructive/5' : 'bg-muted/40'}`}>
            <div className="flex items-center justify-between gap-3">
              <Label htmlFor="hide-from-available" className="flex items-center gap-2 cursor-pointer">
                {hide ? <EyeOff className="h-4 w-4 text-destructive" /> : <Eye className="h-4 w-4 text-emerald-600" />}
                <span className="flex flex-col">
                  <span className="text-sm font-medium">إخفاء من المتاح</span>
                  <span className="text-xs font-normal text-muted-foreground">
                    {hide ? 'لن تظهر في صفحة اللوحات ولا في ملفات المتاح' : 'تظهر في المتاح حسب عقودها'}
                  </span>
                </span>
              </Label>
              <Switch
                id="hide-from-available"
                checked={hide}
                onCheckedChange={(v) => {
                  setMaintenanceForm((p) => ({ ...p, hideFromAvailable: v }));
                  setAutoHideNote(null);
                }}
              />
            </div>
            {autoHideNote && (
              <p className="mt-2 text-[11px] text-amber-600 dark:text-amber-400" role="status">{autoHideNote}</p>
            )}
          </div>

          {/* 3. الملاحظات */}
          <div className="space-y-1.5">
            <Label htmlFor="maintenance-type">نوع الإجراء (اختياري)</Label>
            <Input
              id="maintenance-type"
              list="maintenance-suggestions"
              className="h-9 text-sm"
              placeholder="مثال: صيانة دورية"
              value={maintenanceForm.type}
              onChange={(e) => setMaintenanceForm((p) => ({ ...p, type: e.target.value }))}
            />
            <datalist id="maintenance-suggestions">
              <option value="صيانة دورية" />
              <option value="إصلاح" />
              <option value="تنظيف" />
              <option value="استبدال اللوحة" />
              <option value="قص اللوحة" />
            </datalist>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="description">وصف تفصيلي (اختياري)</Label>
            <Textarea
              id="description"
              className="min-h-[60px]"
              placeholder="تفاصيل المشكلة أو الإجراء"
              value={maintenanceForm.description}
              onChange={(e) => setMaintenanceForm((p) => ({ ...p, description: e.target.value }))}
            />
          </div>
        </div>

        <DialogFooter className="p-4 border-t flex-col-reverse sm:flex-row gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving} className="sm:flex-1">
            إلغاء
          </Button>
          <Button onClick={handleSave} disabled={saving || !maintenanceForm.status} className="sm:flex-1 gap-2">
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            حفظ الحالة
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
