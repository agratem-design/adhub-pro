import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, ChevronDown, Loader2 } from 'lucide-react';
import { ZoomImage } from '@/components/composite-ops/ImageZoom';
import { tintStyle, useDesignPalette } from '@/components/composite-ops/OperationCard';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { supabase } from '@/integrations/supabase/client';
import { useContractPricing } from '@/hooks/useContractPricing';
import { usePricingDurations } from '@/hooks/usePricingDurations';
import { cn } from '@/lib/utils';
import { auditContract, auditFriendRental, contractBoardIds, inPeriod, nettingVerdict, periodPresets, rentalInPeriod, type AuditBillboard, type AuditContractRow, type AuditFriendRentalRow } from '@/utils/customerCategoryAudit';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  customerName: string;
  contracts: any[];
  /** إيجاراتنا من الزبون كشركة صديقة (friend_billboard_rentals) */
  friendRentals?: any[];
  /** كل العقود المرتبطة بإيجاراته لمعرفة مدتها وسعر صرفها */
  allContracts?: any[];
  friendCompanyName?: string | null;
}

const fmt = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 });
const signed = (n: number) => `${n > 0.005 ? '+' : ''}${fmt(n)}`;
const tone = (n: number) => (n > 0.005 ? 'text-emerald-600' : n < -0.005 ? 'text-destructive' : 'text-muted-foreground');
const pct = (d: number, base: number) => (base > 0 ? ` (${signed(Math.round((d / base) * 1000) / 10)}%)` : '');
const cur = (c: string) => (c === 'LYD' || !c ? 'د.ل' : c);

/** جرد عقود الزبون بفئة سعرية: القيمة الحالية مقابل القيمة لو طُبقت الفئة، كل عقد حسب مدته. */
export function CustomerCategoryAuditDialog({ open, onOpenChange, customerName, contracts, friendRentals = [], allContracts = [], friendCompanyName }: Props) {
  const { pricingData, loading: pricingLoading } = useContractPricing();
  const { data: durations } = usePricingDurations();
  const categories = useMemo(
    () => Array.from(new Set(pricingData.map((r: any) => String(r.customer_category || '').trim()).filter(Boolean))).sort(),
    [pricingData],
  );
  const lastCategory = useMemo(() => String(contracts.find(c => c.customer_category)?.customer_category || ''), [contracts]);
  const presets = useMemo(() => periodPresets([...contracts, ...friendRentals.map(r => ({ 'Contract Date': r.start_date }))]), [contracts, friendRentals]);
  const [showRentals, setShowRentals] = useState(false);
  const [category, setCategory] = useState('');
  const [periodKey, setPeriodKey] = useState('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [collapsed, setCollapsed] = useState<Set<number>>(new Set());
  useEffect(() => { if (open && !category) setCategory(lastCategory || categories[0] || ''); }, [open, category, lastCategory, categories]);

  const pickPreset = (key: string) => {
    const p = presets.find(x => x.key === key);
    setPeriodKey(key);
    if (p) { setFrom(p.from); setTo(p.to); }
  };

  const scoped = useMemo(() => contracts.filter(c => inPeriod(c, from, to)), [contracts, from, to]);
  const numbers = useMemo(() => scoped.map(c => Number(c.Contract_Number)).filter(Boolean), [scoped]);
  const scopedRentals = useMemo(() => friendRentals.filter(r => rentalInPeriod(r, from, to)), [friendRentals, from, to]);
  const ids = useMemo(() => Array.from(new Set([...scoped.flatMap(contractBoardIds), ...scopedRentals.map(r => String(r.billboard_id))])).map(Number).filter(Number.isFinite), [scoped, scopedRentals]);

  const { data: refs, isLoading, error } = useQuery({
    queryKey: ['customer-category-audit', numbers.join(','), ids.join(',')],
    enabled: open && (numbers.length > 0 || scopedRentals.length > 0),
    queryFn: async () => {
      const [bbRes, frRes] = await Promise.all([
        ids.length ? supabase.from('billboards').select('ID, Billboard_Name, Size, size_id, Level, friend_company_id').in('ID', ids) : Promise.resolve({ data: [], error: null }),
        numbers.length ? supabase.from('friend_billboard_rentals').select('contract_number, billboard_id, friend_rental_cost').in('contract_number', numbers) : Promise.resolve({ data: [], error: null }),
      ]);
      if (bbRes.error) throw bbRes.error;
      if (frRes.error) throw frRes.error;
      const billboards = new Map<string, AuditBillboard>((bbRes.data || []).map((b: any) => [String(b.ID), b]));
      const friendCosts = new Map<string, number>((frRes.data || []).map((r: any) => [`${r.contract_number}:${r.billboard_id}`, Number(r.friend_rental_cost || 0)]));
      return { billboards, friendCosts };
    },
  });

  const rows: AuditContractRow[] = useMemo(() => {
    if (!refs || !category) return [];
    return scoped.map(c => auditContract(c, category, refs.billboards, refs.friendCosts, pricingData, durations));
  }, [refs, category, scoped, pricingData, durations]);

  const rentalRows: AuditFriendRentalRow[] = useMemo(() => {
    if (!refs || !category) return [];
    const byNumber = new Map(allContracts.map(c => [Number(c.Contract_Number), c]));
    return scopedRentals.map(r => auditFriendRental(r, byNumber.get(Number(r.contract_number)), category, refs.billboards, pricingData, durations));
  }, [refs, category, scopedRentals, allContracts, pricingData, durations]);
  const rentalTotals = useMemo(() => rentalRows.reduce((t, r) => ({
    current: t.current + r.currentCost, next: t.next + (r.newCost ?? r.currentCost), missing: t.missing + (r.newCost == null ? 1 : 0),
  }), { current: 0, next: 0, missing: 0 }), [rentalRows]);
  const rentalDiff = rentalTotals.next - rentalTotals.current;

  const totals = useMemo(() => rows.reduce((t, r) => ({
    current: t.current + r.currentRental, next: t.next + r.newRental,
    curTotal: t.curTotal + r.currentTotal, estTotal: t.estTotal + r.estimatedTotal,
    curFriend: t.curFriend + r.currentFriendCost, newFriend: t.newFriend + r.newFriendCost,
    missing: t.missing + r.missingPrices, boards: t.boards + r.boards.length, levels: t.levels + r.levelIssues,
  }), { current: 0, next: 0, curTotal: 0, estTotal: 0, curFriend: 0, newFriend: 0, missing: 0, boards: 0, levels: 0 }), [rows]);
  const diff = totals.next - totals.current;
  const friendDiff = totals.newFriend - totals.curFriend;
  const hasFriend = rows.some(r => r.boards.some(b => b.isFriend));
  const mixedCurrency = new Set(rows.map(r => r.currency)).size > 1;
  const toggle = (n: number) => setCollapsed(prev => { const s = new Set(prev); s.has(n) ? s.delete(n) : s.add(n); return s; });
  const busy = pricingLoading || (isLoading && (numbers.length > 0 || scopedRentals.length > 0));
  const verdict = nettingVerdict(totals.next - totals.current, rentalDiff);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-6xl overflow-y-auto" dir="rtl">
        <DialogHeader className="text-right">
          <DialogTitle>جرد الفئة السعرية — {customerName}</DialogTitle>
          <DialogDescription>
            يقارن السعر المحفوظ في كل عقد (مهما كانت فئته وقتها) بسعر الفئة المختارة كما هو في الجدول اليوم، لنفس المدة ونفس اللوحات بمستواها الحالي. للعرض فقط، لا يُعدّل أي عقد.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 rounded-lg border border-border bg-muted/30 p-3">
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-[220px]">
              <Label htmlFor="audit-category" className="mb-1 block">الفئة السعرية المراد تطبيقها</Label>
              <select id="audit-category" value={category} onChange={e => setCategory(e.target.value)} className="h-10 w-full cursor-pointer rounded-md border border-input bg-background px-3 text-sm">
                {categories.map(v => <option key={v} value={v}>{v}{v === lastCategory ? ' — آخر فئة للزبون' : ''}</option>)}
              </select>
            </div>
          </div>
          <div>
            <p className="mb-1.5 text-sm font-medium">العقود والإيجارات التي بدأت في</p>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="الفترة">
              {presets.map(p => (
                <button key={p.key} type="button" onClick={() => pickPreset(p.key)} aria-pressed={periodKey === p.key}
                  className={cn('h-9 rounded-full border px-3 text-sm transition-colors', periodKey === p.key ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background hover:bg-muted')}>
                  {p.label}
                </button>
              ))}
              <button type="button" onClick={() => setPeriodKey('custom')} aria-pressed={periodKey === 'custom'}
                className={cn('h-9 rounded-full border px-3 text-sm transition-colors', periodKey === 'custom' ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background hover:bg-muted')}>
                فترة مخصصة
              </button>
            </div>
            {periodKey === 'custom' && (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <Label htmlFor="audit-from">من</Label><Input id="audit-from" type="date" className="w-44" value={from} onChange={e => setFrom(e.target.value)} />
                <Label htmlFor="audit-to">إلى</Label><Input id="audit-to" type="date" className="w-44" value={to} onChange={e => setTo(e.target.value)} />
              </div>
            )}
          </div>
        </div>

        {busy ? (
          <div className="flex items-center justify-center gap-2 py-10 text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />جارٍ الحساب…</div>
        ) : error ? (
          <p className="py-10 text-center text-destructive">تعذّر تحميل بيانات اللوحات. أعد فتح النافذة.</p>
        ) : !numbers.length && !scopedRentals.length ? (
          <p className="py-10 text-center text-muted-foreground">لا توجد عقود ولا إيجارات بدأت في هذه الفترة.</p>
        ) : (
          <>
            <section className="grid gap-3 sm:grid-cols-3" aria-live="polite">
              <div className="rounded-lg border border-border p-3">
                <p className="text-xs text-muted-foreground">الإيجار كما في العقود ({rows.length} عقد · {totals.boards} لوحة)</p>
                <p className="text-2xl font-bold tabular-nums">{fmt(totals.current)}</p>
              </div>
              <div className="rounded-lg border border-border p-3">
                <p className="text-xs text-muted-foreground">لو سُعّرت بفئة «{category}» اليوم</p>
                <p className="text-2xl font-bold tabular-nums">{fmt(totals.next)}</p>
              </div>
              <div className={cn('rounded-lg border p-3', diff > 0.005 ? 'border-emerald-500/40 bg-emerald-500/5' : diff < -0.005 ? 'border-destructive/40 bg-destructive/5' : 'border-border')}>
                <p className="text-xs text-muted-foreground">{diff > 0.005 ? 'زيادة' : diff < -0.005 ? 'نقص' : 'بلا تغيير'}</p>
                <p className={cn('text-2xl font-bold tabular-nums', tone(diff))}>{signed(diff)}<span className="text-sm font-normal">{pct(diff, totals.current)}</span></p>
              </div>
              <p className="text-sm text-muted-foreground sm:col-span-3">
                بعد الخصم ومع نفس الطباعة والتركيب: إجمالي العقود <b className="tabular-nums text-foreground">{fmt(totals.curTotal)}</b> يصبح تقريباً <b className="tabular-nums text-foreground">{fmt(totals.estTotal)}</b>.
                {mixedCurrency && ' تنبيه: العقود بعملات مختلفة، فالمجاميع تقريبية.'}
              </p>
              {hasFriend && (
                <div className="rounded-lg border border-violet-500/40 bg-violet-500/5 p-3 text-sm sm:col-span-3">
                  لوحات شركات صديقة داخل عقوده (نفس الفئة ونفس المقاس): <b className="tabular-nums">{fmt(totals.curFriend)}</b> ← <b className="tabular-nums">{fmt(totals.newFriend)}</b> <span className="tabular-nums">({signed(friendDiff)})</span>
                  <span className="mr-2 text-muted-foreground">· صافي الفرق لك:</span> <b className={cn('tabular-nums', tone(diff - friendDiff))}>{signed(diff - friendDiff)}</b>
                </div>
              )}
            </section>

            {friendRentals.length > 0 && (
              <section className="space-y-3 rounded-xl border-2 border-violet-500/40 bg-violet-500/5 p-3" aria-live="polite">
                <h3 className="font-bold">المقاصة مع إيجاراتنا منه{friendCompanyName ? ` (${friendCompanyName})` : ''}: نفس الفئة لنفس المقاس</h3>
                <div className="grid gap-2 sm:grid-cols-3">
                  <div className="rounded-lg bg-background/80 p-2">
                    <p className="text-xs text-muted-foreground">يزيد عليه في عقوده</p>
                    <p className={cn('text-xl font-bold tabular-nums', tone(diff))}>{signed(diff)}</p>
                    <p className="text-xs text-muted-foreground tabular-nums">{fmt(totals.current)} ← {fmt(totals.next)}</p>
                  </div>
                  <div className="rounded-lg bg-background/80 p-2">
                    <p className="text-xs text-muted-foreground">يزيد علينا في إيجاراته ({rentalRows.length} لوحة)</p>
                    <p className={cn('text-xl font-bold tabular-nums', tone(-rentalDiff))}>{signed(rentalDiff)}</p>
                    <p className="text-xs text-muted-foreground tabular-nums">{fmt(rentalTotals.current)} ← {fmt(rentalTotals.next)}</p>
                  </div>
                  <div className={cn('rounded-lg p-2', verdict.cancels ? 'bg-sky-500/10' : verdict.net > 0 ? 'bg-emerald-500/10' : 'bg-destructive/10')}>
                    <p className="text-xs text-muted-foreground">الصافي بعد المقاصة</p>
                    <p className={cn('text-xl font-bold tabular-nums', verdict.cancels ? 'text-sky-600' : tone(verdict.net))}>{signed(verdict.net)}</p>
                    <p className="text-sm font-semibold">{verdict.text}</p>
                  </div>
                </div>
                {!scopedRentals.length && <p className="text-sm text-muted-foreground">لا توجد إيجارات منه في هذه الفترة.</p>}
                {rentalTotals.missing > 0 && <p className="text-sm text-amber-700">{rentalTotals.missing} لوحة من إيجاراته بلا سعر في فئة «{category}»، فبقيت تكلفتها الحالية.</p>}
                {rentalRows.length > 0 && <button type="button" onClick={() => setShowRentals(v => !v)} aria-expanded={showRentals} className="inline-flex items-center gap-1 text-sm text-primary hover:underline">
                  <ChevronDown className={cn('h-4 w-4 transition-transform', !showRentals && 'rotate-90')} />{showRentals ? 'إخفاء لوحات الإيجار' : 'عرض لوحات الإيجار'}
                </button>}
                {showRentals && (
                  <div className="overflow-x-auto rounded-lg border border-border bg-background/80">
                    <table className="w-full text-sm">
                      <thead className="text-xs text-muted-foreground">
                        <tr className="border-b border-border text-right">
                          <th className="p-2">اللوحة</th><th className="p-2">في عقد</th><th className="p-2">الفترة</th><th className="p-2">المقاس</th><th className="p-2">المستوى</th>
                          <th className="p-2">التكلفة الحالية</th><th className="p-2">بالفئة</th><th className="p-2">الفرق</th><th className="p-2">كيف حُسب</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rentalRows.map(r => {
                          const d = r.newCost != null ? r.newCost - r.currentCost : null;
                          return (
                            <tr key={`${r.contractNumber}:${r.billboardId}:${r.startDate}`} className="border-b border-border/60 last:border-0">
                              <td className="p-2">{r.name} <span className="text-xs text-muted-foreground">#{r.billboardId}</span></td>
                              <td className="p-2 tabular-nums">#{r.contractNumber}</td>
                              <td className="p-2 text-xs tabular-nums">{r.startDate} ← {r.endDate}<span className="block text-muted-foreground">{r.durationLabel}</span></td>
                              <td className="p-2">{r.size || '—'}</td>
                              <td className={cn('p-2', LEVEL_STYLE[r.levelStatus])}><span className="font-semibold">{r.level || '—'}</span>{r.levelStatus !== 'ok' && <span className="block text-xs">{r.levelNote}</span>}</td>
                              <td className="p-2 tabular-nums">{fmt(r.currentCost)}</td>
                              <td className="p-2 font-semibold tabular-nums">{r.newCost != null ? fmt(r.newCost) : '—'}</td>
                              <td className={cn('p-2 font-semibold tabular-nums', d != null && tone(-d))}>{d != null ? signed(d) : '—'}</td>
                              <td className={cn('p-2 text-xs', r.newCost == null ? 'text-amber-600' : 'text-muted-foreground')}>{r.source}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
                <p className="text-xs text-muted-foreground">زيادة إيجاراته تكلفة علينا (بالأحمر)، وزيادة عقوده دخل لنا (بالأخضر). «يلغي» عندما يكون الصافي ضمن 5% من الفرق الأكبر.</p>
              </section>
            )}

            {totals.levels > 0 ? <p className="flex items-center gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-2 text-sm"><AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />{totals.levels} لوحة مستواها يحتاج مراجعة (بلا مستوى، أو تغيّر منذ العقد، أو غير مسعّر في الفئة). انظر عمود «المستوى».</p>
              : <p className="flex items-center gap-2 text-sm text-emerald-600"><CheckCircle2 className="h-4 w-4" />مستويات كل اللوحات سليمة ومسعّرة في فئة «{category}».</p>}
            {totals.missing > 0 && <p className="rounded-md border border-amber-500/40 bg-amber-500/10 p-2 text-sm">{totals.missing} لوحة لا يوجد لمقاسها ومستواها سعر في فئة «{category}»، فبقي سعرها السابق ولم تُحسب في الفرق. أكمل جدول أسعار الفئة لتدخل في الجرد.</p>}

            <div className="space-y-4">
              {rows.map(r => <ContractAuditCard key={r.contractNumber} r={r} category={category} open={collapsed.has(r.contractNumber)} onToggle={() => toggle(r.contractNumber)} />)}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

const LEVEL_STYLE: Record<string, string> = {
  ok: 'text-emerald-600',
  changed: 'text-amber-600',
  missing: 'text-destructive',
  'not-in-category': 'text-destructive',
};

function ContractAuditCard({ r, category, open, onToggle }: { r: AuditContractRow; category: string; open: boolean; onToggle: () => void }) {
  const { urls, colors } = useDesignPalette(r.contractNumber);
  const hasFriend = r.boards.some(b => b.isFriend);
  return (
    <article style={tintStyle(colors)} className={cn('overflow-hidden rounded-xl border-2 bg-card', !colors && 'border-border')}>
      <div className="flex flex-col sm:flex-row">
        <div className="h-44 w-full shrink-0 border-b border-border/60 sm:h-auto sm:min-h-[170px] sm:w-56 sm:border-b-0 sm:border-l">
          <ZoomImage src={urls[0]} alt={`تصميم عقد ${r.contractNumber}`} title={`عقد #${r.contractNumber}`} className="h-full w-full bg-black/5"
            gallery={urls.map((src, i) => ({ src, label: `تصميم ${i + 1}` }))} />
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-3 p-3">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="text-lg font-bold tabular-nums">عقد #{r.contractNumber}</span>
            <span className="text-base font-semibold">{r.adType || 'بدون نوع إعلان'}</span>
            {r.levelIssues > 0 && <span className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-1.5 py-0.5 text-xs text-amber-700"><AlertTriangle className="h-3 w-3" />{r.levelIssues} مستوى للمراجعة</span>}
          </div>
          <p className="text-sm text-muted-foreground tabular-nums">{r.startDate} ← {r.endDate} · {r.durationLabel} · {r.boards.length} لوحة · بالعملة {cur(r.currency)}</p>
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-lg bg-background/80 p-2"><p className="text-xs text-muted-foreground">المحفوظ في العقد</p><p className="text-lg font-bold tabular-nums">{fmt(r.currentRental)}</p></div>
            <div className="rounded-lg bg-background/80 p-2"><p className="text-xs text-muted-foreground">بفئة «{category}» الآن</p><p className="text-lg font-bold tabular-nums">{fmt(r.newRental)}</p></div>
            <div className="rounded-lg bg-background/80 p-2"><p className="text-xs text-muted-foreground">الفرق</p><p className={cn('text-lg font-bold tabular-nums', tone(r.diff))}>{signed(r.diff)}<span className="text-xs font-normal">{pct(r.diff, r.currentRental)}</span></p></div>
          </div>
          <button type="button" onClick={onToggle} aria-expanded={open} className="inline-flex w-fit items-center gap-1 text-sm text-primary hover:underline">
            <ChevronDown className={cn('h-4 w-4 transition-transform', !open && 'rotate-90')} />{open ? 'إخفاء تفاصيل اللوحات' : 'عرض تفاصيل اللوحات'}
          </button>
        </div>
      </div>
      {open && (
        <div className="overflow-x-auto border-t border-border bg-background/60">
          <table className="w-full text-sm">
            <thead className="text-xs text-muted-foreground">
              <tr className="border-b border-border text-right">
                <th className="p-2">اللوحة</th><th className="p-2">المقاس</th><th className="p-2">المستوى</th>
                <th className="p-2">المحفوظ في العقد</th><th className="p-2">سعر الفئة الآن</th><th className="p-2">الفرق</th><th className="p-2">كيف حُسب</th>
                {hasFriend && <th className="p-2">إيجار الصديق: سابق ← جديد</th>}
              </tr>
            </thead>
            <tbody>
              {r.boards.map(b => {
                const d = b.newRental != null && b.currentRental != null ? b.newRental - b.currentRental : null;
                return (
                  <tr key={b.billboardId} className="border-b border-border/60 last:border-0">
                    <td className="p-2">{b.name} <span className="text-xs text-muted-foreground">#{b.billboardId}</span>{b.isFriend && <span className="mr-1 rounded bg-violet-500/15 px-1 text-xs text-violet-600">صديق</span>}</td>
                    <td className="p-2">{b.size || '—'}</td>
                    <td className={cn('p-2', LEVEL_STYLE[b.levelStatus])}>
                      <span className="font-semibold">{b.level || '—'}</span>
                      {b.levelStatus === 'ok' ? <CheckCircle2 className="mr-1 inline h-3.5 w-3.5" /> : <span className="block text-xs">{b.levelNote}</span>}
                    </td>
                    <td className="p-2 tabular-nums">{b.currentRental != null ? fmt(b.currentRental) : '—'}</td>
                    <td className="p-2 font-semibold tabular-nums">{b.newRental != null ? fmt(b.newRental) : '—'}</td>
                    <td className={cn('p-2 font-semibold tabular-nums', d != null && tone(d))}>{d != null ? signed(d) : '—'}</td>
                    <td className={cn('p-2 text-xs', b.newRental == null ? 'text-amber-600' : 'text-muted-foreground')}>{b.newSource}</td>
                    {hasFriend && <td className="p-2 tabular-nums">{b.isFriend ? `${b.currentFriendCost != null ? fmt(b.currentFriendCost) : '—'} ← ${b.newFriendCost != null ? fmt(b.newFriendCost) : '—'}` : ''}</td>}
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="border-t border-border px-3 py-2 text-xs text-muted-foreground">
            المحفوظ: {r.currentSource}. خصم العقد {fmt(r.discount)} · الإجمالي بعد الخصم والخدمات {fmt(r.currentTotal)} ← تقريباً {fmt(r.estimatedTotal)} بنفس نسبة الخصم.
          </p>
        </div>
      )}
    </article>
  );
}
