import { useEffect, useMemo, useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { CalendarClock, Loader2, RotateCcw, Wrench, CalendarX2, Check, ArrowDown } from 'lucide-react';
import { toast } from 'sonner';
import { format } from 'date-fns';
import { ar } from 'date-fns/locale';
import {
  AlignmentContext, AlignmentChange, loadAlignmentContext, applyAlignment, addDaysStr, diffDays,
  previewAvailability, AvailabilityTone,
} from '@/services/installationStartAlignment';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  contractNumber: number;
  onSuccess?: () => void;
}

type Mode = 'before' | 'after' | 'manual';
type Filter = 'all' | BoardStatus;
/** حالة اللوحة: late = رُكّبت بعد بداية إيجارها (تحتاج مزامنة)، early = قبلها، ontime = مطابقة، synced = زُومنت سابقاً، pending = لم تُركّب */
type BoardStatus = 'late' | 'early' | 'ontime' | 'synced' | 'renewed' | 'pending';

const STATUS_META: Record<BoardStatus, { label: string; cls: string }> = {
  late: { label: 'تحتاج مزامنة', cls: 'bg-amber-500/15 text-amber-600 dark:text-amber-400' },
  early: { label: 'رُكّبت قبل البداية', cls: 'bg-sky-500/15 text-sky-600 dark:text-sky-400' },
  ontime: { label: 'مطابقة للتركيب', cls: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' },
  synced: { label: 'تمت المزامنة', cls: 'bg-primary/15 text-primary' },
  renewed: { label: 'مجددة من عقد سابق', cls: 'bg-violet-500/15 text-violet-600 dark:text-violet-400' },
  pending: { label: 'لم تُركّب', cls: 'bg-muted text-muted-foreground' },
};

const TONE_CLS: Record<AvailabilityTone, string> = {
  available: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
  upcoming: 'bg-sky-500/15 text-sky-600 dark:text-sky-400',
  future: 'bg-violet-500/15 text-violet-600 dark:text-violet-400',
  booked: 'bg-muted text-muted-foreground',
};

const STATUS_DOT: Record<BoardStatus, string> = {
  late: 'bg-amber-500', early: 'bg-sky-500', ontime: 'bg-emerald-500', synced: 'bg-primary', renewed: 'bg-violet-500', pending: 'bg-muted-foreground/50',
};

const statusOf = (r: { installDate: string | null; currentStart: string; aligned: boolean; renewedFrom: number | null }): BoardStatus => {
  if (r.aligned) return 'synced';
  if (!r.installDate) return r.renewedFrom ? 'renewed' : 'pending';
  if (r.installDate > r.currentStart) return 'late';
  if (r.installDate < r.currentStart) return 'early';
  return 'ontime';
};
interface RowState { selected: boolean; days: string; mode: Mode; manualStart: string; restore: boolean }

const QUICK_DAYS = [0, 3, 5, 7, 10, 15];

const fmt = (d: string | null) => {
  if (!d) return '—';
  const [y, m, day] = d.split('-').map(Number);
  return format(new Date(y, m - 1, day), 'd MMM yyyy', { locale: ar });
};
const daysNum = (v: string) => Math.max(0, Math.floor(Number(v) || 0));

/** مفتاح تبديل صغير متعدد الخيارات */
function Segmented<T extends string>({ value, onChange, options, disabled }: {
  value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; disabled?: boolean;
}) {
  return (
    <div className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5" role="radiogroup">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          disabled={disabled}
          onClick={() => onChange(o.value)}
          className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors disabled:opacity-50 ${
            value === o.value ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function InstallationStartAlignmentDialog({ open, onOpenChange, contractNumber, onSuccess }: Props) {
  const [ctx, setCtx] = useState<AlignmentContext | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [globalDays, setGlobalDays] = useState('0');
  const [globalDir, setGlobalDir] = useState<'before' | 'after'>('before');
  const [filter, setFilter] = useState<Filter>('all');
  const [months, setMonths] = useState(4);
  const [rows, setRows] = useState<Record<number, RowState>>({});

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    setCtx(null);
    setFilter('all');
    loadAlignmentContext(contractNumber)
      .then((c) => {
        setCtx(c);
        if (c.rows.some((r) => statusOf(r) === 'late')) setFilter('late');
        const init: Record<number, RowState> = {};
        c.rows.forEach((r) => {
          const off = r.offsetDays ?? 0;
          init[r.billboardId] = {
            selected: statusOf(r) === 'late',
            days: String(Math.abs(off)),
            mode: off > 0 ? 'after' : 'before',
            manualStart: '',
            restore: false,
          };
        });
        setRows(init);
      })
      .catch((e) => toast.error(e.message || 'تعذر التحميل'))
      .finally(() => setLoading(false));
  }, [open, contractNumber]);

  const update = (id: number, patch: Partial<RowState>) => setRows((p) => ({ ...p, [id]: { ...p[id], ...patch } }));

  const preview = useMemo(() => {
    if (!ctx) return [];
    return ctx.rows.map((r) => {
      const s = rows[r.billboardId];
      let start: string | null = null;
      let offset = 0;
      if (s?.restore) start = r.baseStart;
      else if (s?.mode === 'manual') start = s.manualStart || null;
      else if (s && (r.installDate || r.renewedFrom)) {
        offset = s.mode === 'before' ? -daysNum(s.days) : daysNum(s.days);
        // المجددة بلا تركيب: الإزاحة تُحسب من بداية العقد الأصلية
        start = addDaysStr(r.installDate || r.baseStart, offset);
      }
      const end = s?.restore ? r.baseEnd : start ? addDaysStr(start, r.durationDays) : null;
      const delta = end ? diffDays(end, r.currentEnd) : 0;
      return { r, s, start, end, offset, delta };
    });
  }, [ctx, rows]);

  const visible = preview.filter((p) => filter === 'all' || statusOf(p.r) === filter);
  const countOf = (st: BoardStatus) => preview.filter((p) => statusOf(p.r) === st).length;
  const ready = preview.filter((p) => p.s?.selected && p.start);

  const applyGlobal = () => {
    setRows((prev) => {
      const next = { ...prev };
      preview.forEach(({ r }) => {
        const cur = next[r.billboardId];
        if (!cur || !cur.selected || cur.mode === 'manual' || cur.restore) return;
        next[r.billboardId] = { ...cur, days: globalDays, mode: globalDir };
      });
      return next;
    });
    toast.success('طُبّقت الإزاحة على اللوحات المحددة');
  };

  const selectInstalled = (on: boolean) => setRows((prev) => {
    const next = { ...prev };
    preview.forEach(({ r, start }) => { if (start) next[r.billboardId] = { ...next[r.billboardId], selected: on }; });
    return next;
  });

  const handleSave = async () => {
    if (!ctx) return;
    const changes: AlignmentChange[] = ready.map((p) => ({
      billboardId: p.r.billboardId,
      newStart: p.s!.restore ? null : p.start,
      installDate: p.s!.mode === 'manual' ? null : p.r.installDate,
      offsetDays: p.offset,
    }));
    if (!changes.length) { toast.error('اختر لوحة واحدة على الأقل لها تاريخ'); return; }
    setSaving(true);
    try {
      const n = await applyAlignment(ctx, changes);
      toast.success(`تم تحديث تواريخ ${n} لوحة`);
      onOpenChange(false);
      onSuccess?.();
    } catch (e: any) {
      toast.error(e.message || 'فشل الحفظ', { duration: 8000 });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-6xl max-h-[92vh] flex flex-col gap-4 p-0 overflow-hidden" dir="rtl">
        <DialogHeader className="border-b border-border bg-muted/20 px-6 pt-6 pb-4 text-right">
          <DialogTitle className="flex items-center gap-2 text-xl">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/15 text-primary"><CalendarClock className="h-5 w-5" /></span>
            بداية الإيجار من تاريخ التركيب
            <span className="text-sm font-normal text-muted-foreground">— العقد #{contractNumber}</span>
          </DialogTitle>
          <DialogDescription className="text-right">
            كل لوحة تبدأ من يوم تركيبها وتحتفظ بمدتها كاملة، فتتحرك نهايتها وتظهر في «المتاح» حسب التاريخ الجديد.
          </DialogDescription>
        </DialogHeader>

        {loading || !ctx ? (
          <div className="flex flex-1 items-center justify-center py-16"><Loader2 className="h-7 w-7 animate-spin text-muted-foreground" /></div>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col gap-4 px-6">
            {/* شريط الإزاحة الموحدة */}
            <div className="rounded-xl border border-primary/30 bg-primary/5 p-4">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
                <span className="text-sm font-bold">إزاحة موحّدة للوحات المحددة</span>
                <Segmented<'before' | 'after'>
                  value={globalDir}
                  onChange={setGlobalDir}
                  options={[{ value: 'before', label: 'قبل التركيب' }, { value: 'after', label: 'بعد التركيب' }]}
                />
                <div className="flex items-center gap-1.5">
                  {QUICK_DAYS.map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setGlobalDays(String(d))}
                      className={`h-8 min-w-8 rounded-lg border px-2 font-manrope text-sm font-bold transition-colors ${
                        daysNum(globalDays) === d ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background hover:border-primary/50'
                      }`}
                    >
                      {d}
                    </button>
                  ))}
                  <Input
                    type="number" min={0} value={globalDays}
                    onChange={(e) => setGlobalDays(e.target.value)}
                    className="h-8 w-20 text-center font-manrope font-bold" aria-label="عدد أيام الإزاحة"
                  />
                  <span className="text-xs text-muted-foreground">يوم</span>
                </div>
                <Button size="sm" onClick={applyGlobal} className="mr-auto gap-1.5"><Check className="h-4 w-4" />تطبيق على المحدد</Button>
              </div>
              <p className="mt-2 hidden text-xs text-muted-foreground sm:block">
                مثال: <b className="text-foreground">5 قبل التركيب</b> — لوحة رُكّبت يوم 10 تبدأ يوم 5. ويمكنك تغيير أي لوحة وحدها من بطاقتها.
              </p>
            </div>

            {/* التصفية والتحديد */}
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label="حالة اللوحة">
                <span className="ml-1 text-xs font-semibold text-muted-foreground">الحالة:</span>
                {(['all', 'late', 'synced', 'ontime', 'early', 'renewed', 'pending'] as Filter[]).map((st) => {
                  const n = st === 'all' ? preview.length : countOf(st);
                  const on = filter === st;
                  return (
                    <button
                      key={st}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => setFilter(st)}
                      className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                        on ? 'border-primary bg-primary text-primary-foreground'
                          : n === 0 ? 'border-border/60 text-muted-foreground/60 hover:text-muted-foreground'
                          : 'border-border bg-background hover:border-primary/50'
                      }`}
                    >
                      {st !== 'all' && <span className={`h-2 w-2 rounded-full ${STATUS_DOT[st]}`} />}
                      {st === 'all' ? 'الكل' : STATUS_META[st].label}
                      <span className="font-manrope">{n}</span>
                    </button>
                  );
                })}
              </div>
              <div className="mr-auto flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  نافذة «القادمة»
                  <select
                    value={months}
                    onChange={(e) => setMonths(Number(e.target.value))}
                    className="h-8 rounded-md border border-border bg-background px-2 font-manrope text-xs text-foreground"
                  >
                    {[1, 2, 3, 4, 5, 6, 9, 12].map((m) => <option key={m} value={m}>{m} {m === 1 ? 'شهر' : m === 2 ? 'شهرين' : 'أشهر'}</option>)}
                  </select>
                </label>
                <Button variant="ghost" size="sm" onClick={() => selectInstalled(true)}>تحديد الكل</Button>
                <Button variant="ghost" size="sm" onClick={() => selectInstalled(false)}>إلغاء التحديد</Button>
              </div>
            </div>

            {/* البطاقات */}
            <div className="min-h-0 flex-1 overflow-y-auto pb-2">
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                {visible.map(({ r, s, start, end, delta }) => {
                  if (!s) return null;
                  const installed = !!r.installDate;
                  const active = s.selected && !!start;
                  return (
                    <div
                      key={r.billboardId}
                      className={`flex flex-col rounded-xl border-2 bg-card transition-colors ${
                        active ? 'border-primary shadow-sm' : 'border-border'
                      } ${!installed && s.mode !== 'manual' && !s.restore ? 'opacity-75' : ''}`}
                    >
                      {/* رأس البطاقة */}
                      <label className="flex cursor-pointer items-start gap-3 p-3 pb-2">
                        <Checkbox
                          checked={s.selected}
                          disabled={!start}
                          onCheckedChange={(v) => update(r.billboardId, { selected: !!v })}
                          className="mt-1"
                          aria-label={`تحديد ${r.name}`}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-base font-bold">{r.name}</div>
                          <div className="text-xs text-muted-foreground">{r.size} · مدة <span className="font-manrope">{r.durationDays}</span> يوم</div>
                        </div>
                        <span className={`shrink-0 rounded-full px-2 py-1 text-[11px] font-bold ${STATUS_META[statusOf(r)].cls}`}>
                          {STATUS_META[statusOf(r)].label}
                          {statusOf(r) === 'renewed' && <span className="font-manrope"> #{r.renewedFrom}</span>}
                          {statusOf(r) === 'synced' && r.offsetDays ? (
                            <span className="font-manrope"> ({Math.abs(r.offsetDays)} {r.offsetDays < 0 ? 'قبل' : 'بعد'})</span>
                          ) : null}
                        </span>
                      </label>
                      <div className="mx-3 mb-2 flex items-center gap-1.5 text-xs text-muted-foreground">
                        {installed ? (
                          <><Wrench className="h-3.5 w-3.5 text-emerald-500" />تاريخ التركيب: <b className="font-manrope text-foreground">{fmt(r.installDate)}</b>
                            {statusOf(r) === 'late' && (
                              <span className="text-amber-600 dark:text-amber-400">— متأخر <span className="font-manrope">{diffDays(r.installDate!, r.currentStart)}</span> يوم عن بداية الإيجار</span>
                            )}
                          </>
                        ) : (
                          r.renewedFrom ? (
                            <><CalendarX2 className="h-3.5 w-3.5 text-violet-500" />بلا تركيب جديد — الإزاحة تُحسب من بداية العقد</>
                          ) : (
                            <><CalendarX2 className="h-3.5 w-3.5" />لا يوجد تاريخ تركيب بعد — استخدم «يدوي» إن أردت</>
                          )
                        )}
                      </div>

                      {/* المقارنة */}
                      <div className="mx-3 space-y-1.5 rounded-lg bg-muted/40 p-2.5 text-sm">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs text-muted-foreground">الحالي</span>
                          <span className="font-manrope text-muted-foreground">{fmt(r.currentStart)} ← {fmt(r.currentEnd)}</span>
                        </div>
                        <div className="flex justify-center text-muted-foreground/60"><ArrowDown className="h-3.5 w-3.5" /></div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-primary">الجديد</span>
                          {start ? (
                            <span className="font-manrope font-bold text-foreground">{fmt(start)} ← {fmt(end)}</span>
                          ) : (
                            <span className="text-xs text-muted-foreground">اختر «يدوي» وحدد تاريخاً</span>
                          )}
                        </div>
                        {start && (
                          <div className="flex justify-end">
                            {delta === 0 ? (
                              <span className="rounded-md bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">بدون تغيير</span>
                            ) : (
                              <span className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${
                                delta > 0 ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400' : 'bg-sky-500/15 text-sky-600 dark:text-sky-400'
                              }`}>
                                النهاية {delta > 0 ? 'تتأخر' : 'تتقدم'} <span className="font-manrope">{Math.abs(delta)}</span> يوم
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      {/* الحالة في تصدير المتاحة والقادمة */}
                      {(() => {
                        const av = previewAvailability(ctx, r.billboardId, s.selected ? start : null, s.selected ? end : null, months);
                        if (!av) return null;
                        const changed = av.now.tone !== av.after.tone || (av.after.tone === 'upcoming' && av.now.end !== av.after.end);
                        const chip = (a: typeof av.now) => (
                          <span className={`rounded-md px-2 py-0.5 font-bold ${TONE_CLS[a.tone]}`}>
                            {a.label}{a.tone === 'upcoming' && a.end ? <span className="font-manrope"> {fmt(a.end)}</span> : null}
                          </span>
                        );
                        return (
                          <div className="mx-3 mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
                            <span className="text-muted-foreground">في المتاح:</span>
                            {chip(av.now)}
                            {changed && <><span className="text-muted-foreground">←</span>{chip(av.after)}</>}
                          </div>
                        );
                      })()}

                      {/* التحكم */}
                      <div className="mt-auto flex flex-wrap items-center gap-2 p-3">
                        {s.restore ? (
                          <span className="flex-1 text-xs font-semibold text-primary">ستعود لتواريخ العقد الأصلية</span>
                        ) : (
                          <>
                            <Segmented<Mode>
                              value={s.mode}
                              onChange={(v) => update(r.billboardId, { mode: v, selected: v === 'manual' ? !!s.manualStart || s.selected : installed || s.selected })}
                              options={[
                                { value: 'before', label: 'قبل' },
                                { value: 'after', label: 'بعد' },
                                { value: 'manual', label: 'يدوي' },
                              ]}
                            />
                            {s.mode === 'manual' ? (
                              <Input
                                type="date" value={s.manualStart}
                                onChange={(e) => update(r.billboardId, { manualStart: e.target.value, selected: !!e.target.value })}
                                className="h-8 flex-1 min-w-32 font-manrope" aria-label="تاريخ البداية"
                              />
                            ) : (
                              <div className="flex items-center gap-1.5">
                                <Input
                                  type="number" min={0} value={s.days} disabled={!installed && !r.renewedFrom}
                                  onChange={(e) => update(r.billboardId, { days: e.target.value, ...(r.renewedFrom && !installed ? { selected: true } : {}) })}
                                  className="h-8 w-16 text-center font-manrope font-bold" aria-label="عدد الأيام"
                                />
                                <span className="text-xs text-muted-foreground">يوم</span>
                              </div>
                            )}
                          </>
                        )}
                        {r.aligned && (
                          <Button
                            type="button" size="sm" variant={s.restore ? 'default' : 'outline'}
                            className="mr-auto h-8 gap-1 text-xs"
                            onClick={() => update(r.billboardId, { restore: !s.restore, selected: true })}
                          >
                            <RotateCcw className="h-3.5 w-3.5" />{s.restore ? 'تراجع' : 'الأصلي'}
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
              {!visible.length && (
                <div className="py-12 text-center text-sm text-muted-foreground">
                  لا توجد لوحات بحالة «{filter === 'all' ? 'الكل' : STATUS_META[filter].label}» في هذا العقد
                </div>
              )}
            </div>
          </div>
        )}

        <DialogFooter className="flex-row items-center gap-2 border-t border-border bg-muted/20 px-6 py-4 sm:justify-between">
          <span className="text-sm text-muted-foreground">
            المحدد: <b className="font-manrope text-foreground">{ready.length}</b> لوحة — تاريخ نهاية العقد نفسه لا يتغير
          </span>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>إلغاء</Button>
            <Button onClick={handleSave} disabled={saving || loading || !ready.length} className="min-w-40 gap-2">
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <><Check className="h-4 w-4" />حفظ تواريخ {ready.length} لوحة</>}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
