import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Textarea } from '@/components/ui/textarea';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { usePricingDurations } from '@/hooks/usePricingDurations';
import { getContractDurationName } from '@/utils/pricingDuration';
import { preparePrintWindow, writePrintWindow, showPrintWindowError } from '@/utils/printWindowHelper';
import { EditSection, Field } from '@/components/contracts/edit/ui';
import {
  buildStoppedContractDocument, executeContractStop, loadBoardsContext, loadContract, loadCustomerContracts, previewContractStop,
  stoppableBoards, type StopContractPreview,
} from '@/services/contractFullStop';
import { ContractPDFDialog } from '@/components/Contract';
import {
  AlertTriangle, ArrowRight, CalendarDays, ChevronDown, ChevronLeft, FileText, Loader2, OctagonPause, Printer, User,
} from 'lucide-react';

type Customer = { id: string; name: string; company?: string | null };

const todayIso = () => new Date().toISOString().slice(0, 10);
// تاريخ الإيقاف = أول يوم لا يُحسب. «حتى نهاية الشهر» يعني أن الشهر يُحسب كاملاً، فالإيقاف يكون أول الشهر التالي
const firstDayAfterMonth = (ym: string) => {
  const [y, m] = ym.split('-').map(Number);
  return new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
};
const dayBefore = (iso: string) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
};
const addMonthsYm = (n: number) => {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};
const fmt = (n: number) => Number(n || 0).toLocaleString('ar-LY', { maximumFractionDigits: 2 });
/** أيام اللوحة بصيغة مفهومة: المستهلك والمتبقي من مدة اللوحة */
const daysText = (b: { elapsedDays: number; remainingDays: number; totalDays: number }) =>
  `${b.elapsedDays} يوم مستهلك · ${b.remainingDays} متبقٍ (من ${b.totalDays})`;
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

const ERRORS: Record<string, string> = {
  CONTRACT_VERSION_CONFLICT: 'العقد عُدّل من مستخدم آخر',
  BILLBOARD_NOT_IN_CONTRACT: 'اللوحة لم تعد ضمن العقد',
  MISSING_SAVED_PRICE: 'سعر اللوحة غير محفوظ',
  INVALID_PAUSE_DATE: 'تاريخ الإيقاف خارج فترة اللوحة',
  PERMISSION_DENIED: 'لا توجد صلاحية',
};
const errorText = (e: string) => Object.entries(ERRORS).find(([k]) => e.includes(k))?.[1] || e;

const STATUS: Record<StopContractPreview['status'], { label: string; cls: string }> = {
  active: { label: 'ساري', cls: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' },
  not_started: { label: 'لم يبدأ', cls: 'bg-sky-500/15 text-sky-600 dark:text-sky-400' },
  ended: { label: 'منتهٍ قبل التاريخ', cls: 'bg-muted text-muted-foreground' },
  no_boards: { label: 'بدون لوحات نشطة', cls: 'bg-muted text-muted-foreground' },
};

export default function ContractFullStop() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { data: durations } = usePricingDurations();

  const [customers, setCustomers] = useState<Customer[]>([]);
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [customerOpen, setCustomerOpen] = useState(false);
  const [stopDate, setStopDate] = useState(todayIso());
  const [month, setMonth] = useState('');
  const [contracts, setContracts] = useState<any[]>([]);
  const [ctx, setCtx] = useState<{ boards: Map<number, any>; installed: Map<string, boolean> } | null>(null);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  const [hideEnded, setHideEnded] = useState(false);
  const [printDetails, setPrintDetails] = useState(true);
  // افتراضياً كل اللوحات مركّبة (التركيب/الطباعة لا تُسترد)؛ التفعيل يسترد خدمات اللوحات غير المركّبة فعلياً
  const [refundUninstalled, setRefundUninstalled] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmChecked, setConfirmChecked] = useState(false);
  const [notes, setNotes] = useState('');
  const [executing, setExecuting] = useState<{ done: number; total: number } | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    supabase.from('customers').select('id,name,company').order('name').then(({ data }) => setCustomers((data as Customer[]) || []));
  }, []);

  // فتح الصفحة من عقد: ?contract=رقم يحدد زبونه ويختار العقد
  const presetContract = Number(searchParams.get('contract') || 0);
  useEffect(() => {
    if (!presetContract) return;
    loadContract(presetContract).then(c => {
      if (!c) return;
      setCustomer({ id: c.customer_id || '', name: c['Customer Name'] || '' });
      setSelected(new Set([presetContract]));
    }).catch(() => toast.error('تعذر تحميل العقد'));
  }, [presetContract]);

  useEffect(() => {
    if (!customer) { setContracts([]); setCtx(null); return; }
    let active = true;
    setLoading(true);
    (async () => {
      try {
        // كل عقود الزبون؛ المنتهية والموقوفة بالكامل تظهر بحالتها ولا يمكن تحديدها للإيقاف
        const list = await loadCustomerContracts(customer.id || null, customer.name);
        const context = await loadBoardsContext(list);
        if (!active) return;
        setContracts(list);
        setCtx(context);
        if (!presetContract) setSelected(new Set());
      } catch (e: any) {
        toast.error(e?.message || 'تعذر تحميل العقود');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [customer?.id, customer?.name, reloadKey]);

  const previews = useMemo(() => !ctx ? [] : contracts.map(c =>
    previewContractStop(c, stopDate, ctx, getContractDurationName(c, durations), refundUninstalled)), [contracts, ctx, stopDate, durations, refundUninstalled]);
  const visible = previews.filter(p => !hideEnded || (p.status !== 'ended' && p.status !== 'no_boards'));
  const chosen = previews.filter(p => selected.has(p.contractNumber));
  const executable = chosen.filter(p => stoppableBoards(p).length > 0);
  const totals = chosen.reduce((t, p) => ({
    total: t.total + p.total, paid: t.paid + p.paid, refundSum: t.refundSum + p.refundSum,
    newTotal: t.newTotal + p.newTotal, newRemaining: t.newRemaining + p.newRemaining, credit: t.credit + p.credit,
  }), { total: 0, paid: 0, refundSum: 0, newTotal: 0, newRemaining: 0, credit: 0 });
  // الصافي بعد مقاصة أرصدة الزبون مع المتبقي عليه: موجب = نطلبه من الزبون، سالب = نردّه للزبون
  const net = totals.newTotal - totals.paid;
  const netLabel = net > 0 ? 'الصافي المطلوب من الزبون' : net < 0 ? 'الصافي المستحق للزبون' : 'لا يوجد مبلغ مستحق على أي طرف';
  const symbol = chosen[0]?.currencySymbol || 'د.ل';
  const allSelectable = visible.filter(p => p.status !== 'ended' && p.status !== 'no_boards');

  // طباعة العقد بقالب العقود نفسه، بنسخة محسوبة كما ستكون بعد الإيقاف (لا يُحفظ شيء)
  const [stoppedDoc, setStoppedDoc] = useState<any>(null);
  const [preparingDoc, setPreparingDoc] = useState<number | null>(null);
  const openStoppedContract = async (p: StopContractPreview) => {
    setPreparingDoc(p.contractNumber);
    try { setStoppedDoc(await buildStoppedContractDocument(p, stopDate)); }
    catch (e: any) { toast.error(e?.message || 'تعذر تجهيز العقد للطباعة'); }
    finally { setPreparingDoc(null); }
  };

  const toggle = (set: Set<number>, n: number) => { const s = new Set(set); s.has(n) ? s.delete(n) : s.add(n); return s; };
  const pickMonth = (ym: string) => { setMonth(ym); if (ym) setStopDate(firstDayAfterMonth(ym)); };

  const print = () => {
    if (!chosen.length) { toast.error('اختر عقداً واحداً على الأقل'); return; }
    const title = `كشف إيقاف عقود ${customer?.name || ''} بتاريخ ${stopDate}`;
    const win = preparePrintWindow(title);
    // عزل التواريخ عن اتجاه RTL حتى لا تنقلب أجزاؤها في الطباعة
    const dt = (v: unknown) => `<bdi dir="ltr">${esc(v)}</bdi>`;
    try {
      const rows = chosen.map((p, i) => `
        <tr class="main">
          <td>${i + 1}</td><td><b>#${p.contractNumber}</b><div class="sub">${esc(p.adType)}</div></td>
          <td>${dt(p.startDate)} ← ${dt(p.endDate)}<div class="sub">${esc(p.durationLabel)}</div></td>
          <td>${p.boards.filter(b => !b.blocked).length}</td>
          <td>${p.elapsedLabel}</td><td>${p.remainingLabel}</td>
          <td>${fmt(p.total)}</td><td class="neg">${fmt(p.refundSum)}</td><td><b>${fmt(p.newTotal)}</b></td>
          <td>${fmt(p.paid)}</td><td>${p.credit > 0 ? `<span class="pos">رصيد ${fmt(p.credit)}</span>` : fmt(p.newRemaining)}</td>
        </tr>
        ${printDetails ? `<tr><td></td><td colspan="10"><table class="det"><thead><tr><th>الموقع (أقرب نقطة دالة · المنطقة · البلدية)</th><th>المقاس</th><th>الفترة</th><th>سعر اللوحة</th><th>تركيب/طباعة (لا تُسترد)</th><th>المدة: مستهلك / متبقٍ</th><th>المخصوم</th><th>يبقى</th></tr></thead><tbody>
          ${p.boards.map(b => `<tr><td>${esc(b.location || b.name)}</td><td>${esc(b.size)}</td><td>${dt(b.start)} ← ${dt(b.end)}</td><td>${fmt(b.fullPrice)}</td>
            <td>${b.blocked || !b.servicesCost ? '—' : b.installed ? fmt(b.servicesCost) : 'تُسترد'}</td>
            <td>${b.blocked ? esc(b.blocked) : esc(daysText(b))}</td><td>${b.blocked ? '—' : fmt(b.refund)}</td><td>${fmt(b.blocked ? b.fullPrice : b.consumed)}</td></tr>`).join('')}
        </tbody></table></td></tr>` : ''}`).join('');
      const html = `<!DOCTYPE html><html dir="rtl" lang="ar"><head><meta charset="UTF-8"><title>${esc(title)}</title>
        <style>
          @page { size: A4 landscape; margin: 0; }
          body { font-family: 'Doran','Tajawal',sans-serif; margin: 0; color: #0f172a; }
          .page { padding: 14mm 12mm; }
          h1 { font-size: 18px; margin: 0 0 4px; } .meta { font-size: 12px; color: #475569; margin-bottom: 12px; }
          table { width: 100%; border-collapse: collapse; font-size: 11px; }
          th, td { border: 1px solid #cbd5e1; padding: 5px 6px; text-align: right; vertical-align: top; }
          thead th { background: #f1f5f9; }
          td, th { font-variant-numeric: tabular-nums; }
          .sub { color: #64748b; font-size: 10px; } .neg { color: #b91c1c; } .pos { color: #047857; font-weight: 700; }
          .det { font-size: 10px; margin: 2px 0; } .det th { background: #f8fafc; font-weight: 600; }
          tfoot td { background: #fef3c7; font-weight: 800; }
          tfoot tr.net td { background: ${net < 0 ? '#d1fae5' : '#fde68a'}; font-size: 13px; }
          .note { margin-top: 10px; font-size: 10px; color: #64748b; line-height: 1.7; }
        </style></head><body><div class="page">
        <h1>كشف تكلفة الإيقاف الكلي للعقود</h1>
        <div class="meta">الزبون: <b>${esc(customer?.name)}</b>${customer?.company ? ` · ${esc(customer.company)}` : ''} · تاريخ الإيقاف: <b>${dt(stopDate)}</b> · عدد العقود: ${chosen.length} · تاريخ الطباعة: ${dt(todayIso())}</div>
        <table><thead><tr><th>#</th><th>العقد</th><th>الفترة</th><th>اللوحات</th><th>الأيام المستهلكة</th><th>الأيام المتبقية</th><th>إجمالي العقد</th><th>يُخصم بالإيقاف</th><th>الإجمالي بعد الإيقاف</th><th>المدفوع</th><th>المتبقي بعد الإيقاف</th></tr></thead>
        <tbody>${rows}</tbody>
        <tfoot><tr><td colspan="6">الإجمالي (${symbol})</td><td>${fmt(totals.total)}</td><td>${fmt(totals.refundSum)}</td><td>${fmt(totals.newTotal)}</td><td>${fmt(totals.paid)}</td><td>${fmt(totals.newRemaining)}${totals.credit > 0 ? ` · رصيد للزبون − ${fmt(totals.credit)}` : ''}</td></tr>
          <tr class="net"><td colspan="10">${netLabel}</td><td>${fmt(Math.abs(net))} ${symbol}</td></tr></tfoot></table>
        <div class="note">يُحسب لكل لوحة: الإيجار × الأيام المتبقية ÷ أيام الفترة، مقرّباً لأعلى 100. خدمات الطباعة والتركيب المنفذة تبقى محسوبة، وتُخصم كاملة للوحات غير المركّبة. هذا كشف تقديري ولا يُعد إيقافاً حتى يُنفّذ.</div>
        </div></body></html>`;
      writePrintWindow(win, html, { title, landscape: true });
    } catch (e) {
      showPrintWindowError(win, 'تعذر تجهيز الكشف');
    }
  };

  const execute = async () => {
    setConfirmOpen(false);
    const total = executable.reduce((s, p) => s + p.boards.filter(b => !b.blocked && b.remainingDays > 0).length, 0);
    let done = 0;
    setExecuting({ done, total });
    const failures: string[] = [];
    let stoppedContracts = 0;
    for (const p of executable) {
      const res = await executeContractStop(p, notes, () => { done += 1; setExecuting({ done, total }); });
      if (res.stopped > 0) stoppedContracts += 1;
      res.failed.forEach(f => failures.push(`#${p.contractNumber} · ${f.name}: ${errorText(f.error)}`));
    }
    setExecuting(null);
    setConfirmChecked(false);
    setNotes('');
    if (failures.length) toast.error(`تعذر إيقاف ${failures.length} لوحة:\n${failures.slice(0, 5).join('\n')}`, { duration: 12000 });
    if (stoppedContracts) toast.success(`تم الإيقاف الكلي لـ ${stoppedContracts} عقد بتاريخ ${stopDate}`);
    setReloadKey(k => k + 1);
  };

  return (
    <div className="min-h-screen bg-muted/20" dir="rtl">
      <header className="sticky top-0 z-30 border-b border-border bg-background/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center gap-3 px-3 py-2.5 md:px-4">
          <Button variant="outline" size="icon" className="h-9 w-9" onClick={() => navigate(-1)} aria-label="رجوع"><ArrowRight className="h-4 w-4" /></Button>
          <div className="min-w-0 flex-1">
            <h1 className="text-lg font-bold">الإيقاف الكلي للعقود</h1>
            <p className="text-xs text-muted-foreground">اختر الزبون وتاريخ الإيقاف لمعرفة تكلفة كل عقد، ثم اطبع الكشف أو نفّذ الإيقاف</p>
          </div>
          <Button variant="outline" size="sm" className="h-9 gap-1.5" onClick={print} disabled={!chosen.length}><Printer className="h-4 w-4" />طباعة الكشف</Button>
          <Button size="sm" className="h-9 gap-1.5 bg-rose-600 text-white hover:bg-rose-700" disabled={!executable.length || !!executing} onClick={() => setConfirmOpen(true)}>
            {executing ? <Loader2 className="h-4 w-4 animate-spin" /> : <OctagonPause className="h-4 w-4" />}
            {executing ? `جارٍ الإيقاف ${executing.done}/${executing.total}` : `تنفيذ الإيقاف (${executable.length})`}
          </Button>
        </div>
      </header>

      <main className="mx-auto max-w-[1400px] space-y-4 p-3 md:p-4">
        <EditSection icon={User} title="الزبون وتاريخ الإيقاف" description="تظهر كل عقود الزبون؛ اللوحات المنتهية فترتها قبل التاريخ لا يُخصم منها شيء">
          <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
            <Field label="الزبون" icon={User}>
              <Popover open={customerOpen} onOpenChange={setCustomerOpen}>
                <PopoverTrigger asChild>
                  <Button variant="outline" role="combobox" className="h-10 w-full justify-between font-medium">
                    <span className={customer ? '' : 'text-muted-foreground'}>{customer?.name || 'اختر الزبون'}</span>
                    <ChevronDown className="h-4 w-4 text-muted-foreground" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="z-[10000] w-[var(--radix-popover-trigger-width)] p-0">
                  <Command>
                    <CommandInput placeholder="ابحث عن زبون..." className="h-10" />
                    <CommandList className="max-h-64">
                      <CommandEmpty>لا يوجد زبون مطابق</CommandEmpty>
                      <CommandGroup>
                        {customers.map(c => (
                          <CommandItem key={c.id} value={`${c.name} ${c.company || ''}`} className="cursor-pointer"
                            onSelect={() => { setCustomer(c); setCustomerOpen(false); if (presetContract) navigate('/admin/contract-full-stop', { replace: true }); }}>
                            <div className="flex flex-col"><span>{c.name}</span>{c.company && <span className="text-xs text-muted-foreground">{c.company}</span>}</div>
                          </CommandItem>
                        ))}
                      </CommandGroup>
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>
            </Field>
            <Field label="تاريخ الإيقاف" icon={CalendarDays} hint={stopDate ? `تاريخ الإيقاف هو أول يوم لا يُحسب؛ آخر يوم يُحسب: ${dayBefore(stopDate)}` : 'تاريخ الإيقاف هو أول يوم لا يُحسب'}>
              <div className="flex flex-wrap items-center gap-2">
                <Input type="date" value={stopDate} onChange={e => { setStopDate(e.target.value); setMonth(''); }} className="h-10 w-44 tabular-nums" />
                {[
                  { label: 'اليوم', on: () => { setStopDate(todayIso()); setMonth(''); } },
                  { label: 'حتى نهاية هذا الشهر', on: () => pickMonth(addMonthsYm(0)) },
                  { label: 'حتى نهاية الشهر القادم', on: () => pickMonth(addMonthsYm(1)) },
                ].map(b => <Button key={b.label} type="button" variant="outline" size="sm" className="h-10" onClick={b.on}>{b.label}</Button>)}
                <Input type="month" value={month} onChange={e => pickMonth(e.target.value)} className="h-10 w-40" aria-label="حتى نهاية شهر معين" title="يُحسب الشهر المختار كاملاً" />
              </div>
            </Field>
          </div>
        </EditSection>

        {customer && (
          <section className="overflow-hidden rounded-xl border border-border bg-card">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
              <div>
                <h2 className="text-base font-semibold">عقود {customer.name}</h2>
                <p className="text-xs text-muted-foreground">{loading ? 'جارٍ التحميل...' : `${visible.length} عقد · المحدد ${chosen.length}`}</p>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-sm">
                <label className="flex cursor-pointer items-center gap-2"><Checkbox checked={hideEnded} onCheckedChange={v => setHideEnded(!!v)} />إخفاء المنتهية والموقوفة</label>
                <label className="flex cursor-pointer items-center gap-2"><Checkbox checked={printDetails} onCheckedChange={v => setPrintDetails(!!v)} />تفصيل اللوحات في الطباعة</label>
                <label className="flex cursor-pointer items-center gap-2" title="افتراضياً تُعامل كل اللوحات كمركّبة ولا يُسترد التركيب/الطباعة">
                  <Checkbox checked={refundUninstalled} onCheckedChange={v => setRefundUninstalled(!!v)} />استرداد التركيب/الطباعة للوحات غير المركّبة
                </label>
              </div>
            </div>

            {loading ? (
              <div className="flex items-center justify-center gap-2 p-10 text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" />جارٍ حساب العقود...</div>
            ) : visible.length === 0 ? (
              <p className="p-10 text-center text-sm text-muted-foreground">{previews.length ? 'كل العقود منتهية أو موقوفة؛ ألغِ «إخفاء المنتهية والموقوفة» لعرضها.' : 'لا توجد عقود لهذا الزبون.'}</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[980px] text-sm">
                  <thead className="bg-muted/40 text-xs text-muted-foreground">
                    <tr>
                      <th className="w-10 px-3 py-2">
                        <Checkbox aria-label="تحديد كل العقود"
                          checked={allSelectable.length > 0 && allSelectable.every(p => selected.has(p.contractNumber))}
                          onCheckedChange={v => setSelected(v ? new Set(allSelectable.map(p => p.contractNumber)) : new Set())} />
                      </th>
                      <th className="px-3 py-2 text-right font-medium">العقد</th>
                      <th className="px-3 py-2 text-right font-medium">الفترة</th>
                      <th className="px-3 py-2 text-right font-medium">اللوحات</th>
                      <th className="px-3 py-2 text-left font-medium">الأيام المستهلكة</th>
                      <th className="px-3 py-2 text-left font-medium">الأيام المتبقية</th>
                      <th className="px-3 py-2 text-left font-medium">إجمالي العقد</th>
                      <th className="px-3 py-2 text-left font-medium">يُخصم بالإيقاف</th>
                      <th className="px-3 py-2 text-left font-medium">بعد الإيقاف</th>
                      <th className="px-3 py-2 text-left font-medium">المدفوع</th>
                      <th className="px-3 py-2 text-left font-medium">المتبقي بعد الإيقاف</th>
                      <th className="w-10" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {visible.map(p => {
                      const disabled = p.status === 'ended' || p.status === 'no_boards';
                      const open = expanded.has(p.contractNumber);
                      const blocked = p.boards.filter(b => b.blocked).length;
                      return [
                        <tr key={p.contractNumber} className={cn('hover:bg-muted/30', selected.has(p.contractNumber) && 'bg-primary/5', disabled && 'opacity-60')}>
                          <td className="px-3 py-2.5 text-center">
                            <Checkbox disabled={disabled} checked={selected.has(p.contractNumber)} aria-label={`تحديد العقد ${p.contractNumber}`}
                              onCheckedChange={() => setSelected(s => toggle(s, p.contractNumber))} />
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="flex items-center gap-2">
                              <button type="button" className="font-bold text-primary hover:underline" onClick={() => navigate(`/admin/contracts/edit?contract=${p.contractNumber}`)}>#{p.contractNumber}</button>
                              <span className={cn('rounded-md px-1.5 py-0.5 text-[11px] font-semibold', STATUS[p.status].cls)}>{STATUS[p.status].label}</span>
                            </div>
                            <div className="text-xs text-muted-foreground">{p.adType || '—'}</div>
                          </td>
                          <td className="px-3 py-2.5 tabular-nums"><div>{p.startDate} ← {p.endDate}</div><div className="text-xs text-muted-foreground">{p.durationLabel}</div></td>
                          <td className="px-3 py-2.5 tabular-nums">{p.boards.length}{blocked > 0 && <span className="mr-1 text-xs text-amber-600" title="لوحات لا يمكن إيقافها">({blocked} مستثناة)</span>}</td>
                          <td className="px-3 py-2.5 text-left tabular-nums">{p.elapsedLabel}</td>
                          <td className="px-3 py-2.5 text-left tabular-nums">{p.remainingLabel}</td>
                          <td className="px-3 py-2.5 text-left tabular-nums">{fmt(p.total)}</td>
                          <td className="px-3 py-2.5 text-left font-semibold tabular-nums text-rose-600">{p.refundSum > 0 ? `− ${fmt(p.refundSum)}` : '0'}</td>
                          <td className="px-3 py-2.5 text-left font-bold tabular-nums">{fmt(p.newTotal)}</td>
                          <td className="px-3 py-2.5 text-left tabular-nums">{fmt(p.paid)}</td>
                          <td className="px-3 py-2.5 text-left tabular-nums">{p.credit > 0 ? <span className="font-semibold text-emerald-600">رصيد {fmt(p.credit)}</span> : fmt(p.newRemaining)}</td>
                          <td className="whitespace-nowrap px-2 text-center">
                            <Button variant="ghost" size="icon" className="h-8 w-8" title="طباعة العقد بقالبه كما سيكون بعد الإيقاف"
                              aria-label={`طباعة العقد ${p.contractNumber} موقوفاً`} disabled={!stoppableBoards(p).length || preparingDoc === p.contractNumber}
                              onClick={() => openStoppedContract(p)}>
                              {preparingDoc === p.contractNumber ? <Loader2 className="h-4 w-4 animate-spin" /> : <Printer className="h-4 w-4" />}
                            </Button>
                            <Button variant="ghost" size="icon" className="h-8 w-8" aria-label="تفاصيل اللوحات" aria-expanded={open}
                              onClick={() => setExpanded(s => toggle(s, p.contractNumber))}>
                              {open ? <ChevronDown className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
                            </Button>
                          </td>
                        </tr>,
                        open && (
                          <tr key={`${p.contractNumber}-d`} className="bg-muted/20">
                            <td />
                            <td colSpan={11} className="px-3 py-2">
                              <table className="w-full text-xs">
                                <thead className="text-muted-foreground"><tr>
                                  <th className="py-1 text-right font-medium">اللوحة</th><th className="py-1 text-right font-medium">الفترة</th>
                                  <th className="py-1 text-left font-medium">سعر اللوحة</th><th className="py-1 text-left font-medium">تركيب/طباعة (لا تُسترد)</th>
                                  <th className="py-1 text-right font-medium">المدة: مستهلك / متبقٍ</th>
                                  <th className="py-1 text-left font-medium">يُخصم</th><th className="py-1 text-left font-medium">يبقى</th>
                                </tr></thead>
                                <tbody className="divide-y divide-border/60">
                                  {p.boards.map(b => (
                                    <tr key={b.billboardId}>
                                      <td className="py-1.5">{b.name} <span className="text-muted-foreground">{b.size}</span></td>
                                      <td className="py-1.5 tabular-nums">{b.start} ← {b.end}</td>
                                      <td className="py-1.5 text-left tabular-nums">{fmt(b.fullPrice)}</td>
                                      <td className="py-1.5 text-left tabular-nums text-muted-foreground">{b.blocked || !b.servicesCost ? '—' : b.installed ? fmt(b.servicesCost) : <span className="text-sky-600">تُسترد (غير مركّبة)</span>}</td>
                                      <td className="py-1.5">{b.blocked ? <span className="flex items-center gap-1 text-amber-600"><AlertTriangle className="h-3.5 w-3.5" />{b.blocked}</span>
                                        : <span className="tabular-nums">{daysText(b)}</span>}</td>
                                      <td className="py-1.5 text-left tabular-nums text-rose-600">{b.blocked ? '—' : fmt(b.refund)}</td>
                                      <td className="py-1.5 text-left tabular-nums">{fmt(b.blocked ? b.fullPrice : b.consumed)}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </td>
                          </tr>
                        ),
                      ];
                    })}
                  </tbody>
                  {chosen.length > 0 && (
                    <tfoot className="border-t-2 border-border bg-primary/5 font-bold">
                      <tr>
                        <td />
                        <td className="px-3 py-3" colSpan={5}>إجمالي {chosen.length} عقد محدد ({symbol})</td>
                        <td className="px-3 py-3 text-left tabular-nums">{fmt(totals.total)}</td>
                        <td className="px-3 py-3 text-left tabular-nums text-rose-600">− {fmt(totals.refundSum)}</td>
                        <td className="px-3 py-3 text-left tabular-nums text-primary">{fmt(totals.newTotal)}</td>
                        <td className="px-3 py-3 text-left tabular-nums">{fmt(totals.paid)}</td>
                        <td className="px-3 py-3 text-left tabular-nums">{fmt(totals.newRemaining)}{totals.credit > 0 && <span className="block text-xs text-emerald-600">رصيد للزبون − {fmt(totals.credit)}</span>}</td>
                        <td />
                      </tr>
                      <tr className={net < 0 ? 'bg-emerald-500/10' : 'bg-amber-500/10'}>
                        <td />
                        <td className="px-3 py-3 text-base" colSpan={9}>{netLabel}</td>
                        <td className={`px-3 py-3 text-left text-base tabular-nums ${net < 0 ? 'text-emerald-600' : 'text-amber-600'}`}>{fmt(Math.abs(net))} {symbol}</td>
                        <td />
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            )}
            <p className="flex items-start gap-1.5 border-t border-border px-4 py-2.5 text-xs leading-5 text-muted-foreground">
              <FileText className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              نفس حساب إيقاف اللوحة: الإيجار × الأيام المتبقية ÷ أيام الفترة مقرّباً لأعلى 100. الطباعة والتركيب المنفذة تبقى على الزبون، وتُسترد كاملة للوحات غير المركّبة.
            </p>
          </section>
        )}
      </main>

      <Dialog open={confirmOpen} onOpenChange={v => { setConfirmOpen(v); if (!v) setConfirmChecked(false); }}>
        <DialogContent className="max-w-lg" dir="rtl">
          <DialogHeader className="text-right">
            <DialogTitle className="flex items-center gap-2 text-rose-600"><OctagonPause className="h-5 w-5" />تأكيد الإيقاف الكلي</DialogTitle>
            <DialogDescription>
              ستُوقف كل اللوحات النشطة في {executable.length} عقد بتاريخ {stopDate}، ويُخصم المتبقي من إجمالي كل عقد. كل لوحة تُسجَّل في سجل الإيقافات ويمكن استئنافها لاحقاً من صفحة العقد.
            </DialogDescription>
          </DialogHeader>
          <ul className="max-h-56 divide-y divide-border overflow-y-auto rounded-lg border border-border text-sm">
            {executable.map(p => (
              <li key={p.contractNumber} className="flex justify-between gap-3 px-3 py-2">
                <span>#{p.contractNumber} · {p.boards.filter(b => !b.blocked && b.remainingDays > 0).length} لوحة</span>
                <span className="tabular-nums">− {fmt(p.refundSum)} ← <b>{fmt(p.newTotal)}</b> {p.currencySymbol}</span>
              </li>
            ))}
          </ul>
          <Textarea value={notes} onChange={e => setNotes(e.target.value)} placeholder="سبب الإيقاف (اختياري، يُحفظ مع كل لوحة)" rows={2} className="resize-none" />
          <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-rose-500/30 bg-rose-500/5 p-3 text-sm">
            <Checkbox checked={confirmChecked} onCheckedChange={v => setConfirmChecked(!!v)} className="mt-0.5" />
            <span>أفهم أن الإيقاف يُنفَّذ فوراً على العقود ويعدّل إجمالياتها، ولا يُلغى إلا باستئناف اللوحات.</span>
          </label>
          <DialogFooter className="gap-2">
            <Button variant="ghost" onClick={() => setConfirmOpen(false)}>إلغاء</Button>
            <Button className="bg-rose-600 text-white hover:bg-rose-700" disabled={!confirmChecked} onClick={execute}>إيقاف {executable.length} عقد</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ContractPDFDialog open={!!stoppedDoc} onOpenChange={o => { if (!o) setStoppedDoc(null); }} contract={stoppedDoc} />

    </div>
  );
}
