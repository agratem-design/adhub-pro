import { useEffect, useState } from 'react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Copy, ImageIcon, Trash2 } from 'lucide-react';
import { ImageUploadZone } from '@/components/ui/image-upload-zone';
import { formatAmount } from '@/lib/formatUtils';
import { toast } from 'sonner';
import { normalizeItemKey, type PreviousItemInfo } from '@/hooks/useInvoiceSuggestions';

export type DimensionField = 'width' | 'height' | 'depth';

const DIMENSION_FIELDS: { key: DimensionField; label: string }[] = [
  { key: 'width', label: 'الطول' },
  { key: 'height', label: 'العرض' },
  { key: 'depth', label: 'الارتفاع' },
];

/**
 * Calculates the item total price: quantity × unit_price × product of active dimensions in meters (cm / 100).
 * Dimensions that are null/disabled or <= 0 are ignored; if none are active, returns quantity × unit_price.
 */
export function calculateItemTotalPrice(item: {
  quantity: number;
  unit_price: number;
  width?: number | null;
  height?: number | null;
  depth?: number | null;
}): number {
  const q = Number(item.quantity) || 0;
  const p = Number(item.unit_price) || 0;

  let dimFactor = 1;
  let hasActiveDim = false;
  for (const dim of [item.width, item.height, item.depth]) {
    if (dim != null && Number(dim) > 0) {
      dimFactor *= Number(dim) / 100;
      hasActiveDim = true;
    }
  }

  const raw = hasActiveDim ? q * p * dimFactor : q * p;
  return Math.round(raw * 100) / 100;
}

interface DimensionsRowProps {
  width?: number | null;
  height?: number | null;
  depth?: number | null;
  onChange: (field: DimensionField, value: number | null) => void;
}

export function DimensionsRow({ width, height, depth, onChange }: DimensionsRowProps) {
  const values: Record<DimensionField, number | null | undefined> = { width, height, depth };
  const [dimUnit, setDimUnit] = useState<'cm' | 'm'>('cm');

  const [enabled, setEnabled] = useState<Record<DimensionField, boolean>>(() => ({
    width: width != null,
    height: height != null,
    depth: depth != null,
  }));

  useEffect(() => {
    setEnabled((prev) => ({
      width: prev.width || width != null,
      height: prev.height || height != null,
      depth: prev.depth || depth != null,
    }));
  }, [width, height, depth]);

  const handleToggle = (field: DimensionField, checked: boolean) => {
    setEnabled((prev) => ({ ...prev, [field]: checked }));
    if (!checked) {
      onChange(field, null);
    }
  };

  const handleInput = (field: DimensionField) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const v = e.target.value;
    if (v === '') {
      onChange(field, null);
      return;
    }
    const num = Number(v);
    const storedCm = dimUnit === 'm' ? Math.round(num * 100 * 10000) / 10000 : num;
    onChange(field, storedCm);
  };

  const toDisplayValue = (cmVal: number | null | undefined): string | number => {
    if (cmVal == null) return '';
    return dimUnit === 'm' ? Math.round((cmVal / 100) * 10000) / 10000 : cmVal;
  };

  const activeDimsInMeters = DIMENSION_FIELDS
    .map((f) => values[f.key])
    .filter((v): v is number => v != null && Number(v) > 0)
    .map((v) => Number(v) / 100);

  const dimFactor = activeDimsInMeters.reduce((acc, v) => acc * v, 1);

  return (
    <div>
      <div className="flex items-center justify-between gap-2 mb-2">
        <label className="expenses-form-label">
          الأبعاد (اختياري - {dimUnit === 'cm' ? 'سم' : 'متر'})
        </label>
        <div className="flex items-center gap-2">
          {activeDimsInMeters.length > 0 && (
            <span className="text-xs font-medium text-primary bg-primary/10 px-2 py-0.5 rounded">
              × {Number(dimFactor.toFixed(4))}
            </span>
          )}
          <div className="inline-flex rounded-md border border-border bg-muted/40 p-0.5 text-xs" role="group" aria-label="وحدة الأبعاد">
            <button
              type="button"
              onClick={() => setDimUnit('cm')}
              className={`px-2 py-0.5 rounded transition-colors ${
                dimUnit === 'cm' ? 'bg-primary text-primary-foreground font-semibold' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              سم
            </button>
            <button
              type="button"
              onClick={() => setDimUnit('m')}
              className={`px-2 py-0.5 rounded transition-colors ${
                dimUnit === 'm' ? 'bg-primary text-primary-foreground font-semibold' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              متر
            </button>
          </div>
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {DIMENSION_FIELDS.map(({ key, label }) => {
          const isEnabled = enabled[key];
          return (
            <div key={key} className="space-y-1.5">
              <label className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground cursor-pointer select-none">
                <Checkbox
                  checked={isEnabled}
                  onCheckedChange={(checked) => handleToggle(key, Boolean(checked))}
                  aria-label={`تفعيل ${label}`}
                />
                <span className={isEnabled ? 'text-card-foreground' : ''}>{label}</span>
              </label>
              <Input
                type="number"
                min="0"
                step="0.01"
                disabled={!isEnabled}
                value={toDisplayValue(values[key])}
                onChange={handleInput(key)}
                placeholder={`${label} (${dimUnit === 'cm' ? 'سم' : 'م'})`}
                className={`bg-input border-border text-card-foreground ${!isEnabled ? 'opacity-50 cursor-not-allowed' : ''}`}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}

interface DuplicateItemControlProps {
  onDuplicate: (count: number) => void;
  disabled?: boolean;
}

export function DuplicateItemControl({ onDuplicate, disabled }: DuplicateItemControlProps) {
  const [count, setCount] = useState(1);
  return (
    <div className="flex items-center gap-1.5">
      <span className="text-xs text-muted-foreground">تكرار:</span>
      <Input
        type="number"
        min="1"
        max="100"
        value={count}
        onChange={(e) => setCount(Math.max(1, Math.min(100, Number(e.target.value) || 1)))}
        className="bg-input border-border text-card-foreground w-14 h-8 text-center text-xs"
      />
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={disabled}
        onClick={() => onDuplicate(count)}
        className="h-8 px-2.5 text-xs cursor-pointer"
      >
        <Copy className="h-3.5 w-3.5 ml-1" />
        نسخ
      </Button>
    </div>
  );
}

export interface InvoiceItemData {
  id?: string;
  item_name: string;
  quantity: number;
  unit: string;
  unit_price: number;
  total_price: number;
  image_url?: string;
  width?: number | null;
  height?: number | null;
  depth?: number | null;
}

interface InvoiceItemCardProps {
  item: InvoiceItemData;
  index: number;
  totalItems: number;
  unitSuggestions: string[];
  /** أسماء الأصناف المُدخلة سابقاً */
  itemSuggestions?: string[];
  /** آخر وحدة/سعر لكل صنف سابق — تُملأ تلقائياً عند اختيار الصنف */
  itemInfo?: Record<string, PreviousItemInfo>;
  imagePrefix: string;
  onUpdate: (index: number, field: keyof InvoiceItemData, value: any) => void;
  onRemove: (index: number) => void;
  onDuplicate: (index: number, count: number) => void;
}

export function InvoiceItemCard({
  item,
  index,
  totalItems,
  unitSuggestions,
  itemSuggestions = [],
  itemInfo,
  imagePrefix,
  onUpdate,
  onRemove,
  onDuplicate,
}: InvoiceItemCardProps) {
  const [showImage, setShowImage] = useState(Boolean(item.image_url));

  // معامل الضرب من الأبعاد (بالمتر) يُعرض تحت الوحدة
  const activeDims = [item.width, item.height, item.depth].filter((d) => d != null && Number(d) > 0).map((d) => Number(d) / 100);
  const factor = activeDims.reduce((a, v) => a * v, 1);

  const handleNameChange = (value: string) => {
    onUpdate(index, 'item_name', value);
    const info = itemInfo?.[normalizeItemKey(value)];
    if (!info) return;
    // اختيار صنف سابق: املأ الوحدة دائماً، والسعر فقط إن كان فارغاً
    if (info.unit) onUpdate(index, 'unit', info.unit);
    if (info.unit_price && !(Number(item.unit_price) > 0)) onUpdate(index, 'unit_price', info.unit_price);
  };

  useEffect(() => {
    if (item.image_url) {
      setShowImage(true);
    }
  }, [item.image_url]);

  return (
    <div className="bg-card/80 p-4 rounded-xl border border-border/80 space-y-3.5 shadow-sm transition-all duration-200 hover:border-primary/40">
      {/* رأس بطاقة الصنف */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-border/60">
        <div className="flex items-center gap-2 min-w-0">
          <span className="inline-flex items-center justify-center px-2.5 py-0.5 rounded-md bg-primary/15 text-primary text-xs font-bold shrink-0">
            صنف {index + 1}
          </span>
          {item.item_name.trim() && (
            <span className="text-sm font-semibold text-card-foreground truncate">
              {item.item_name}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant={showImage || item.image_url ? 'secondary' : 'ghost'}
            size="sm"
            onClick={() => setShowImage((v) => !v)}
            className="h-8 px-2.5 text-xs gap-1.5 cursor-pointer"
          >
            <ImageIcon className="h-3.5 w-3.5 text-primary" />
            <span>{item.image_url ? 'تعديل الصورة' : showImage ? 'إخفاء الصورة' : 'صورة الصنف'}</span>
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onRemove(index)}
            className="text-destructive hover:text-destructive hover:bg-destructive/10 h-8 px-2.5 gap-1.5 rounded-lg cursor-pointer"
            title={totalItems === 1 ? 'تفريغ بيانات هذا الصنف' : 'حذف هذا الصنف بالكامل'}
          >
            <Trash2 className="h-4 w-4 text-destructive" />
            <span className="text-xs font-semibold">{totalItems === 1 ? 'تفريغ' : 'حذف'}</span>
          </Button>
        </div>
      </div>

      {/* الحقول الأساسية */}
      <div className="grid grid-cols-12 gap-3">
        <div className="col-span-12 md:col-span-5">
          <label className="expenses-form-label block mb-1.5 text-xs font-semibold">
            اسم الصنف <span className="text-destructive">*</span>
          </label>
          <Input
            list={`${imagePrefix}-item-suggestions-${index}`}
            value={item.item_name}
            onChange={(e) => handleNameChange(e.target.value)}
            placeholder="مثال: بنر كوتد، طباعة، تركيب..."
            className="bg-input border-border text-card-foreground h-10"
          />
          <datalist id={`${imagePrefix}-item-suggestions-${index}`}>
            {itemSuggestions.map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>
        </div>

        <div className="col-span-4 md:col-span-2">
          <label className="expenses-form-label block mb-1.5 text-xs font-semibold">الوحدة</label>
          <Input
            list={`${imagePrefix}-unit-suggestions-${index}`}
            value={item.unit}
            onChange={(e) => onUpdate(index, 'unit', e.target.value)}
            placeholder="قطعة، رول..."
            className="bg-input border-border text-card-foreground h-10"
          />
          <datalist id={`${imagePrefix}-unit-suggestions-${index}`}>
            {unitSuggestions.map((u) => (
              <option key={u} value={u} />
            ))}
          </datalist>
          {activeDims.length > 0 && (
            <div className="mt-1 text-[11px] font-medium text-primary" dir="rtl">
              {Number(factor.toFixed(4))} {item.unit}
            </div>
          )}
        </div>

        <div className="col-span-4 md:col-span-2">
          <label className="expenses-form-label block mb-1.5 text-xs font-semibold">
            الكمية <span className="text-destructive">*</span>
          </label>
          <Input
            type="number"
            min="1"
            step="0.01"
            value={item.quantity}
            onChange={(e) => onUpdate(index, 'quantity', Number(e.target.value) || 0)}
            className="bg-input border-border text-card-foreground h-10"
          />
        </div>

        <div className="col-span-4 md:col-span-3">
          <label className="expenses-form-label block mb-1.5 text-xs font-semibold">
            سعر الوحدة (د.ل) <span className="text-destructive">*</span>
          </label>
          <Input
            type="number"
            min="0"
            step="0.01"
            value={item.unit_price}
            onChange={(e) => onUpdate(index, 'unit_price', Number(e.target.value) || 0)}
            className="bg-input border-border text-card-foreground h-10"
          />
        </div>
      </div>

      {/* الأبعاد الاختيارية */}
      <div className="rounded-lg bg-muted/25 border border-border/60 p-3">
        <DimensionsRow
          width={item.width}
          height={item.height}
          depth={item.depth}
          onChange={(f, v) => onUpdate(index, f, v)}
        />
      </div>

      {/* صورة الصنف (تظهر عند الطلب أو وجود صورة) */}
      {(showImage || item.image_url) && (
        <div className="rounded-lg bg-muted/20 border border-dashed border-border p-3">
          <div className="flex items-center justify-between mb-1.5">
            <label className="expenses-form-label text-xs font-semibold">صورة الصنف (اختياري)</label>
            {item.image_url && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  onUpdate(index, 'image_url', '');
                  toast.success('تم حذف صورة الصنف');
                }}
                className="text-xs text-destructive hover:text-destructive hover:bg-destructive/10 h-7 px-2 gap-1 font-medium cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                حذف الصورة
              </Button>
            )}
          </div>
          <ImageUploadZone
            value={item.image_url}
            onChange={(url) => onUpdate(index, 'image_url', url)}
            onClear={() => onUpdate(index, 'image_url', '')}
            imageName={`${imagePrefix}-item-${index}`}
            folder="invoices"
            showUrlInput={false}
            showPreview={!!item.image_url}
            dropZoneHeight="h-16"
            previewHeight="h-24"
            label=""
          />
        </div>
      )}

      {/* تذييل البطاقة: التكرار + إجمالي الصنف */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-border/50">
        <DuplicateItemControl
          onDuplicate={(c) => onDuplicate(index, c)}
          disabled={!item.item_name.trim()}
        />
        <div className="flex items-center gap-2 bg-primary/10 border border-primary/25 px-3 py-1.5 rounded-lg">
          <span className="text-xs text-muted-foreground font-medium">إجمالي الصنف:</span>
          <span className="expenses-amount-calculated font-bold text-base text-primary">
            {formatAmount(item.total_price)} د.ل
          </span>
        </div>
      </div>
    </div>
  );
}
