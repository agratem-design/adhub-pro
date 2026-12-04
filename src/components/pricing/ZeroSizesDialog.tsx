import { useMemo, useState } from 'react';
import * as UIDialog from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { Check, Loader2 } from 'lucide-react';
import { isCustomDuration, readDurationPrice } from '@/utils/pricingDuration';

interface Period { key: string; label: string; dbColumn: string }

interface Props {
  customer: string;
  records: any[];
  levels: { code: string; name: string }[];
  initialLevel: string;
  periods: Period[];
  sizeOrder: (a: string, b: string) => number;
  onClose: () => void;
  onSaved: () => void | Promise<void>;
}

/** تصفير كل مدد مقاسات مختارة في مستوى واحد لفئة واحدة — فلا تظهر في طباعة هذا المستوى. */
export function ZeroSizesDialog({ customer, records, levels, initialLevel, periods, sizeOrder, onClose, onSaved }: Props) {
  const [level, setLevel] = useState(initialLevel);
  const [selected, setSelected] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const rows = useMemo(() => records
    .filter(r => r.customer_category === customer && r.billboard_level === level)
    .map(row => ({ row, priced: periods.filter(p => (readDurationPrice(row, p.dbColumn) ?? 0) > 0) }))
    .sort((a, b) => sizeOrder(a.row.size, b.row.size)),
  [records, customer, level, periods, sizeOrder]);

  const pricedRows = rows.filter(r => r.priced.length);
  const toggle = (size: string) => setSelected(prev => prev.includes(size) ? prev.filter(s => s !== size) : [...prev, size]);
  const changeLevel = (next: string) => { setLevel(next); setSelected([]); };

  const apply = async () => {
    const targets = pricedRows.filter(r => selected.includes(r.row.size));
    if (!targets.length) return;
    setSaving(true);
    const failed: string[] = [];
    try {
      for (const { row } of targets) {
        const patch: Record<string, any> = {};
        const custom: Record<string, any> = { ...(row.duration_prices || {}) };
        periods.forEach(p => {
          if (isCustomDuration(p.dbColumn)) { if (p.dbColumn in custom) custom[p.dbColumn] = 0; }
          else { patch[p.dbColumn] = 0; if (p.dbColumn in custom) custom[p.dbColumn] = 0; }
        });
        if (row.duration_prices) patch.duration_prices = custom;
        const { error } = await supabase.from('pricing').update(patch as any).eq('id', row.id);
        if (error) failed.push(row.size);
      }
      await onSaved();
      if (failed.length) toast.error(`تعذر تصفير: ${failed.join('، ')}`);
      else { toast.success(`تم تصفير ${targets.length} مقاس في المستوى ${level} — لن تظهر في طباعته`); onClose(); }
    } finally {
      setSaving(false);
    }
  };

  return (
    <UIDialog.Dialog open onOpenChange={o => !o && !saving && onClose()}>
      <UIDialog.DialogContent dir="rtl" className="max-w-lg rounded-2xl">
        <UIDialog.DialogHeader>
          <UIDialog.DialogTitle>تصفير مقاسات في مستوى — فئة «{customer}»</UIDialog.DialogTitle>
          <UIDialog.DialogDescription>
            تُصفَّر كل مدد المقاسات المختارة في هذا المستوى، فلا تظهر في طباعته. باقي المستويات والفئات لا تتأثر.
          </UIDialog.DialogDescription>
        </UIDialog.DialogHeader>

        <div className="space-y-3">
          <label className="flex items-center gap-3 text-sm">
            <span className="font-semibold">المستوى</span>
            <Select value={level} onValueChange={changeLevel} disabled={saving}>
              <SelectTrigger className="h-9 w-48"><SelectValue /></SelectTrigger>
              <SelectContent>{levels.map(l => <SelectItem key={l.code} value={l.code}>{l.code}{l.name && l.name !== l.code ? ` · ${l.name}` : ''}</SelectItem>)}</SelectContent>
            </Select>
          </label>

          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>المقاسات ({selected.length} محدد من {pricedRows.length})</span>
            {pricedRows.length > 0 && (
              <button type="button" className="font-semibold text-primary hover:underline"
                onClick={() => setSelected(selected.length === pricedRows.length ? [] : pricedRows.map(r => r.row.size))}>
                {selected.length === pricedRows.length ? 'إلغاء الكل' : 'تحديد الكل'}
              </button>
            )}
          </div>

          <div className="max-h-72 space-y-1.5 overflow-y-auto rounded-xl border border-border p-2">
            {rows.length === 0 && <p className="p-6 text-center text-sm text-muted-foreground">لا توجد مقاسات لهذه الفئة في المستوى {level}.</p>}
            {rows.map(({ row, priced }) => {
              const checked = selected.includes(row.size);
              const zero = !priced.length;
              return (
                <button key={row.id} type="button" role="checkbox" aria-checked={checked} disabled={zero || saving} onClick={() => toggle(row.size)}
                  className={`flex w-full items-center gap-3 rounded-lg border px-3 py-2 text-right text-sm transition-colors ${checked ? 'border-destructive bg-destructive/5' : 'border-transparent hover:bg-muted/50'} ${zero ? 'opacity-50' : ''}`}>
                  <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${checked ? 'border-destructive bg-destructive text-destructive-foreground' : 'border-muted-foreground/40'}`}>
                    {checked && <Check className="h-3 w-3" />}
                  </span>
                  <bdi dir="ltr" className="font-bold">{row.size}</bdi>
                  <span className="mr-auto text-xs text-muted-foreground">
                    {zero ? 'مصفّر — لا يظهر في الطباعة' : `${priced.length} مدة مسعّرة`}
                  </span>
                </button>
              );
            })}
          </div>
          <p className="text-xs text-muted-foreground">لإظهار المقاس مرة أخرى أدخل له سعراً من جدول الأسعار.</p>
        </div>

        <UIDialog.DialogFooter className="gap-2">
          <Button variant="outline" onClick={onClose} disabled={saving}>إلغاء</Button>
          <Button variant="destructive" onClick={apply} disabled={saving || !selected.length} className="gap-1.5">
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            تصفير {selected.length || ''} مقاس في المستوى {level}
          </Button>
        </UIDialog.DialogFooter>
      </UIDialog.DialogContent>
    </UIDialog.Dialog>
  );
}
