import { useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Loader2,
  Printer,
  RotateCcw,
  Scale,
  ShoppingCart,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import {
  computeCustomerBarterReport,
  extractBarterAvailableYears,
  type CustomerBarterSources,
} from '@/lib/customerBarterSummary';
import { printCustomerBarterReport } from '@/lib/customerBarterReport';

export type BarterPeriodMode = 'all' | 'year' | 'custom';

interface CustomerBarterCardProps {
  sources: CustomerBarterSources;
  fmt: (n: number) => string;
  customerName?: string;
  customerCompany?: string | null;
  customerPhone?: string | null;
  friendCompanyName?: string | null;
  hasFriendCompany?: boolean;
  onNavigateTab?: (tab: 'payments' | 'invoices' | 'friend', invoiceSubTab?: 'purchase') => void;
}

const dmy = (v: string) => (v ? v.split('-').reverse().join('/') : '—');

export function CustomerBarterCard({
  sources: rawSources,
  fmt,
  customerName = 'العميل',
  customerCompany,
  customerPhone,
  friendCompanyName,
  hasFriendCompany = false,
  onNavigateTab,
}: CustomerBarterCardProps) {
  // تثبيت المصادر: الكائن يُنشأ من جديد في كل رسم للصفحة الأم، فنعتمد على المصفوفات نفسها
  const { payments, purchaseInvoices, friendRentals, contracts, extraContracts, linkedFriendCompanyName } = rawSources;
  const sources = useMemo<CustomerBarterSources>(
    () => ({ payments, purchaseInvoices, friendRentals, contracts, extraContracts, linkedFriendCompanyName }),
    [payments, purchaseInvoices, friendRentals, contracts, extraContracts, linkedFriendCompanyName]
  );
  const availableYears = useMemo(() => extractBarterAvailableYears(sources), [sources]);

  const [mode, setMode] = useState<BarterPeriodMode>('all');
  const [selectedYear, setSelectedYear] = useState<number>(() => availableYears[0] ?? new Date().getFullYear());
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [printing, setPrinting] = useState(false);
  const [showBreakdown, setShowBreakdown] = useState(false);

  const { startDate, endDate } = useMemo(() => {
    if (mode === 'year') {
      return { startDate: `${selectedYear}-01-01`, endDate: `${selectedYear}-12-31` };
    }
    if (mode === 'custom') {
      return { startDate: customFrom, endDate: customTo };
    }
    return { startDate: '', endDate: '' };
  }, [mode, selectedYear, customFrom, customTo]);

  const report = useMemo(
    () => computeCustomerBarterReport(sources, { startDate, endDate }),
    [sources, startDate, endDate]
  );
  const { summary } = report;

  const periodLabel = useMemo(() => {
    if (mode === 'year') return `سنة ${selectedYear}`;
    if (mode === 'custom') {
      if (customFrom && customTo) return `من ${dmy(customFrom)} إلى ${dmy(customTo)}`;
      if (customFrom) return `من ${dmy(customFrom)}`;
      if (customTo) return `حتى ${dmy(customTo)}`;
      return 'فترة مخصصة (كل الفترات)';
    }
    return 'كل الفترات';
  }, [mode, selectedYear, customFrom, customTo]);

  const invalidRange = mode === 'custom' && !!customFrom && !!customTo && customFrom > customTo;

  const handlePrint = async () => {
    if (printing) return;
    if (invalidRange) {
      toast.error('تاريخ البداية أحدث من تاريخ النهاية — يرجى تصحيح النطاق أولاً');
      return;
    }
    setPrinting(true);
    try {
      const freshReport = computeCustomerBarterReport(sources, { startDate, endDate });
      await printCustomerBarterReport({
        customerName,
        customerCompany,
        customerPhone,
        friendCompanyName,
        hasFriendCompany,
        periodLabel,
        report: freshReport,
      });
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : 'تعذرت طباعة تقرير المقايضات');
    } finally {
      setPrinting(false);
    }
  };

  const usedBreakdownParts = [
    summary.purchaseUsed > 0 ? `مشتريات ${fmt(summary.purchaseUsed)}` : '',
    summary.friendUsed > 0 ? `إيجار صديق ${fmt(summary.friendUsed)}` : '',
    summary.executedOther > 0 ? `مباشرة ${fmt(summary.executedOther)}` : '',
  ].filter(Boolean);

  return (
    <section
      aria-label="ملخص المقايضات"
      className="rounded-xl border border-border bg-card p-4 space-y-3"
    >
      {/* ── العنوان ومحدد الفترة وزر الطباعة ── */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-primary/25 bg-primary/10 text-primary">
            <ArrowRightLeft className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-bold text-foreground">إجمالي المقايضات</h2>
              <span className="rounded-md border border-primary/25 bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">
                {periodLabel}
              </span>
            </div>
            <p className="text-xs text-muted-foreground">
              فواتير المشتريات وإيجارات الشركة الصديقة والمقايضات المباشرة خلال الفترة المحددة (مستخدم + متاح)
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div
            role="radiogroup"
            aria-label="فترة احتساب المقايضات"
            className="flex flex-wrap items-center gap-1.5"
          >
            <button
              type="button"
              role="radio"
              aria-checked={mode === 'all'}
              onClick={() => setMode('all')}
              className={cn(
                'min-h-10 sm:min-h-0 sm:h-9 cursor-pointer rounded-lg border px-3 text-xs font-semibold transition-all duration-200 active:scale-95 motion-reduce:transform-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50',
                mode === 'all'
                  ? 'border-primary bg-primary text-primary-foreground shadow-sm'
                  : 'border-border bg-background text-muted-foreground hover:border-primary/40 hover:bg-muted/50 hover:text-foreground'
              )}
            >
              كل الفترات
            </button>

            {availableYears.map((y) => {
              const active = mode === 'year' && selectedYear === y;
              return (
                <button
                  key={y}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => {
                    setSelectedYear(y);
                    setMode('year');
                  }}
                  className={cn(
                    'min-h-10 sm:min-h-0 sm:h-9 cursor-pointer rounded-lg border px-3 font-manrope text-xs font-semibold tabular-nums transition-all duration-200 active:scale-95 motion-reduce:transform-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50',
                    active
                      ? 'border-primary bg-primary text-primary-foreground shadow-sm'
                      : 'border-border bg-background text-muted-foreground hover:border-primary/40 hover:bg-muted/50 hover:text-foreground'
                  )}
                >
                  سنة {y}
                </button>
              );
            })}

            <button
              type="button"
              role="radio"
              aria-checked={mode === 'custom'}
              onClick={() => setMode('custom')}
              className={cn(
                'inline-flex min-h-10 sm:min-h-0 sm:h-9 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-all duration-200 active:scale-95 motion-reduce:transform-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50',
                mode === 'custom'
                  ? 'border-primary bg-primary text-primary-foreground shadow-sm'
                  : 'border-border bg-background text-muted-foreground hover:border-primary/40 hover:bg-muted/50 hover:text-foreground'
              )}
            >
              <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
              فترة مخصصة
            </button>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={printing || invalidRange}
            onClick={handlePrint}
            className="min-h-10 sm:min-h-0 sm:h-9 cursor-pointer gap-1.5 text-xs font-semibold transition-all duration-200 hover:border-primary/40 hover:bg-primary/10 active:scale-95 motion-reduce:transform-none"
          >
            {printing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            طباعة تقرير
          </Button>
        </div>
      </div>

      {/* ── حقول الفترة المخصصة ── */}
      {mode === 'custom' && (
        <div className="flex flex-wrap items-end gap-3 rounded-lg border border-border/70 bg-muted/25 p-3">
          <div className="space-y-1">
            <Label htmlFor="barter-period-from" className="text-xs text-muted-foreground">
              من تاريخ
            </Label>
            <Input
              id="barter-period-from"
              type="date"
              value={customFrom}
              onChange={(e) => setCustomFrom(e.target.value)}
              className="h-10 sm:h-9 w-40 bg-background font-manrope text-xs tabular-nums"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="barter-period-to" className="text-xs text-muted-foreground">
              إلى تاريخ
            </Label>
            <Input
              id="barter-period-to"
              type="date"
              value={customTo}
              onChange={(e) => setCustomTo(e.target.value)}
              className="h-10 sm:h-9 w-40 bg-background font-manrope text-xs tabular-nums"
            />
          </div>
          {(customFrom || customTo) && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setCustomFrom('');
                setCustomTo('');
              }}
              className="h-10 sm:h-9 cursor-pointer gap-1.5 text-xs text-muted-foreground transition-all duration-200 hover:text-foreground"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              مسح التواريخ
            </Button>
          )}
          {invalidRange && (
            <p className="text-xs font-medium text-amber-600 dark:text-amber-400">
              تاريخ البداية أحدث من تاريخ النهاية — لن تظهر نتائج حتى تصحيح النطاق
            </p>
          )}
        </div>
      )}

      {/* ── بطاقات الإجمالي والتفصيل ── */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {/* 1. إجمالي المقايضات بدون تكرار */}
        <div className="min-w-0 rounded-xl border border-primary/30 bg-primary/5 p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-muted-foreground">إجمالي المقايضات</p>
            <div className="flex items-center gap-1.5">
              {summary.combinedTotal > 0 && (
                <button
                  type="button"
                  aria-expanded={showBreakdown}
                  onClick={() => setShowBreakdown((v) => !v)}
                  className="inline-flex cursor-pointer items-center gap-0.5 text-[11px] font-semibold text-primary transition-colors duration-200 hover:underline"
                >
                  <span>{showBreakdown ? 'إخفاء التفصيل' : 'من أين أتى؟'}</span>
                  {showBreakdown ? (
                    <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </button>
              )}
              <ArrowRightLeft className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
            </div>
          </div>
          <p className="mt-1 truncate font-manrope text-lg font-bold tabular-nums text-primary">
            {fmt(summary.combinedTotal)}{' '}
            <span className="font-tajawal text-xs font-normal text-muted-foreground">د.ل</span>
          </p>
          <div className="mt-1 space-y-0.5 text-xs text-muted-foreground">
            {summary.combinedTotal > 0 ? (
              <>
                <p className="flex flex-wrap gap-x-1.5 text-[11px]">
                  {[
                    summary.purchaseTotal > 0 ? `مشتريات ${fmt(summary.purchaseTotal)}` : '',
                    summary.friendTotal > 0 ? `صديقة ${fmt(summary.friendTotal)}` : '',
                    summary.executedOther > 0 ? `مباشرة ${fmt(summary.executedOther)}` : '',
                  ]
                    .filter(Boolean)
                    .join(' + ')}
                </p>
                <p className="flex flex-wrap items-center gap-x-2">
                  <span>مستخدم {fmt(summary.totalUsed)}</span>
                  <span>·</span>
                  {summary.totalAvailable > 0.01 ? (
                    <button
                      type="button"
                      onClick={() => {
                        setShowBreakdown(true);
                        requestAnimationFrame(() => {
                          document.getElementById('barter-available-box')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                        });
                      }}
                      className="cursor-pointer font-semibold text-amber-600 underline decoration-amber-500/50 underline-offset-2 transition-colors duration-200 hover:text-amber-500 dark:text-amber-400"
                    >
                      متاح {fmt(summary.totalAvailable)}
                    </button>
                  ) : (
                    <span>متاح {fmt(summary.totalAvailable)}</span>
                  )}
                </p>
              </>
            ) : (
              <p>لا توجد مقايضات في هذه الفترة</p>
            )}
          </div>
        </div>

        {/* 2. المستخدم في التسويات */}
        <div className="min-w-0 rounded-xl border border-border bg-background/50 p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-muted-foreground">المستخدم في التسويات</p>
            <div className="flex items-center gap-1.5">
              {onNavigateTab && (summary.totalUsed > 0 || summary.executedPaymentsTotal > 0) && (
                <button
                  type="button"
                  onClick={() => onNavigateTab('payments')}
                  className="cursor-pointer text-[11px] font-semibold text-primary transition-colors duration-200 hover:underline"
                >
                  عرض
                </button>
              )}
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-500" aria-hidden="true" />
            </div>
          </div>
          <p className="mt-1 truncate font-manrope text-lg font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
            {fmt(summary.totalUsed)}{' '}
            <span className="font-tajawal text-xs font-normal text-muted-foreground">د.ل</span>
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {summary.totalUsed > 0 ? (
              <span className="flex flex-wrap gap-x-2">
                {usedBreakdownParts.length > 0 && <span>{usedBreakdownParts.join(' · ')}</span>}
                {summary.executedOperationsCount > 0 &&
                  Math.abs(summary.executedPaymentsTotal - summary.totalUsed) > 0.01 && (
                    <span>
                      · مسجل بالمقايضة {fmt(summary.executedPaymentsTotal)} ({summary.executedOperationsCount})
                    </span>
                  )}
              </span>
            ) : summary.executedOperationsCount > 0 ? (
              <span>
                دفعات مسجلة بالفترة {fmt(summary.executedPaymentsTotal)} ({summary.executedOperationsCount} عملية)
              </span>
            ) : (
              'لا توجد مقايضات مستخدمة'
            )}
          </p>
        </div>

        {/* 3. فواتير المشتريات */}
        <div className="min-w-0 rounded-xl border border-border bg-background/50 p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-muted-foreground">فواتير المشتريات</p>
            <div className="flex items-center gap-1.5">
              {onNavigateTab && summary.purchaseCount > 0 && (
                <button
                  type="button"
                  onClick={() => onNavigateTab('invoices', 'purchase')}
                  className="cursor-pointer text-[11px] font-semibold text-primary transition-colors duration-200 hover:underline"
                >
                  عرض
                </button>
              )}
              <ShoppingCart className="h-3.5 w-3.5 shrink-0 text-amber-500" aria-hidden="true" />
            </div>
          </div>
          <p className="mt-1 truncate font-manrope text-lg font-bold tabular-nums text-foreground">
            {fmt(summary.purchaseTotal)}{' '}
            <span className="font-tajawal text-xs font-normal text-muted-foreground">د.ل</span>
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {summary.purchaseCount > 0 ? (
              <span className="flex flex-wrap gap-x-2">
                <span>{summary.purchaseCount} فاتورة</span>
                <span>·</span>
                <span>مستخدم {fmt(summary.purchaseUsed)}</span>
                <span>·</span>
                <span className={cn(summary.purchaseAvailable > 0.01 && 'font-semibold text-amber-600 dark:text-amber-400')}>
                  متاح {fmt(summary.purchaseAvailable)}
                </span>
              </span>
            ) : (
              'لا توجد فواتير مشتريات'
            )}
          </p>
        </div>

        {/* 4. إيجارات الشركة الصديقة */}
        <div className="min-w-0 rounded-xl border border-border bg-background/50 p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-muted-foreground">إيجارات الشركة الصديقة</p>
            <div className="flex items-center gap-1.5">
              {onNavigateTab && hasFriendCompany && summary.friendCount > 0 && (
                <button
                  type="button"
                  onClick={() => onNavigateTab('friend')}
                  className="cursor-pointer text-[11px] font-semibold text-primary transition-colors duration-200 hover:underline"
                >
                  عرض
                </button>
              )}
              <Building2 className="h-3.5 w-3.5 shrink-0 text-sky-500" aria-hidden="true" />
            </div>
          </div>
          <p className="mt-1 truncate font-manrope text-lg font-bold tabular-nums text-foreground">
            {fmt(summary.friendTotal)}{' '}
            <span className="font-tajawal text-xs font-normal text-muted-foreground">د.ل</span>
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {summary.friendCount > 0 ? (
              <span className="flex flex-wrap gap-x-2">
                <span>
                  {summary.friendCount} عقد
                  {report.friendRows.length > summary.friendCount ? ` (${report.friendRows.length} لوحة)` : ''}
                </span>
                <span>·</span>
                <span>مستخدم {fmt(summary.friendUsed)}</span>
                <span>·</span>
                <span className={cn(summary.friendAvailable > 0.01 && 'font-semibold text-sky-600 dark:text-sky-400')}>
                  متاح {fmt(summary.friendAvailable)}
                </span>
              </span>
            ) : (
              hasFriendCompany ? 'لا توجد عقود في الفترة' : 'غير مرتبط بشركة صديقة'
            )}
          </p>
        </div>
      </div>

      {/* ── تفصيل مصدر إجمالي المقايضات (قابل للفتح والإغلاق) ── */}
      {showBreakdown && summary.combinedTotal > 0 && (() => {
        const directRows = report.executedRows.filter((r) => r.sourceKind === 'other');
        const availableFriendContracts = report.friendContracts.filter((c) => c.available > 0.01);
        const availablePurchases = report.purchaseRows.filter((p) => p.available > 0.01);
        const hasAvailableItems = availableFriendContracts.length > 0 || availablePurchases.length > 0;
        return (
          <div className="rounded-xl border border-primary/25 bg-background/80 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
              <div className="text-xs font-bold text-foreground">
                تفصيل مصدر إجمالي المقايضات ({periodLabel})
              </div>
              <div className="font-manrope text-xs font-semibold tabular-nums text-primary">
                {[
                  summary.purchaseTotal > 0 ? `مشتريات ${fmt(summary.purchaseTotal)}` : '',
                  summary.friendTotal > 0 ? `صديقة ${fmt(summary.friendTotal)}` : '',
                  summary.executedOther > 0 ? `مباشرة ${fmt(summary.executedOther)}` : '',
                ]
                  .filter(Boolean)
                  .join(' + ')}{' '}
                = {fmt(summary.combinedTotal)} د.ل
              </div>
            </div>

            {hasAvailableItems && (
              <div id="barter-available-box" className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-2.5 space-y-1.5 scroll-mt-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-amber-700 dark:text-amber-300">
                  <span>الأرصدة المتاحة للمقاصة حالياً</span>
                  <span className="font-manrope tabular-nums">{fmt(summary.totalAvailable)} د.ل</span>
                </div>
                <div className="divide-y divide-amber-500/20 rounded-md border border-amber-500/20 bg-background/70 text-xs">
                  {availableFriendContracts.map((c) => (
                    <div key={`avail-f-${c.id}`} className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5">
                      <div className="min-w-0 flex-1">
                        <span className="rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-sky-700 dark:text-sky-300">
                          إيجار صديق
                        </span>{' '}
                        <span className="font-manrope font-bold text-foreground">
                          {c.contractNumber ? `#${c.contractNumber}` : '—'}
                        </span>
                        {c.adType && <span className="text-foreground"> — {c.adType}</span>}
                        <span className="ms-1.5 font-manrope text-[11px] text-muted-foreground">({dmy(c.date)})</span>
                      </div>
                      <div className="flex items-center gap-2 font-manrope tabular-nums">
                        <span className="font-bold text-amber-700 dark:text-amber-300">
                          متاح {fmt(c.available)} د.ل
                        </span>
                        <span className="text-[11px] text-muted-foreground">من {fmt(c.cost)}</span>
                        {onNavigateTab && (
                          <button
                            type="button"
                            onClick={() => onNavigateTab('friend')}
                            className="cursor-pointer rounded border border-primary/40 bg-primary/10 px-2 py-0.5 font-tajawal text-[11px] font-semibold text-primary transition-colors duration-200 hover:bg-primary/20"
                          >
                            استخدام
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                  {availablePurchases.map((p) => (
                    <div key={`avail-p-${p.id}`} className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5">
                      <div className="min-w-0 flex-1">
                        <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                          فاتورة مشتريات
                        </span>{' '}
                        <span className="font-semibold text-foreground">{p.title}</span>
                        {p.invoiceNumber !== '—' && (
                          <span className="ms-1 font-manrope text-[11px] text-muted-foreground">(#{p.invoiceNumber})</span>
                        )}
                        <span className="ms-1.5 font-manrope text-[11px] text-muted-foreground">({dmy(p.date)})</span>
                      </div>
                      <div className="flex items-center gap-2 font-manrope tabular-nums">
                        <span className="font-bold text-amber-700 dark:text-amber-300">
                          متاح {fmt(p.available)} د.ل
                        </span>
                        <span className="text-[11px] text-muted-foreground">من {fmt(p.total)}</span>
                        {onNavigateTab && (
                          <button
                            type="button"
                            onClick={() => onNavigateTab('invoices', 'purchase')}
                            className="cursor-pointer rounded border border-primary/40 bg-primary/10 px-2 py-0.5 font-tajawal text-[11px] font-semibold text-primary transition-colors duration-200 hover:bg-primary/20"
                          >
                            استخدام
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {report.friendContracts.length > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs font-semibold text-sky-600 dark:text-sky-400">
                  <span>عقود إيجار الشركة الصديقة ({report.friendContracts.length} عقد)</span>
                  <span className="font-manrope tabular-nums">{fmt(summary.friendTotal)} د.ل</span>
                </div>
                <div className="divide-y divide-border/60 rounded-lg border border-border/70 bg-muted/15 text-xs">
                  {report.friendContracts.map((c) => (
                    <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5">
                      <div className="min-w-0 flex-1">
                        <span className="font-manrope font-bold text-foreground">
                          {c.contractNumber ? `#${c.contractNumber}` : '—'}
                        </span>
                        {c.adType && <span className="text-foreground"> — {c.adType}</span>}
                        <span className="ms-2 text-[11px] text-muted-foreground">
                          ({dmy(c.date)} · {c.boardsCount === 1 ? 'لوحة' : `${c.boardsCount} لوحات`})
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-3 font-manrope tabular-nums">
                        <span className="font-bold text-foreground">{fmt(c.cost)} د.ل</span>
                        <span className="text-[11px] text-emerald-600 dark:text-emerald-400">
                          مستخدم {fmt(c.used)}
                        </span>
                        <span
                          className={cn(
                            'text-[11px]',
                            c.available > 0.01
                              ? 'font-semibold text-sky-600 dark:text-sky-400'
                              : 'text-muted-foreground'
                          )}
                        >
                          متاح {fmt(c.available)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {report.purchaseRows.length > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs font-semibold text-amber-600 dark:text-amber-400">
                  <span>فواتير المشتريات ({report.purchaseRows.length} فاتورة)</span>
                  <span className="font-manrope tabular-nums">{fmt(summary.purchaseTotal)} د.ل</span>
                </div>
                <div className="divide-y divide-border/60 rounded-lg border border-border/70 bg-muted/15 text-xs">
                  {report.purchaseRows.map((p) => (
                    <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5">
                      <div className="min-w-0 flex-1">
                        <span className="font-semibold text-foreground">{p.title}</span>
                        {p.invoiceNumber !== '—' && (
                          <span className="ms-1.5 font-manrope text-[11px] text-muted-foreground">
                            (#{p.invoiceNumber})
                          </span>
                        )}
                        <span className="ms-2 font-manrope text-[11px] text-muted-foreground">
                          ({dmy(p.date)})
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-3 font-manrope tabular-nums">
                        <span className="font-bold text-foreground">{fmt(p.total)} د.ل</span>
                        <span className="text-[11px] text-emerald-600 dark:text-emerald-400">
                          مستخدم {fmt(p.used)}
                        </span>
                        <span
                          className={cn(
                            'text-[11px]',
                            p.available > 0.01
                              ? 'font-semibold text-amber-600 dark:text-amber-400'
                              : 'text-muted-foreground'
                          )}
                        >
                          متاح {fmt(p.available)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {directRows.length > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                  <span>مقايضات مباشرة غير مرتبطة بمصدر ({directRows.length})</span>
                  <span className="font-manrope tabular-nums">{fmt(summary.executedOther)} د.ل</span>
                </div>
                <div className="divide-y divide-border/60 rounded-lg border border-border/70 bg-muted/15 text-xs">
                  {directRows.map((d) => (
                    <div key={d.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5">
                      <div className="min-w-0 flex-1">
                        <span className="font-semibold text-foreground">{d.targetLabel}</span>
                        {d.notes !== '—' && <span className="ms-1.5 text-muted-foreground">— {d.notes}</span>}
                        <span className="ms-2 font-manrope text-[11px] text-muted-foreground">
                          ({dmy(d.date)})
                        </span>
                      </div>
                      <span className="font-manrope font-bold tabular-nums text-foreground">
                        {fmt(d.amount)} د.ل
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {/* ── مقارنة التوازن: ما أخذه منا مقابل ما أخذناه منه ── */}
      {(summary.customerContractsCount > 0 || summary.combinedTotal > 0) && (() => {
        const totalVolume = summary.customerContractsTotal + summary.combinedTotal;
        const theirSharePct = totalVolume > 0 ? Math.round((summary.customerContractsTotal / totalVolume) * 100) : 50;
        const ourSharePct = 100 - theirSharePct;
        const statusBadgeClass =
          summary.balanceStatus === 'balanced'
            ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
            : summary.balanceStatus === 'for_us'
              ? 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400'
              : 'border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-400';
        const statusHeading =
          summary.balanceStatus === 'balanced'
            ? 'متعادل تماماً'
            : summary.balanceStatus === 'for_us'
              ? `أخذ منا أكثر بـ ${fmt(summary.balanceDiff)} د.ل`
              : `أخذنا منه أكثر بـ ${fmt(Math.abs(summary.balanceDiff))} د.ل`;
        const statusDesc =
          summary.balanceStatus === 'balanced'
            ? 'قيمة عقوده لدينا تساوي ما أخذناه منه'
            : summary.balanceStatus === 'for_us'
              ? 'الفرق لصالحنا (عقوده لدينا أكبر من مقايضاته)'
              : 'الفرق لصالحه (إيجاراتنا ومشترياتنا منه أكبر من عقوده)';

        return (
          <div className="rounded-xl border border-border/80 bg-muted/20 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Scale className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />
                <h3 className="text-xs font-bold text-foreground">
                  مقارنة التوازن (ما أخذه منا مقابل ما أخذناه منه)
                </h3>
              </div>
              <span className={cn('rounded-full border px-2.5 py-0.5 text-[11px] font-semibold', statusBadgeClass)}>
                {statusHeading}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <div className="rounded-lg border border-border/60 bg-background/70 px-3 py-2">
                <p className="text-[11px] text-muted-foreground">ما أخذه منا (عقوده لدينا)</p>
                <p className="mt-0.5 font-manrope text-sm font-bold tabular-nums text-foreground">
                  {fmt(summary.customerContractsTotal)}{' '}
                  <span className="font-tajawal text-[11px] font-normal text-muted-foreground">د.ل</span>
                </p>
                <p className="text-[11px] text-muted-foreground">{summary.customerContractsCount} عقد</p>
              </div>

              <div className="rounded-lg border border-border/60 bg-background/70 px-3 py-2">
                <p className="text-[11px] text-muted-foreground">ما أخذناه منه (صديقة + مشتريات)</p>
                <p className="mt-0.5 font-manrope text-sm font-bold tabular-nums text-primary">
                  {fmt(summary.combinedTotal)}{' '}
                  <span className="font-tajawal text-[11px] font-normal text-muted-foreground">د.ل</span>
                </p>
                <p className="text-[11px] text-muted-foreground">
                  صديقة {fmt(summary.friendTotal)} · مشتريات {fmt(summary.purchaseTotal)}
                </p>
              </div>

              <div className="rounded-lg border border-border/60 bg-background/70 px-3 py-2">
                <p className="text-[11px] text-muted-foreground">صافي الفرق</p>
                <p className="mt-0.5 font-manrope text-sm font-bold tabular-nums text-foreground">
                  {fmt(Math.abs(summary.balanceDiff))}{' '}
                  <span className="font-tajawal text-[11px] font-normal text-muted-foreground">د.ل</span>
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {statusDesc}
                  {summary.barterCoveragePct != null ? ` · تغطية ${summary.barterCoveragePct}%` : ''}
                </p>
              </div>
            </div>

            {totalVolume > 0 && (
              <div className="space-y-1">
                <div className="flex h-2 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full bg-amber-500/80 transition-all duration-300"
                    style={{ width: `${theirSharePct}%` }}
                    title={`ما أخذه منا: ${theirSharePct}%`}
                  />
                  <div
                    className="h-full bg-primary transition-all duration-300"
                    style={{ width: `${ourSharePct}%` }}
                    title={`ما أخذناه منه: ${ourSharePct}%`}
                  />
                </div>
                <div className="flex items-center justify-between text-[10px] text-muted-foreground font-manrope tabular-nums">
                  <span>ما أخذه منا {theirSharePct}%</span>
                  <span>ما أخذناه منه {ourSharePct}%</span>
                </div>
              </div>
            )}
          </div>
        );
      })()}
    </section>
  );
}
