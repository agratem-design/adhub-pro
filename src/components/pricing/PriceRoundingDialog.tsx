import { useMemo, useState } from 'react';
import * as UIDialog from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { Loader2 } from 'lucide-react';
import { isCustomDuration, readDurationPrice } from '@/utils/pricingDuration';

type Step = 500 | 1000;
type Direction = 'nearest' | 'up' | 'down';

export function roundPrice(value: number, step: Step, direction: Direction) {
  const q = value / step;
  const r = direction === 'up' ? Math.ceil(q) : direction === 'down' ? Math.floor(q) : Math.round(q);
  return Math.max(0, r * step);
}

interface Period { key: string; label: string; dbColumn: string }

interface Props {
  customer: string;
  records: any[];
  levels: { code: string; name: string }[];
  currentLevel: string;
  periods: Period[];
  currentMonthKey: string;
  onClose: () => void;
  onSaved: () => void | Promise<void>;
}

const chip = (active: boolean) =>
  `rounded-lg border px-3 py-2 text-sm transition-colors ${active ? 'border-primary bg-primary/10 font-bold text-primary' : 'border-border hover:border-primary/50'}`;

export function PriceRoundingDialog({ customer, records, levels, currentLevel, periods, currentMonthKey, onClose, onSaved }: Props) {
  const [step, setStep] = useState<Step>(500);
  const [direction, setDirection] = useState<Direction>('nearest');
  const [allLevels, setAllLevels] = useState(false);
  const [allDurations, setAllDurations] = useState(false);
  const [saving, setSaving] = useState(false);

  const currentPeriod = periods.find(p => p.key === currentMonthKey);
  const levelName = (code: string) => levels.find(l => l.code === code)?.name || code;

  const changes = useMemo(() => {
    const targetPeriods = allDurations ? periods : currentPeriod ? [currentPeriod] : [];
    const list: { row: any; level: string; size: string; period: Period; from: number; to: number }[] = [];
    records
      .filter(r => r.customer_category === customer && (allLevels || r.billboard_level === currentLevel))
      .forEach(row => targetPeriods.forEach(period => {
        const from = readDurationPrice(row, period.dbColumn);
        if (from == null || from <= 0) return;
        const to = roundPrice(from, step, direction);
        if (to !== from) list.push({ row, level: row.billboard_level, size: row.size, period, from, to });
      }));
    return list;
  }, [records, customer, allLevels, currentLevel, allDurations, periods, currentPeriod, step, direction]);

  const apply = async () => {
    if (!changes.length) return;
    setSaving(true);
    try {
      const updates = new Map<number, { row: any; data: Record<string, any> }>();
      changes.forEach(c => {
        const entry = updates.get(c.row.id) || { row: c.row, data: {} };
        if (isCustomDuration(c.period.dbColumn)) {
          entry.data.duration_prices = { ...(entry.data.duration_prices || c.row.duration_prices || {}), [c.period.dbColumn]: c.to };
        } else {
          entry.data[c.period.dbColumn] = c.to;
          // إن وُجد سعر مخصص لنفس المفتاح نقرّبه أيضاً
          if (c.row.duration_prices && typeof c.row.duration_prices === 'object' && c.period.dbColumn in c.row.duration_prices) {
            entry.data.duration_prices = { ...(entry.data.duration_prices || c.row.duration_prices), [c.period.dbColumn]: c.to };
          }
        }
        updates.set(c.row.id, entry);
      });
      const failed: string[] = [];
      for (const { row, data } of updates.values()) {
        const { error } = await supabase.from('pricing').update(data as any).eq('id', row.id);
        if (error) failed.push(`${row.size} (${row.billboard_level})`);
      }
      await onSaved();
      if (failed.length) toast.error(`تعذر تقريب ${failed.length} صف: ${failed.slice(0, 3).join('، ')}`);
      else toast.success(`تم تقريب ${changes.length} سعر إلى أقرب ${step.toLocaleString('en-US')}`);
      if (!failed.length) onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <UIDialog.Dialog open onOpenChange={o => !o && !saving && onClose()}>
      <UIDialog.DialogContent dir="rtl" className="max-w-xl rounded-2xl">
        <UIDialog.DialogHeader>
          <UIDialog.DialogTitle>تقريب أسعار فئة «{customer}»</UIDialog.DialogTitle>
          <UIDialog.DialogDescription>يُعدّل الأسعار المسجلة فعلاً. راجع التغييرات قبل التطبيق.</UIDialog.DialogDescription>
        </UIDialog.DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <p className="text-xs font-semibold text-muted-foreground">التقريب إلى</p>
            <div className="flex gap-2">
              {([500, 1000] as Step[]).map(s => (
                <button key={s} type="button" aria-pressed={step === s} onClick={() => setStep(s)} className={chip(step === s)}>
                  أقرب {s.toLocaleString('en-US')}
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-2">
            <p className="text-xs font-semibold text-muted-foreground">الاتجاه</p>
            <div className="flex flex-wrap gap-2">
              {([['nearest', 'الأقرب'], ['up', 'للأعلى دائماً'], ['down', 'للأسفل دائماً']] as [Direction, string][]).map(([k, l]) => (
                <button key={k} type="button" aria-pressed={direction === k} onClick={() => setDirection(k)} className={chip(direction === k)}>{l}</button>
              ))}
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-2">
              <p className="text-xs font-semibold text-muted-foreground">المستويات</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" aria-pressed={!allLevels} onClick={() => setAllLevels(false)} className={chip(!allLevels)}>المستوى {currentLevel}</button>
                <button type="button" aria-pressed={allLevels} onClick={() => setAllLevels(true)} className={chip(allLevels)}>كل المستويات</button>
              </div>
            </div>
            <div className="space-y-2">
              <p className="text-xs font-semibold text-muted-foreground">المدد</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" aria-pressed={!allDurations} onClick={() => setAllDurations(false)} className={chip(!allDurations)}>{currentPeriod?.label || 'المدة الحالية'}</button>
                <button type="button" aria-pressed={allDurations} onClick={() => setAllDurations(true)} className={chip(allDurations)}>كل المدد</button>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-border">
            <div className="border-b bg-muted/40 px-3 py-2 text-sm font-bold" role="status">
              {changes.length ? `${changes.length} سعر سيتغيّر` : 'كل الأسعار مقرّبة بالفعل — لا تغييرات'}
            </div>
            {changes.length > 0 && (
              <div className="max-h-64 overflow-y-auto">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-card text-xs text-muted-foreground">
                    <tr><th className="p-2 text-right">المقاس</th><th className="p-2 text-right">المستوى</th><th className="p-2 text-right">المدة</th><th className="p-2 text-center">قبل</th><th className="p-2 text-center">بعد</th></tr>
                  </thead>
                  <tbody>
                    {changes.slice(0, 200).map((c, i) => (
                      <tr key={i} className="border-t">
                        <td className="p-2 font-semibold">{c.size}</td>
                        <td className="p-2" title={levelName(c.level)}><span dir="ltr">{c.level}</span></td>
                        <td className="p-2">{c.period.label}</td>
                        <td className="p-2 text-center tabular-nums text-muted-foreground line-through">{c.from.toLocaleString('en-US')}</td>
                        <td className={`p-2 text-center font-bold tabular-nums ${c.to > c.from ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-400'}`}>{c.to.toLocaleString('en-US')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {changes.length > 200 && <p className="p-2 text-center text-xs text-muted-foreground">وغيرها {changes.length - 200}…</p>}
              </div>
            )}
          </div>
        </div>

        <UIDialog.DialogFooter className="gap-2">
          <Button variant="outline" onClick={onClose} disabled={saving}>إلغاء</Button>
          <Button onClick={apply} disabled={saving || !changes.length} className="gap-1.5 font-bold">
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            تقريب {changes.length || ''} سعر
          </Button>
        </UIDialog.DialogFooter>
      </UIDialog.DialogContent>
    </UIDialog.Dialog>
  );
}
