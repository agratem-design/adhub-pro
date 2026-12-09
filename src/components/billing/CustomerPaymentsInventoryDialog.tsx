import { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Calendar,
  FileText,
  Layers,
  List,
  Loader2,
  Printer,
  RotateCcw,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import {
  computePaymentsInventory,
  extractPaymentsAvailableYears,
  printCustomerPaymentsInventoryReport,
  resolveInventoryPeriodRange,
  type InventoryContractRef,
  type InventoryFriendRentalRef,
  type InventoryMethodFilter,
  type InventoryPaymentInput,
  type InventoryPeriodPreset,
  type InventoryViewMode,
} from '@/lib/customerPaymentsInventoryReport';

interface CustomerPaymentsInventoryDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  payments: InventoryPaymentInput[];
  contracts?: InventoryContractRef[];
  friendRentals?: InventoryFriendRentalRef[];
  customerName: string;
  customerPhone?: string | null;
}

const fmtMoney = (n: number) =>
  `${(Math.round((Number(n) || 0) * 100) / 100).toLocaleString('en-US', {
    maximumFractionDigits: 2,
  })} د.ل`;

const METHOD_FILTER_LABELS: Record<InventoryMethodFilter, string> = {
  all: 'جميع طرق الدفع',
  non_barter: 'نقدي وتحويلات وبنك فقط',
  barter: 'المقايضة فقط',
};

export function CustomerPaymentsInventoryDialog({
  open,
  onOpenChange,
  payments,
  contracts = [],
  friendRentals = [],
  customerName,
  customerPhone,
}: CustomerPaymentsInventoryDialogProps) {
  const availableYears = useMemo(() => extractPaymentsAvailableYears(payments), [payments]);
  const currentYear = new Date().getFullYear();

  const [preset, setPreset] = useState<InventoryPeriodPreset>('all');
  const [selectedYear, setSelectedYear] = useState<number>(() => availableYears[0] ?? currentYear);
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [methodFilter, setMethodFilter] = useState<InventoryMethodFilter>('all');
  const [viewMode, setViewMode] = useState<InventoryViewMode>('grouped');
  const [sortAscending, setSortAscending] = useState(true);
  const [printing, setPrinting] = useState(false);

  const range = useMemo(
    () =>
      resolveInventoryPeriodRange(preset, {
        selectedYear,
        customFrom,
        customTo,
      }),
    [preset, selectedYear, customFrom, customTo]
  );

  const invalidRange = preset === 'custom' && !!customFrom && !!customTo && customFrom > customTo;

  const inventory = useMemo(
    () =>
      computePaymentsInventory(payments, {
        startDate: range.startDate,
        endDate: range.endDate,
        methodFilter,
        viewMode,
        sortAscending,
        contracts,
        friendRentals,
      }),
    [payments, range.startDate, range.endDate, methodFilter, viewMode, sortAscending, contracts, friendRentals]
  );

  const handlePrint = async () => {
    if (printing || invalidRange) return;
    setPrinting(true);
    try {
      await printCustomerPaymentsInventoryReport({
        customerName,
        customerPhone,
        periodLabel: range.label,
        methodFilterLabel: METHOD_FILTER_LABELS[methodFilter],
        viewMode,
        inventory,
      });
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : 'تعذرت طباعة كشف الدفعات');
    } finally {
      setPrinting(false);
    }
  };

  const chipCls = (active: boolean) =>
    cn(
      'min-h-9 cursor-pointer rounded-lg border px-3 text-xs font-semibold transition-all duration-200 active:scale-95 motion-reduce:transform-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50',
      active
        ? 'border-primary bg-primary text-primary-foreground shadow-sm'
        : 'border-border bg-background text-muted-foreground hover:border-primary/40 hover:bg-muted/50 hover:text-foreground'
    );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto" dir="rtl">
        <DialogHeader className="border-b border-border pb-3">
          <DialogTitle className="flex items-center gap-2 text-base font-bold">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-primary/25 bg-primary/10 text-primary">
              <FileText className="h-4 w-4" aria-hidden="true" />
            </span>
            <span>طباعة كشف وجرد الدفعات والإيصالات</span>
          </DialogTitle>
          <p className="text-xs text-muted-foreground">
            {customerName} — {range.label}
          </p>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {/* ── 1. اختيار فترة الجرد ── */}
          <div className="space-y-2">
            <Label className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <Calendar className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              فترة الجرد
            </Label>
            <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="فترة الجرد">
              <button
                type="button"
                role="radio"
                aria-checked={preset === 'all'}
                onClick={() => setPreset('all')}
                className={chipCls(preset === 'all')}
              >
                كل الفترات
              </button>

              {availableYears.map((y) => {
                const active = preset === 'year' && selectedYear === y;
                return (
                  <button
                    key={y}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => {
                      setSelectedYear(y);
                      setPreset('year');
                    }}
                    className={cn(chipCls(active), 'font-manrope tabular-nums')}
                  >
                    سنة {y}
                  </button>
                );
              })}

              <button
                type="button"
                role="radio"
                aria-checked={preset === 'last_2_years'}
                onClick={() => setPreset('last_2_years')}
                className={cn(chipCls(preset === 'last_2_years'), 'font-manrope tabular-nums')}
              >
                سنتان ({currentYear - 1}–{currentYear})
              </button>

              <button
                type="button"
                role="radio"
                aria-checked={preset === 'last_6_months'}
                onClick={() => setPreset('last_6_months')}
                className={chipCls(preset === 'last_6_months')}
              >
                آخر 6 أشهر
              </button>

              <button
                type="button"
                role="radio"
                aria-checked={preset === 'last_3_months'}
                onClick={() => setPreset('last_3_months')}
                className={chipCls(preset === 'last_3_months')}
              >
                آخر 3 أشهر
              </button>

              <button
                type="button"
                role="radio"
                aria-checked={preset === 'this_month'}
                onClick={() => setPreset('this_month')}
                className={chipCls(preset === 'this_month')}
              >
                الشهر الحالي
              </button>

              <button
                type="button"
                role="radio"
                aria-checked={preset === 'custom'}
                onClick={() => setPreset('custom')}
                className={chipCls(preset === 'custom')}
              >
                فترة مخصصة
              </button>
            </div>

            {preset === 'custom' && (
              <div className="flex flex-wrap items-end gap-3 rounded-lg border border-border/70 bg-muted/25 p-3">
                <div className="space-y-1">
                  <Label htmlFor="inv-from" className="text-xs text-muted-foreground">
                    من تاريخ
                  </Label>
                  <Input
                    id="inv-from"
                    type="date"
                    value={customFrom}
                    onChange={(e) => setCustomFrom(e.target.value)}
                    className="h-9 w-40 bg-background font-manrope text-xs tabular-nums"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="inv-to" className="text-xs text-muted-foreground">
                    إلى تاريخ
                  </Label>
                  <Input
                    id="inv-to"
                    type="date"
                    value={customTo}
                    onChange={(e) => setCustomTo(e.target.value)}
                    className="h-9 w-40 bg-background font-manrope text-xs tabular-nums"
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
                    className="h-9 cursor-pointer gap-1.5 text-xs text-muted-foreground"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    مسح
                  </Button>
                )}
                {invalidRange && (
                  <p className="text-xs font-medium text-amber-600 dark:text-amber-400">
                    تاريخ البداية أحدث من تاريخ النهاية
                  </p>
                )}
              </div>
            )}
          </div>

          {/* ── 2. خيارات التصفية والعرض ── */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-muted-foreground">تصفية حسب الطريقة</Label>
              <div className="flex flex-wrap gap-1.5">
                {(['all', 'non_barter', 'barter'] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setMethodFilter(k)}
                    className={chipCls(methodFilter === k)}
                  >
                    {k === 'all' ? 'الكل' : k === 'non_barter' ? 'نقدي وبنكي' : 'مقايضة فقط'}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-muted-foreground">عرض الجدول والترتيب</Label>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setViewMode('grouped')}
                  className={cn(chipCls(viewMode === 'grouped'), 'inline-flex items-center gap-1')}
                >
                  <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                  مجمّع بالدفعة
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('detailed')}
                  className={cn(chipCls(viewMode === 'detailed'), 'inline-flex items-center gap-1')}
                >
                  <List className="h-3.5 w-3.5" aria-hidden="true" />
                  تفصيلي بالبند
                </button>
                <button
                  type="button"
                  onClick={() => setSortAscending((v) => !v)}
                  className={cn(chipCls(false), 'inline-flex items-center gap-1')}
                  title="عكس ترتيب التواريخ"
                >
                  {sortAscending ? (
                    <>
                      <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                      الأقدم أولاً
                    </>
                  ) : (
                    <>
                      <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                      الأحدث أولاً
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>

          {/* ── 3. معاينة ملخص الجرد ── */}
          <div className="rounded-xl border border-border bg-muted/20 p-3.5 space-y-3">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <div className="rounded-lg border border-primary/30 bg-primary/5 px-3 py-2">
                <p className="text-[11px] text-muted-foreground">إجمالي المقبوضات</p>
                <p className="mt-0.5 font-manrope text-base font-bold tabular-nums text-primary">
                  {fmtMoney(inventory.totalReceipts)}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {inventory.operationsCount} عملية · {inventory.rawCount} بند
                </p>
              </div>
              <div className="rounded-lg border border-border/70 bg-background/70 px-3 py-2">
                <p className="text-[11px] text-muted-foreground">نقدي وتحويلات وبنك</p>
                <p className="mt-0.5 font-manrope text-base font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                  {fmtMoney(inventory.totalCashAndBankReceipts)}
                </p>
              </div>
              <div className="rounded-lg border border-border/70 bg-background/70 px-3 py-2">
                <p className="text-[11px] text-muted-foreground">دفعات المقايضة</p>
                <p className="mt-0.5 font-manrope text-base font-bold tabular-nums text-foreground">
                  {fmtMoney(inventory.totalBarterReceipts)}
                </p>
              </div>
            </div>

            {inventory.methodBreakdown.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="font-semibold text-muted-foreground">حسب الطريقة:</span>
                {inventory.methodBreakdown.map((m) => (
                  <span
                    key={m.method}
                    className="rounded-md border border-border bg-background px-2 py-0.5 font-manrope text-[11px] tabular-nums"
                  >
                    {m.method}: <strong className="text-foreground">{fmtMoney(m.total)}</strong> ({m.count})
                  </span>
                ))}
              </div>
            )}

            {inventory.yearlyBreakdown.length > 1 && (
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="font-semibold text-muted-foreground">حسب السنة:</span>
                {inventory.yearlyBreakdown.map((y) => (
                  <span
                    key={y.year}
                    className="rounded-md border border-primary/25 bg-primary/5 px-2 py-0.5 font-manrope text-[11px] tabular-nums"
                  >
                    {y.year}: <strong className="text-primary">{fmtMoney(y.total)}</strong> ({y.count} عملية)
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>

        <DialogFooter className="gap-2 border-t border-border pt-3 sm:justify-between">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            className="cursor-pointer"
          >
            إغلاق
          </Button>
          <Button
            type="button"
            disabled={printing || invalidRange || inventory.rows.length === 0}
            onClick={handlePrint}
            className="cursor-pointer gap-2 transition-all duration-200"
          >
            {printing ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Printer className="h-4 w-4" aria-hidden="true" />
            )}
            طباعة الكشف / تصدير PDF ({inventory.rows.length})
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
