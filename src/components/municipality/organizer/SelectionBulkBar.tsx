import React from 'react';
import { Building2, Layers, Ruler, Trash2, Wrench, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

export interface BulkUpdates {
  size?: string;
  faces_count?: string;
  status?: string;
  municipality?: string;
}

interface SelectionBulkBarProps {
  count: number;
  totalArea: number;
  sizeStats: { size: string; count: number }[];
  sizes: string[];
  municipalities: string[];
  statuses: { value: string; label: string; dot: string }[];
  onApply: (updates: BulkUpdates) => void;
  onRemove: () => void;
  onClear: () => void;
}

const BulkSelect: React.FC<{
  icon: React.ReactNode; placeholder: string; options: { value: string; label: React.ReactNode }[]; onPick: (v: string) => void;
}> = ({ icon, placeholder, options, onPick }) => (
  // value stays empty so the same choice can be applied again to a new selection
  <Select value="" onValueChange={onPick}>
    <SelectTrigger className="h-8 w-auto min-w-[7.5rem] gap-1.5 bg-background text-xs" aria-label={placeholder}>
      {icon}
      <SelectValue placeholder={placeholder} />
    </SelectTrigger>
    <SelectContent className="max-h-72">
      {options.map(o => <SelectItem key={o.value} value={o.value} className="text-xs">{o.label}</SelectItem>)}
    </SelectContent>
  </Select>
);

/** Sticky bar shown while boards are selected: totals plus one-step changes for all selected boards. */
export const SelectionBulkBar: React.FC<SelectionBulkBarProps> = ({
  count, totalArea, sizeStats, sizes, municipalities, statuses, onApply, onRemove, onClear,
}) => (
  <div className="sticky top-2 z-30 flex flex-wrap items-center gap-2 rounded-xl border border-primary/40 bg-card/95 p-2 shadow-lg backdrop-blur" dir="rtl" role="toolbar" aria-label="تعديل اللوحات المحددة">
    <div className="flex items-center gap-2 pe-2 sm:border-e sm:border-border">
      <span className="flex h-8 min-w-8 items-center justify-center rounded-lg bg-primary px-2 text-sm font-bold tabular-nums text-primary-foreground">{count}</span>
      <div className="leading-tight">
        <p className="text-xs font-semibold">لوحة محددة</p>
        <p className="text-[11px] tabular-nums text-muted-foreground">
          {totalArea.toLocaleString('en-US', { maximumFractionDigits: 1 })} م²
          {sizeStats.length > 0 && ' · ' + sizeStats.slice(0, 3).map(s => `${s.size}×${s.count}`).join('، ')}
          {sizeStats.length > 3 && '…'}
        </p>
      </div>
    </div>

    <span className="text-xs text-muted-foreground">تغيير للكل:</span>
    <BulkSelect icon={<Ruler className="h-3.5 w-3.5 text-muted-foreground" />} placeholder="المقاس"
      options={sizes.map(s => ({ value: s, label: s }))} onPick={v => onApply({ size: v })} />
    <BulkSelect icon={<Layers className="h-3.5 w-3.5 text-muted-foreground" />} placeholder="الأوجه"
      options={[{ value: 'وجه', label: 'وجه واحد' }, { value: 'وجهين', label: 'وجهين' }]} onPick={v => onApply({ faces_count: v })} />
    <BulkSelect icon={<Wrench className="h-3.5 w-3.5 text-muted-foreground" />} placeholder="حالة التركيب"
      options={statuses.map(s => ({ value: s.value, label: <span className="flex items-center gap-1.5"><span className={`h-2 w-2 rounded-full ${s.dot}`} />{s.label}</span> }))}
      onPick={v => onApply({ status: v })} />
    {municipalities.length > 0 && (
      <BulkSelect icon={<Building2 className="h-3.5 w-3.5 text-muted-foreground" />} placeholder="البلدية"
        options={municipalities.map(m => ({ value: m, label: m }))} onPick={v => onApply({ municipality: v })} />
    )}

    <div className="ms-auto flex items-center gap-1">
      <Button size="sm" variant="ghost" className="h-8 gap-1 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={onRemove}>
        <Trash2 className="h-3.5 w-3.5" />حذف من المجموعة
      </Button>
      <Button size="icon" variant="ghost" className="h-8 w-8" onClick={onClear} aria-label="إلغاء التحديد" title="إلغاء التحديد (Esc)">
        <X className="h-4 w-4" />
      </Button>
    </div>
  </div>
);

export default SelectionBulkBar;
