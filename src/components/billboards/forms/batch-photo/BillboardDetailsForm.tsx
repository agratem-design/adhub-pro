import React, { useState } from 'react';
import { Check, Copy, Loader2, Plus, Wand2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import type { PhotoItem } from './types';

interface Options {
  sizes: string[];
  municipalities: string[];
  cities: string[];
  types: string[];
  levels: string[];
}

interface BillboardDetailsFormProps {
  item: PhotoItem;
  options: Options;
  onChange: (field: keyof PhotoItem, value: any) => void;
  onAutoFill: () => void;
  onPickLandmark: (place: string) => void;
  onAddLandmark: (name: string) => void;
}

const asLandmark = (p: string) => (p.startsWith('بالقرب') ? p : `بالقرب من ${p}`);

const Field: React.FC<{ id: string; label: string; children: React.ReactNode; className?: string }> = ({ id, label, children, className }) => (
  <div className={cn('space-y-1.5', className)}>
    <Label htmlFor={id} className="text-xs font-semibold text-muted-foreground">{label}</Label>
    {children}
  </div>
);

const SelectField: React.FC<{ id: string; label: string; value: string; options: string[]; onChange: (v: string) => void }> = ({
  id, label, value, options, onChange,
}) => {
  // keep the current value selectable even if it is not in the settings list
  const list = value && !options.includes(value) ? [value, ...options] : options;
  return (
    <Field id={id} label={label}>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id} className="h-9 text-sm">
          <SelectValue placeholder="اختر" />
        </SelectTrigger>
        <SelectContent className="max-h-60">
          {list.map(o => (
            <SelectItem key={o} value={o}>{o}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  );
};

/** Editable billboard data for one photo: place, nearby landmarks, and classification. */
export const BillboardDetailsForm: React.FC<BillboardDetailsFormProps> = ({
  item, options, onChange, onAutoFill, onPickLandmark, onAddLandmark,
}) => {
  const [adding, setAdding] = useState(false);
  const [custom, setCustom] = useState('');
  const landmarks = item.nearbyLandmarks ?? [];

  const submitCustom = () => {
    const clean = custom.trim();
    if (!clean) return;
    onAddLandmark(clean);
    setCustom('');
    setAdding(false);
  };

  return (
    <div className="space-y-4">
      {/* Place */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-foreground">الموقع</h3>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={onAutoFill}
            disabled={!item.hasGps || item.isGeocoding}
            className="h-8 gap-1.5 text-xs"
            title={item.hasGps ? 'تعبئة المنطقة والبلدية والمدينة وأقرب معلم من موقع الدبوس' : 'حدّد موقع اللوحة أولاً'}
          >
            {item.isGeocoding ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wand2 className="h-3.5 w-3.5" />}
            {item.isGeocoding ? 'جارٍ التحديد…' : 'تعبئة تلقائية من الموقع'}
          </Button>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field id="bp-district" label="المنطقة / الشارع">
            <Input id="bp-district" value={item.district} onChange={e => onChange('district', e.target.value)} className="h-9 text-sm" />
          </Field>
          <Field id="bp-landmark" label="أقرب نقطة دالة">
            <Input id="bp-landmark" value={item.nearestLandmark} onChange={e => onChange('nearestLandmark', e.target.value)} className="h-9 text-sm" />
          </Field>
        </div>

        {/* Nearby landmarks */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-muted-foreground">
              معالم قريبة {landmarks.length > 0 && <span className="font-mono">({landmarks.length})</span>}
            </span>
            {!adding && (
              <button
                type="button"
                onClick={() => setAdding(true)}
                className="flex items-center gap-1 text-xs font-semibold text-primary-text hover:underline"
              >
                <Plus className="h-3.5 w-3.5" />
                إضافة معلم
              </button>
            )}
          </div>

          {adding && (
            <div className="flex gap-2">
              <Input
                autoFocus
                value={custom}
                onChange={e => setCustom(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter') submitCustom();
                  if (e.key === 'Escape') setAdding(false);
                }}
                placeholder="اسم المعلم كما يظهر على الخريطة"
                aria-label="اسم المعلم"
                className="h-9 text-sm"
              />
              <Button type="button" size="sm" onClick={submitCustom} disabled={!custom.trim()} className="h-9 shrink-0">
                حفظ المعلم
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setAdding(false)} className="h-9 shrink-0">
                إلغاء
              </Button>
            </div>
          )}

          {landmarks.length > 0 ? (
            <div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">
              {landmarks.map(place => {
                const selected = item.nearestLandmark === asLandmark(place);
                return (
                  <span
                    key={place}
                    className={cn(
                      'inline-flex items-center overflow-hidden rounded-full border text-xs font-medium',
                      selected ? 'border-primary bg-primary/15 text-foreground' : 'border-border bg-muted/50 text-foreground'
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => onPickLandmark(place)}
                      className="flex items-center gap-1 py-1 ps-2.5 pe-1.5 hover:bg-muted"
                      title="تعيين كأقرب نقطة دالة"
                    >
                      {selected && <Check className="h-3 w-3 text-primary-text" />}
                      {place}
                    </button>
                    <button
                      type="button"
                      aria-label={`نسخ ${place}`}
                      onClick={() => {
                        navigator.clipboard.writeText(place);
                        toast.success('تم نسخ اسم المعلم');
                      }}
                      className="border-s border-border px-1.5 py-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                    >
                      <Copy className="h-3 w-3" />
                    </button>
                  </span>
                );
              })}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              {item.hasGps ? 'لم تُكتشف معالم قريبة — أضف معلماً يدوياً.' : 'تظهر المعالم بعد تحديد موقع اللوحة.'}
            </p>
          )}
        </div>
      </section>

      {/* Classification */}
      <section className="space-y-3 border-t border-border pt-4">
        <h3 className="text-sm font-bold text-foreground">بيانات اللوحة</h3>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
          <SelectField id="bp-muni" label="البلدية" value={item.municipality} options={options.municipalities} onChange={v => onChange('municipality', v)} />
          <SelectField id="bp-city" label="المدينة" value={item.city} options={options.cities} onChange={v => onChange('city', v)} />
          <SelectField id="bp-size" label="المقاس" value={item.size} options={options.sizes} onChange={v => onChange('size', v)} />
          <SelectField id="bp-type" label="نوع اللوحة" value={item.billboardType} options={options.types} onChange={v => onChange('billboardType', v)} />
          <SelectField id="bp-faces" label="عدد الأوجه" value={item.facesCount} options={['1', '2', '3', '4']} onChange={v => onChange('facesCount', v)} />
          <SelectField id="bp-level" label="المستوى" value={item.level} options={options.levels} onChange={v => onChange('level', v)} />
        </div>
      </section>
    </div>
  );
};

export default BillboardDetailsForm;
