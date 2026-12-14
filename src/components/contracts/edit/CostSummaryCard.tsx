import React, { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { Badge } from '@/components/ui/badge';
import { DollarSign, Wrench, Save, X, Calculator, Percent, Minus, TrendingDown, TrendingUp, Printer, Gift, Settings, Info, ChevronDown, ChevronUp, RefreshCw, AlertTriangle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';

export type DiscountBasis = 'rental' | 'install' | 'print' | 'all';
export const isDiscountBasis = (v: unknown): v is DiscountBasis => v === 'rental' || v === 'install' || v === 'print' || v === 'all';

interface CostSummaryCardProps {
  estimatedTotal: number;
  rentCost: number;
  setRentCost: (cost: number) => void;
  setUserEditedRentCost: (edited: boolean) => void;
  discountType: 'percent' | 'amount';
  setDiscountType: (type: 'percent' | 'amount') => void;
  discountValue: number;
  setDiscountValue: (value: number) => void;
  baseTotal: number;
  discountAmount: number;
  activeDiscountBase?: number;
  /** أساس نسبة الخصم المحفوظ مع العقد/العرض */
  discountBasis?: DiscountBasis;
  onDiscountBasisChange?: (basis: DiscountBasis) => void;
  discountDistributionPreserved?: boolean;
  onRedistributeDiscount?: () => void;
  finalTotal: number;
  installationCost: number;
  rentalCostOnly: number;
  operatingFee: number;
  operatingFeeRate?: number;
  currentContract: Record<string, unknown> | null;
  originalTotal: number;
  onSave: () => void;
  onCancel: () => void;
  saving: boolean;
  totalFriendCosts?: number;
  // ✅ NEW: Stale friend data warning
  validFriendCount?: number;
  storedFriendCount?: number;
  onCleanStaleFriendCosts?: () => void;
  // Print cost props
  printCost?: number;
  printCostEnabled?: boolean;
  // Installation enabled prop
  installationEnabled?: boolean;
  // Include in price toggles
  includeInstallationInPrice?: boolean;
  setIncludeInstallationInPrice?: (include: boolean) => void;
  includePrintInPrice?: boolean;
  setIncludePrintInPrice?: (include: boolean) => void;
  // NEW: Include operating fee in costs toggles
  includeOperatingInPrint?: boolean;
  setIncludeOperatingInPrint?: (include: boolean) => void;
  includeOperatingInInstallation?: boolean;
  setIncludeOperatingInInstallation?: (include: boolean) => void;
  // NEW: Separate operating fee rates for installation and print
  operatingFeeRateInstallation?: number;
  setOperatingFeeRateInstallation?: (rate: number) => void;
  operatingFeeRatePrint?: number;
  setOperatingFeeRatePrint?: (rate: number) => void;
  // Currency
  currencySymbol?: string;
  // NEW: Proportional distribution callback
  onProportionalDistribution?: (newTotal: number) => void;
  // ✅ NEW: Refresh prices from table
  savedBaseRent?: number | null;
  calculatedEstimatedTotal?: number;
  onRefreshPricesFromTable?: () => void;
  // ✅ NEW: Friend rental operating fee (companies)
  friendRentalOperatingFeeEnabled?: boolean;
  setFriendRentalOperatingFeeEnabled?: (enabled: boolean) => void;
  friendRentalOperatingFeeRate?: number;
  setFriendRentalOperatingFeeRate?: (rate: number) => void;
  friendOperatingFeeAmount?: number;
  // Paused billboards aggregate (full price + auto/manual refund => consumed added to contract)
  pausedTotals?: { count: number; fullSum: number; consumedSum: number; refundSum: number; effectiveRefundSum?: number; allocatedSum?: number; printSum?: number; installSum?: number; baseRentalSum?: number; discountSum?: number; includedPrintSum?: number; includedInstallSum?: number };
}

export function CostSummaryCard({
  estimatedTotal,
  rentCost,
  setRentCost,
  setUserEditedRentCost,
  discountType,
  setDiscountType,
  discountValue,
  setDiscountValue,
  baseTotal,
  discountAmount,
  activeDiscountBase,
  discountBasis: discountBasisProp,
  onDiscountBasisChange,
  discountDistributionPreserved = false,
  onRedistributeDiscount,
  finalTotal,
  installationCost,
  rentalCostOnly,
  operatingFee,
  operatingFeeRate = 3,
  currentContract,
  originalTotal,
  onSave,
  onCancel,
  saving,
  totalFriendCosts = 0,
  validFriendCount,
  storedFriendCount,
  onCleanStaleFriendCosts,
  printCost = 0,
  printCostEnabled = false,
  installationEnabled = true,
  includeInstallationInPrice = false,
  setIncludeInstallationInPrice,
  includePrintInPrice = false,
  setIncludePrintInPrice,
  includeOperatingInPrint = false,
  setIncludeOperatingInPrint,
  includeOperatingInInstallation = false,
  setIncludeOperatingInInstallation,
  operatingFeeRateInstallation = 3,
  setOperatingFeeRateInstallation,
  operatingFeeRatePrint = 3,
  setOperatingFeeRatePrint,
  currencySymbol = 'د.ل',
  onProportionalDistribution,
  savedBaseRent,
  calculatedEstimatedTotal,
  onRefreshPricesFromTable,
  friendRentalOperatingFeeEnabled = false,
  setFriendRentalOperatingFeeEnabled,
  friendRentalOperatingFeeRate = 3,
  setFriendRentalOperatingFeeRate,
  friendOperatingFeeAmount = 0,
  pausedTotals,
}: CostSummaryCardProps) {
  const [showDetails, setShowDetails] = React.useState(true);
  const [proportionalValue, setProportionalValue] = useState<number>(0);
  const [showConfirmDialog, setShowConfirmDialog] = useState(false);
  
  // إجمالي الإيجار شامل اللوحات الموقوفة (موحَّد على القيم قبل الخصم)
  const pausedFullSum = Number(pausedTotals?.fullSum || 0);
  // ✅ نستخدم refundSum (الخصم الخام) ليطابق الإجمالي المعروض الإجمالي الفعلي المحفوظ في DB.
  const pausedRefundSum = Number(pausedTotals?.refundSum || 0);
  const pausedAllocatedSum = Number(pausedTotals?.allocatedSum || 0);
  const pausedRawRefundSum = Number(pausedTotals?.refundSum || 0);
  const pausedBaseRentalSum = Number(pausedTotals?.baseRentalSum || 0);
  const pausedDiscountSum = Number(pausedTotals?.discountSum || 0);
  const pausedIncludedPrintSum = Number(pausedTotals?.includedPrintSum || 0);
  const pausedIncludedInstallSum = Number(pausedTotals?.includedInstallSum || 0);

  // ✅ الإجمالي قبل الخصم = (المختارة قبل الخصم) + (الموقوفة قبل الخصم) — متجانس
  const eligibleDiscountBase = activeDiscountBase ?? baseTotal;
  const combinedBaseTotal = eligibleDiscountBase + pausedDiscountSum;

  // ✅ مجموع الخصم العام = القيمة الكلية التي أدخلها المستخدم (موزَّعة فعلياً على المختارة + الموقوفة)
  // pausedDiscountSum أصبح جزءاً من discountAmount (وليس إضافة عليه) بعد توحيد القاعدة في ContractEdit
  const combinedDiscountAmount = React.useMemo(() => {
    return discountAmount || 0;
  }, [discountAmount]);

  // ✅ أساس نسبة الخصم: الإيجار فقط أو شاملاً التركيب و/أو الطباعة (للعرض وللإدخال بالنسبة)
  const [discountBasisLocal, setDiscountBasisLocal] = useState<DiscountBasis>('rental');
  const discountBasis = discountBasisProp ?? discountBasisLocal;
  const setDiscountBasis = (b: DiscountBasis) => { setDiscountBasisLocal(b); onDiscountBasisChange?.(b); };
  const [percentDraft, setPercentDraft] = useState<string | null>(null);
  const basisInstall = installationEnabled ? Math.max(0, Number(installationCost) || 0) : 0;
  const basisPrint = printCostEnabled ? Math.max(0, Number(printCost) || 0) : 0;
  const basisOptions = [
    { key: 'rental' as const, label: 'الإيجار فقط', base: eligibleDiscountBase, show: true },
    { key: 'install' as const, label: 'مع التركيب', base: eligibleDiscountBase + basisInstall, show: basisInstall > 0 },
    { key: 'print' as const, label: 'مع الطباعة', base: eligibleDiscountBase + basisPrint, show: basisPrint > 0 },
    { key: 'all' as const, label: 'مع التركيب والطباعة', base: eligibleDiscountBase + basisInstall + basisPrint, show: basisInstall > 0 && basisPrint > 0 },
  ].filter(o => o.show);
  const activeBasis = basisOptions.find(o => o.key === discountBasis) ?? basisOptions[0];
  // الخصم العام على اللوحات المختارة (بدون الخصم التاريخي للموقوفة)
  const generalDiscountOnSelected = Math.max(0, (discountAmount || 0) - pausedDiscountSum);
  const percentOf = (base: number) => (base > 0 ? (generalDiscountOnSelected / base) * 100 : 0);
  const percentInputValue = percentDraft ?? (
    discountType === 'percent' && activeBasis.key === 'rental'
      ? discountValue
      : Math.round(percentOf(activeBasis.base) * 100) / 100
  );

  // الإيجار بعد الخصم العام وبعد خصم الإيقاف (للعرض وللإجمالي النهائي للعميل)
  // = (الإجمالي قبل الخصم) − (خصم الإيقاف الديناميكي) − (الخصم العام)
  const rentalAfterDiscount = finalTotal - (includePrintInPrice ? 0 : printCost) - (includeInstallationInPrice ? 0 : installationCost);
  const netRental = rentalCostOnly - totalFriendCosts;
  const calculatedOperatingFee = operatingFee;

  // حساب الإجمالي النهائي للعميل — يستخدم نفس القيمة التي ستُحفظ في قاعدة البيانات
  // لضمان تطابق ما يراه المستخدم مع ما يُخزَّن فعلاً
  const adjustedFinalTotal = React.useMemo(() => {
    return Math.max(0, Number(finalTotal) || 0);
  }, [finalTotal]);
  
  const totalPaid = Number(currentContract?.['Total Paid'] || 0);
  const remaining = adjustedFinalTotal - totalPaid;
  const priceDifference = adjustedFinalTotal - originalTotal;
  
  return (
    <Card className="border-border shadow-sm overflow-hidden [contain:layout_style] min-h-[640px]">
      {/* Header with gradient */}
      <CardHeader className="py-4 px-5 bg-muted/30 border-b border-border">
        <CardTitle className="flex items-center justify-between">
          <div className="flex items-center gap-3 text-base">
            <div className="p-2 rounded-xl bg-primary text-primary-foreground hover:bg-primary/90 shadow-lg shadow-green-500/25">
              <Calculator className="h-5 w-5 text-white" />
            </div>
            ملخص التكاليف
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setShowDetails(!showDetails)}
            aria-label={showDetails ? "إخفاء تفاصيل التكاليف" : "إظهار تفاصيل التكاليف"}
            aria-expanded={showDetails}
            className="text-muted-foreground"
          >
            {showDetails ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </Button>
        </CardTitle>
      </CardHeader>
      <CardContent className="p-5 space-y-5">
 {/* Estimated Total Badge with Refresh Button */}
        <div className="p-4 rounded-xl bg-muted/30 border border-border">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-sm text-muted-foreground font-medium">الإيجار الأساسي</span>
              {savedBaseRent !== null && savedBaseRent > 0 && (
                <Badge variant="secondary" className="text-[10px] bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400">
                  محفوظ
                </Badge>
              )}
            </div>
            <span className="font-bold text-base text-primary font-manrope">{(estimatedTotal || 0).toLocaleString('ar-LY')} {currencySymbol}</span>
          </div>
          
          {/* Show comparison with calculated value if different */}
          {savedBaseRent !== null && savedBaseRent > 0 && calculatedEstimatedTotal && calculatedEstimatedTotal !== savedBaseRent && (
            <div className="mt-2 pt-2 border-t border-border/50">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>السعر من الجدول الحالي:</span>
                <span className="font-medium">{calculatedEstimatedTotal.toLocaleString('ar-LY')} {currencySymbol}</span>
              </div>
            </div>
          )}
          
          {/* Refresh Prices Button */}
          {onRefreshPricesFromTable && savedBaseRent !== null && savedBaseRent > 0 && (
            <Button
              variant="outline"
              size="sm"
              onClick={onRefreshPricesFromTable}
              className="w-full mt-3 text-primary border-blue-200 hover:bg-blue-50 dark:border-blue-800 dark:hover:bg-blue-900/20"
            >
              <RefreshCw className="h-3.5 w-3.5 ml-2" />
              تحديث الأسعار من الجدول الحالي
            </Button>
          )}
        </div>

        {/* Manual Cost Override */}
        <div className="space-y-2">
          <label className="text-sm font-semibold text-foreground flex items-center gap-2">
            <DollarSign className="h-4 w-4 text-primary" />
            تعديل يدوي للتكلفة
          </label>
          <Input
            type="number"
            value={rentCost}
            onChange={(e) => {
              setRentCost(Number(e.target.value));
              setUserEditedRentCost(true);
            }}
            placeholder="التكلفة قبل الخصم"
            className="h-12 font-bold text-base bg-background border border-input focus:border-primary rounded-xl"
          />
        </div>

        {/* Proportional Distribution Section */}
        {onProportionalDistribution && estimatedTotal > 0 && (
          <div className="p-4 rounded-xl bg-violet-500/5 border border-violet-500/20 space-y-3">
            <label className="text-sm font-semibold text-primary flex items-center gap-2">
              <RefreshCw className="h-4 w-4" />
              توزيع نسبي على اللوحات
              <TooltipProvider>
                <Tooltip>
                  <TooltipTrigger>
                    <Info className="h-3.5 w-3.5 text-muted-foreground" />
                  </TooltipTrigger>
                  <TooltipContent side="top" className="max-w-xs">
                    <p>عند إدخال إجمالي جديد، يتم توزيعه على اللوحات بنفس نسبة أسعارها الحالية</p>
                    <p className="mt-1 text-xs text-muted-foreground">مثال: إذا زاد الإجمالي 20%، تزيد أسعار جميع اللوحات 20%</p>
                  </TooltipContent>
                </Tooltip>
              </TooltipProvider>
            </label>
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <DollarSign className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  type="number"
                  value={proportionalValue || ''}
                  onChange={(e) => setProportionalValue(Number(e.target.value) || 0)}
                  placeholder={`الإجمالي الحالي: ${estimatedTotal.toLocaleString('ar-LY')}`}
                  className="pr-9 h-11 bg-background"
                />
              </div>
              <Button
                variant="default"
                size="sm"
                onClick={() => {
                  if (proportionalValue > 0) {
                    onProportionalDistribution(proportionalValue);
                    setProportionalValue(0);
                  }
                }}
                disabled={!proportionalValue || proportionalValue <= 0}
                className="h-11 px-4 bg-violet-600 hover:bg-violet-700"
              >
                <Calculator className="h-4 w-4 ml-2" />
                توزيع
              </Button>
            </div>
            {proportionalValue > 0 && estimatedTotal > 0 && (
              <div className="flex items-center justify-between text-xs bg-violet-500/10 rounded-lg px-3 py-2">
                <span className="text-primary">
                  نسبة التغيير: {((proportionalValue / estimatedTotal - 1) * 100).toFixed(1)}%
                </span>
                <span className="font-medium text-primary">
                  {proportionalValue > estimatedTotal ? (
                    <span className="flex items-center gap-1">
                      <TrendingUp className="h-3 w-3" />
                      زيادة {(proportionalValue - estimatedTotal).toLocaleString('ar-LY')} {currencySymbol}
                    </span>
                  ) : proportionalValue < estimatedTotal ? (
                    <span className="flex items-center gap-1">
                      <TrendingDown className="h-3 w-3" />
                      نقص {(estimatedTotal - proportionalValue).toLocaleString('ar-LY')} {currencySymbol}
                    </span>
                  ) : (
                    'بدون تغيير'
                  )}
                </span>
              </div>
            )}
          </div>
        )}

        {/* Discount Section - القيمة والنسبة معاً */}
        <div className="p-4 rounded-xl bg-red-500/5 border border-red-500/20 space-y-3">
          <label className="text-sm font-semibold text-red-600 dark:text-red-400 flex items-center gap-2">
            <Percent className="h-4 w-4" />
            الخصم
          </label>
          {basisOptions.length > 1 && (
            <div className="space-y-1">
              <span id="discount-basis-label" className="text-xs text-muted-foreground">احسب النسبة على</span>
              <div role="radiogroup" aria-labelledby="discount-basis-label" className="flex flex-wrap gap-1.5">
                {basisOptions.map(o => (
                  <button
                    key={o.key}
                    type="button"
                    role="radio"
                    aria-checked={activeBasis.key === o.key}
                    onClick={() => { setDiscountBasis(o.key); setPercentDraft(null); }}
                    className={`min-h-9 rounded-lg border px-3 text-xs font-semibold transition-colors cursor-pointer ${
                      activeBasis.key === o.key
                        ? 'border-red-500/50 bg-red-500/15 text-red-600 dark:text-red-400'
                        : 'border-border bg-background text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs text-muted-foreground">القيمة ({currencySymbol})</label>
              <Input
                type="number"
                value={discountAmount}
                onChange={(e) => {
                  const val = Number(e.target.value) || 0;
                  setDiscountType('amount');
                  setDiscountValue(val);
                }}
                placeholder="0"
                className="h-11 bg-background"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs text-muted-foreground">النسبة (%) — {activeBasis.label}</label>
              <Input
                type="number"
                min="0"
                max="100"
                step="0.1"
                value={percentInputValue}
                onChange={(e) => {
                  setPercentDraft(e.target.value);
                  const val = Math.max(0, Math.min(100, Number(e.target.value) || 0));
                  if (activeBasis.key === 'rental') {
                    setDiscountType('percent');
                    setDiscountValue(val);
                  } else {
                    // النسبة من (الإيجار + الخدمات) تتحول إلى مبلغ يُخصم من الإيجار فقط
                    setDiscountType('amount');
                    setDiscountValue(Math.round((activeBasis.base * val / 100 + pausedDiscountSum) * 100) / 100);
                  }
                }}
                onBlur={() => setPercentDraft(null)}
                placeholder="0"
                className="h-11 bg-background"
              />
            </div>
          </div>
          <p className="text-xs text-muted-foreground leading-relaxed">
            يتوزع الخصم بنسبة صافي إيجار كل لوحة بعد خصمها الفردي، مع حماية تكاليف الطباعة والتركيب والأسعار الثابتة.
            تبقى الأسعار بعد الخصم قيماً مقفلة قدر الإمكان، ويُسوّى الفرق المتبقي على أقل عدد من اللوحات دون تغيير إجمالي الخصم.
          </p>
          <div className="flex flex-wrap justify-between gap-2 text-xs">
            <span>الإيجار القابل للخصم: {eligibleDiscountBase.toLocaleString('ar-LY')} {currencySymbol}</span>
            {pausedDiscountSum > 0 && <span>خصم تاريخي محفوظ ضمن المبلغ: {pausedDiscountSum.toLocaleString('ar-LY')} {currencySymbol}</span>}
          </div>
          {discountDistributionPreserved && combinedDiscountAmount > 0 && (
            <p className="rounded-lg border border-primary/20 bg-primary/10 px-3 py-2 text-xs text-primary">
              يجري الاحتفاظ بتوزيع الخصم المحفوظ على اللوحات ما دامت الأسعار والخدمات لم تتغير.
            </p>
          )}
          {onRedistributeDiscount && <Button type="button" variant="outline" size="sm" className="w-full min-h-10 cursor-pointer transition-all duration-200" onClick={onRedistributeDiscount} disabled={saving || eligibleDiscountBase <= 0}>
            <RefreshCw className="h-4 w-4 ml-2" /> توزيع ذكي بقيم مقفلة
          </Button>}
          {discountAmount > combinedBaseTotal && <p role="alert" className="text-xs text-destructive">الخصم أكبر من الإيجار المتاح. خفّضه قبل الحفظ.</p>}
          {generalDiscountOnSelected > 0 && (
            <div className="overflow-hidden rounded-lg border border-green-500/25 text-xs">
              <div className="flex items-center justify-between bg-green-500/10 px-3 py-1.5 font-semibold text-green-700 dark:text-green-400">
                <span>نسبة الخصم</span>
                <span className="tabular-nums">{generalDiscountOnSelected.toLocaleString('ar-LY')} {currencySymbol}</span>
              </div>
              {basisOptions.map(o => (
                <div key={o.key} className={`flex items-center justify-between border-t border-green-500/15 px-3 py-1.5 ${activeBasis.key === o.key ? 'font-bold text-foreground' : 'text-muted-foreground'}`}>
                  <span>{o.label} <span className="tabular-nums">({o.base.toLocaleString('ar-LY')})</span></span>
                  <span className="tabular-nums" dir="ltr">{percentOf(o.base).toFixed(2)}%</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <Collapsible open={showDetails} onOpenChange={setShowDetails}>
          <CollapsibleContent className="space-y-4">
            {/* Installation Inclusion Toggle */}
            {installationEnabled && installationCost > 0 && setIncludeInstallationInPrice && (
              <div className="p-4 rounded-xl bg-orange-500/5 border border-orange-500/20 space-y-3">
                <div className="flex items-center justify-between">
                  <Label htmlFor="include-install" className="text-sm font-semibold text-primary flex items-center gap-2 cursor-pointer">
                    <Wrench className="h-4 w-4" />
                    تضمين التركيب في السعر
                    <TooltipProvider>
                      <Tooltip>
                        <TooltipTrigger>
                          <Info className="h-3.5 w-3.5 text-muted-foreground" />
                        </TooltipTrigger>
                        <TooltipContent side="top" className="max-w-xs">
                          <p>عند التفعيل: التركيب مجاني للعميل ويخصم من صافي الإيجار</p>
                          <p>عند الإلغاء: التركيب يضاف للإجمالي ويدفعه العميل</p>
                        </TooltipContent>
                      </Tooltip>
                    </TooltipProvider>
                  </Label>
                  <Switch
                    id="include-install"
                    checked={includeInstallationInPrice}
                    onCheckedChange={setIncludeInstallationInPrice}
                  />
                </div>
                <div className="flex justify-between items-center text-sm">
                  <span className="text-muted-foreground">تكلفة التركيب:</span>
                  <span className="font-bold text-primary font-manrope">{installationCost.toLocaleString('ar-LY')} {currencySymbol}</span>
                </div>
                {includeInstallationInPrice ? (
                  <div className="flex items-center gap-2 p-2 bg-green-500/10 rounded-lg border border-green-500/20">
                    <Gift className="h-4 w-4 text-green-600" />
                    <span className="text-xs font-medium text-green-600">مجانية للعميل (مخصومة من صافي الإيجار)</span>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 p-2 bg-orange-500/10 rounded-lg border border-orange-500/20">
                    <DollarSign className="h-4 w-4 text-primary" />
                    <span className="text-xs font-medium text-primary">تضاف للإجمالي (يدفعها العميل)</span>
                  </div>
                )}
              </div>
            )}

            {/* Print Cost Inclusion Toggle */}
            {printCostEnabled && printCost > 0 && setIncludePrintInPrice && (
              <div className="p-4 rounded-xl bg-blue-500/5 border border-blue-500/20 space-y-3">
                <div className="flex items-center justify-between">
                  <Label htmlFor="include-print" className="text-sm font-semibold text-primary flex items-center gap-2 cursor-pointer">
                    <Printer className="h-4 w-4" />
                    تضمين الطباعة في السعر
                    <TooltipProvider>
                      <Tooltip>
                        <TooltipTrigger>
                          <Info className="h-3.5 w-3.5 text-muted-foreground" />
                        </TooltipTrigger>
                        <TooltipContent side="top" className="max-w-xs">
                          <p>عند التفعيل: الطباعة مجانية للعميل وتخصم من صافي الإيجار</p>
                          <p>عند الإلغاء: الطباعة تضاف للإجمالي ويدفعها العميل</p>
                        </TooltipContent>
                      </Tooltip>
                    </TooltipProvider>
                  </Label>
                  <Switch
                    id="include-print"
                    checked={includePrintInPrice}
                    onCheckedChange={setIncludePrintInPrice}
                  />
                </div>
                <div className="flex justify-between items-center text-sm">
                  <span className="text-muted-foreground">تكلفة الطباعة:</span>
                  <span className="font-bold text-primary font-manrope">{printCost.toLocaleString('ar-LY')} {currencySymbol}</span>
                </div>
                {includePrintInPrice ? (
                  <div className="flex items-center gap-2 p-2 bg-green-500/10 rounded-lg border border-green-500/20">
                    <Gift className="h-4 w-4 text-green-600" />
                    <span className="text-xs font-medium text-green-600">مجانية للعميل (مخصومة من صافي الإيجار)</span>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 p-2 bg-blue-500/10 rounded-lg border border-blue-500/20">
                    <DollarSign className="h-4 w-4 text-primary" />
                    <span className="text-xs font-medium text-primary">تضاف للإجمالي (يدفعها العميل)</span>
                  </div>
                )}
              </div>
            )}

            {/* NEW: Operating Fee Inclusion Toggles */}
            {operatingFeeRate > 0 && (
              <div className="p-4 rounded-xl bg-violet-500/5 border border-violet-500/20 space-y-3">
                <div className="flex items-center gap-2 mb-3">
                  <Percent className="h-4 w-4 text-primary" />
                  <span className="text-sm font-semibold text-primary">
                    تضمين نسبة التشغيل ({operatingFeeRate}%)
                  </span>
                </div>

                {/* Include in Print */}
                {printCostEnabled && printCost > 0 && setIncludeOperatingInPrint && (
                  <div className="space-y-2 bg-background/50 rounded-lg p-3">
                    <div className="flex items-center justify-between">
                      <Label htmlFor="include-operating-print" className="text-sm text-foreground flex items-center gap-2 cursor-pointer">
                        <Printer className="h-4 w-4 text-primary" />
                        تضمين في الطباعة
                      </Label>
                      <Switch
                        id="include-operating-print"
                        checked={includeOperatingInPrint}
                        onCheckedChange={setIncludeOperatingInPrint}
                      />
                    </div>
                    {includeOperatingInPrint && setOperatingFeeRatePrint && (
                      <div className="flex items-center gap-2 pt-1">
                        <Label className="text-xs text-muted-foreground whitespace-nowrap">نسبة الطباعة:</Label>
                        <Input
                          type="number"
                          min={0}
                          max={100}
                          step={0.5}
                          value={operatingFeeRatePrint}
                          onChange={e => setOperatingFeeRatePrint(Number(e.target.value) || 0)}
                          className="h-7 w-20 text-center text-sm font-manrope"
                        />
                        <span className="text-xs text-muted-foreground">%</span>
                        <span className="text-xs text-primary font-semibold mr-auto font-manrope">
                          = {Math.round(printCost * (operatingFeeRatePrint / 100)).toLocaleString('ar-LY')} {currencySymbol}
                        </span>
                      </div>
                    )}
                  </div>
                )}

                {/* Include in Installation */}
                {installationEnabled && installationCost > 0 && setIncludeOperatingInInstallation && (
                  <div className="space-y-2 bg-background/50 rounded-lg p-3">
                    <div className="flex items-center justify-between">
                      <Label htmlFor="include-operating-install" className="text-sm text-foreground flex items-center gap-2 cursor-pointer">
                        <Wrench className="h-4 w-4 text-primary" />
                        تضمين في التركيب
                      </Label>
                      <Switch
                        id="include-operating-install"
                        checked={includeOperatingInInstallation}
                        onCheckedChange={setIncludeOperatingInInstallation}
                      />
                    </div>
                    {includeOperatingInInstallation && setOperatingFeeRateInstallation && (
                      <div className="flex items-center gap-2 pt-1">
                        <Label className="text-xs text-muted-foreground whitespace-nowrap">نسبة التركيب:</Label>
                        <Input
                          type="number"
                          min={0}
                          max={100}
                          step={0.5}
                          value={operatingFeeRateInstallation}
                          onChange={e => setOperatingFeeRateInstallation(Number(e.target.value) || 0)}
                          className="h-7 w-20 text-center text-sm font-manrope"
                        />
                        <span className="text-xs text-muted-foreground">%</span>
                        <span className="text-xs text-primary font-semibold mr-auto font-manrope">
                          = {Math.round(installationCost * (operatingFeeRateInstallation / 100)).toLocaleString('ar-LY')} {currencySymbol}
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            <Separator />

            {/* Cost Breakdown - Enhanced */}
            <div className="space-y-0 rounded-xl border border-input overflow-hidden">
              <div className="p-3 bg-muted/30 border-b border-border">
                <h4 className="text-sm font-bold text-foreground flex items-center gap-2">
                  <Settings className="h-4 w-4" />
                  تفاصيل الحساب الكاملة
                </h4>
              </div>
              
              <div className="p-3 border-b border-border space-y-2">
                <div className="flex justify-between gap-3 text-sm">
                  <span>اللوحات المختارة بعد الخصومات والخدمات</span>
                  <strong>{(finalTotal - Number(pausedTotals?.consumedSum || 0)).toLocaleString('ar-LY')} {currencySymbol}</strong>
                </div>
                {pausedTotals && pausedTotals.count > 0 && <div className="flex justify-between gap-3 text-sm">
                  <span>المستحق المحفوظ عن فترات الإيقاف السابقة</span>
                  <strong>{pausedTotals.consumedSum.toLocaleString('ar-LY')} {currencySymbol}</strong>
                </div>}
                <p className="text-xs text-muted-foreground">الخدمات أدناه تفاصيل للمبالغ المحتسبة ضمن الإجمالي. يحتفظ سجل الإيقافات بأسعاره وخصوماته السابقة.</p>
              </div>

              {/* Step 3: Installation */}
              {installationEnabled && installationCost > 0 && (
                <div className={cn(
                  "p-3 border-b border-border",
                  includeInstallationInPrice ? "bg-green-500/5" : "bg-orange-500/5"
                )}>
                  <div className="flex items-center gap-2 text-xs mb-2">
                    <Badge variant="outline" className={cn(
                      "text-[10px] px-1.5 py-0",
                      includeInstallationInPrice ? "border-green-500/50 text-green-600" : "border-orange-500/50 text-primary"
                    )}>
                      {discountAmount > 0 ? '3' : '2'}
                    </Badge>
                    <span className={includeInstallationInPrice ? "text-green-600" : "text-primary"}>
                      تكلفة التركيب
                    </span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className={cn(
                      "text-sm flex items-center gap-1",
                      includeInstallationInPrice ? "text-green-600" : "text-primary"
                    )}>
                      <Wrench className="h-3 w-3" />
                      {includeInstallationInPrice ? 'مخصوم (مجاني للعميل)' : 'يضاف للعميل'}
                    </span>
                    <span className={cn(
                      "font-bold text-base font-manrope",
                      includeInstallationInPrice ? "text-green-600" : "text-primary"
                    )}>
                      {includeInstallationInPrice ? '-' : '+'}{installationCost.toLocaleString('ar-LY')} {currencySymbol}
                    </span>
                  </div>
                </div>
              )}

              {/* Step 4: Print */}
              {printCostEnabled && printCost > 0 && (
                <div className={cn(
                  "p-3 border-b border-border",
                  includePrintInPrice ? "bg-green-500/5" : "bg-blue-500/5"
                )}>
                  <div className="flex items-center gap-2 text-xs mb-2">
                    <Badge variant="outline" className={cn(
                      "text-[10px] px-1.5 py-0",
                      includePrintInPrice ? "border-green-500/50 text-green-600" : "border-blue-500/50 text-primary"
                    )}>
                      {(discountAmount > 0 ? 1 : 0) + (installationEnabled && installationCost > 0 ? 1 : 0) + 2}
                    </Badge>
                    <span className={includePrintInPrice ? "text-green-600" : "text-primary"}>
                      تكلفة الطباعة
                    </span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className={cn(
                      "text-sm flex items-center gap-1",
                      includePrintInPrice ? "text-green-600" : "text-primary"
                    )}>
                      <Printer className="h-3 w-3" />
                      {includePrintInPrice ? 'مخصومة (مجانية للعميل)' : 'تضاف للعميل'}
                    </span>
                    <span className={cn(
                      "font-bold text-base font-manrope",
                      includePrintInPrice ? "text-green-600" : "text-primary"
                    )}>
                      {includePrintInPrice ? '-' : '+'}{printCost.toLocaleString('ar-LY')} {currencySymbol}
                    </span>
                  </div>
                </div>
              )}

              {/* Step 5: Friend Costs */}
              {totalFriendCosts > 0 && (
                <div className="p-3 border-b border-border bg-amber-500/5">
                  <div className="flex items-center gap-2 text-xs text-amber-600 mb-2">
                    <Badge variant="outline" className="text-[10px] px-1.5 py-0 border-amber-500/50 text-amber-600">خصم</Badge>
                    تكاليف الشركات الصديقة
                    {typeof validFriendCount === 'number' && typeof storedFriendCount === 'number' && storedFriendCount > validFriendCount && (
                      <Badge variant="outline" className="text-[10px] px-1.5 py-0 border-red-500/50 text-red-600 bg-red-500/10 mr-auto">
                        <AlertTriangle className="h-3 w-3 ml-1" />
                        {validFriendCount} من أصل {storedFriendCount} صالحة
                      </Badge>
                    )}
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-sm text-amber-600 flex items-center gap-1">
                      <Minus className="h-3 w-3" />
                      مخصوم من صافي الإيجار
                    </span>
                    <span className="font-bold text-base text-amber-600 font-manrope">-{totalFriendCosts.toLocaleString('ar-LY')} {currencySymbol}</span>
                  </div>
                  {typeof validFriendCount === 'number' && typeof storedFriendCount === 'number' && storedFriendCount > validFriendCount && onCleanStaleFriendCosts && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={onCleanStaleFriendCosts}
                      className="mt-2 h-7 text-xs border-red-500/50 text-red-600 hover:bg-red-500/10"
                    >
                      <RefreshCw className="h-3 w-3 ml-1" />
                      تنظيف {storedFriendCount - validFriendCount} إدخالات قديمة
                    </Button>
                  )}

 {/* NEW: Friend Operating Fee Toggle */}
                  {setFriendRentalOperatingFeeEnabled && (
                    <div className="mt-3 pt-3 border-t border-amber-500/20 space-y-2">
                      <div className="flex items-center justify-between">
                        <Label htmlFor="friend-op-fee" className="text-xs font-semibold text-amber-700 dark:text-amber-400 flex items-center gap-2 cursor-pointer">
                          <Percent className="h-3.5 w-3.5" />
                          تفعيل رسوم تشغيل على الشركات الصديقة
                        </Label>
                        <Switch
                          id="friend-op-fee"
                          checked={friendRentalOperatingFeeEnabled}
                          onCheckedChange={setFriendRentalOperatingFeeEnabled}
                        />
                      </div>
                      {friendRentalOperatingFeeEnabled && (
                        <div className="flex items-center gap-2 bg-background/60 rounded-lg p-2">
                          <Label className="text-xs text-muted-foreground whitespace-nowrap">النسبة:</Label>
                          <Input
                            type="number"
                            min={0}
                            max={100}
                            step={0.5}
                            value={friendRentalOperatingFeeRate}
                            onChange={e => setFriendRentalOperatingFeeRate?.(Number(e.target.value) || 0)}
                            className="h-7 w-20 text-center text-sm font-manrope"
                          />
                          <span className="text-xs text-muted-foreground">%</span>
                          <span className="text-xs font-bold text-amber-700 dark:text-amber-400 mr-auto font-manrope">
                            = {friendOperatingFeeAmount.toLocaleString('ar-LY')} {currencySymbol}
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Summary Row */}
              <div className="p-3 bg-primary/10">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <span className="text-xs text-muted-foreground block mb-1">صافي الإيجار (للشركة)</span>
                    <span className="font-bold text-primary font-manrope">{netRental.toLocaleString('ar-LY')} {currencySymbol}</span>
                  </div>
                  <div className="text-left">
                    <span className="text-xs text-muted-foreground block mb-1">إجمالي رسوم التشغيل</span>
                    <span className="font-bold text-primary font-manrope">{(calculatedOperatingFee + friendOperatingFeeAmount).toLocaleString('ar-LY')} {currencySymbol}</span>
                    {friendOperatingFeeAmount > 0 && (
                      <span className="block text-[10px] text-amber-600 mt-1">
                        منها {friendOperatingFeeAmount.toLocaleString('ar-LY')} على الشركات الصديقة
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </CollapsibleContent>
        </Collapsible>

        <Separator />

        {/* Net Rental - الأهم */}
        <div className="p-4 rounded-xl bg-primary/10 border border-primary/30">
          <div className="flex justify-between items-center mb-2">
            <div className="flex items-center gap-2">
              <span className="font-bold text-primary">صافي الإيجار</span>
              <TooltipProvider>
                <Tooltip>
                  <TooltipTrigger>
                    <Info className="h-4 w-4 text-muted-foreground" />
                  </TooltipTrigger>
                  <TooltipContent side="top" className="max-w-xs text-right">
                    <p className="font-semibold mb-1">صافي الإيجار =</p>
                    <p>الإيجار بعد الخصم</p>
                    {includeInstallationInPrice && installationCost > 0 && <p>- التركيب (مضمن)</p>}
                    {includePrintInPrice && printCost > 0 && <p>- الطباعة (مضمنة)</p>}
                    {totalFriendCosts > 0 && <p>- تكاليف الشركات الصديقة</p>}
                  </TooltipContent>
                </Tooltip>
              </TooltipProvider>
            </div>
            <span className="text-base font-bold text-primary font-manrope">{netRental.toLocaleString('ar-LY')} {currencySymbol}</span>
          </div>
          
          {/* Operating Fee from Net Rental */}
          <div className="flex justify-between items-center text-sm pt-2 border-t border-primary/20 mt-2">
            <span className="text-muted-foreground flex items-center gap-1">
              <DollarSign className="h-3 w-3" />
              رسوم التشغيل ({operatingFeeRate}% من الصافي)
            </span>
            <span className="font-semibold text-primary font-manrope">{calculatedOperatingFee.toLocaleString('ar-LY')} {currencySymbol}</span>
          </div>

 {/* NEW: Friend Operating Fee Line */}
          {friendOperatingFeeAmount > 0 && (
            <div className="flex justify-between items-center text-sm pt-2 border-t border-amber-500/20 mt-2">
              <span className="text-muted-foreground flex items-center gap-1">
                <Percent className="h-3 w-3 text-primary" />
                رسوم تشغيل الشركات الصديقة ({friendRentalOperatingFeeRate}%)
              </span>
              <span className="font-semibold text-amber-600 font-manrope">{friendOperatingFeeAmount.toLocaleString('ar-LY')} {currencySymbol}</span>
            </div>
          )}

 {/* Combined total operating fee */}
          {friendOperatingFeeAmount > 0 && (
            <div className="flex justify-between items-center pt-2 border-t-2 border-purple-500/30 mt-2">
              <span className="font-bold text-sm text-primary">إجمالي رسوم التشغيل</span>
              <span className="font-bold text-base text-primary font-manrope">
                {(calculatedOperatingFee + friendOperatingFeeAmount).toLocaleString('ar-LY')} {currencySymbol}
              </span>
            </div>
          )}
        </div>

        {/* Paused billboards summary */}
        {pausedTotals && pausedTotals.count > 0 && (
          <div className="p-4 rounded-xl bg-amber-500/5 border border-amber-500/30 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-amber-700 dark:text-amber-400">اللوحات الموقوفة</span>
              <Badge className="bg-amber-500 text-white border-0 tabular-nums">{pausedTotals.count}</Badge>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg border border-border bg-background p-2">
                <div className="text-[10px] text-muted-foreground">الإجمالي قبل الإيقاف</div>
                <div className="text-sm font-bold tabular-nums" dir="ltr">{Number(pausedTotals.fullSum || 0).toLocaleString('ar-LY')}</div>
              </div>
              <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-2">
                <div className="text-[10px] text-amber-700 dark:text-amber-400">خصم الإيقاف</div>
                <div className="text-sm font-bold text-amber-600 tabular-nums" dir="ltr">− {Number(pausedTotals.refundSum || 0).toLocaleString('ar-LY')}</div>
              </div>
              <div className="rounded-lg border border-primary/40 bg-primary/10 p-2">
                <div className="text-[10px] text-primary">المضاف للعقد</div>
                <div className="text-sm font-bold text-primary tabular-nums" dir="ltr">+ {Number(pausedTotals.consumedSum || 0).toLocaleString('ar-LY')}</div>
              </div>
            </div>
          </div>
        )}

        {/* Final Total */}
        <div className="p-5 rounded-2xl bg-muted/30 border border-green-500/40 shadow-lg">
          <div className="flex justify-between items-center mb-1">
            <span className="font-bold text-base text-foreground">الإجمالي للعميل</span>
            <span className="text-base font-bold text-green-600 font-manrope">{adjustedFinalTotal.toLocaleString('ar-LY')} {currencySymbol}</span>
          </div>

          {(!includeInstallationInPrice && installationCost > 0) || (!includePrintInPrice && printCost > 0) ? (
            <p className="text-xs text-muted-foreground">
              {!includeInstallationInPrice && installationCost > 0 && `(شامل التركيب ${installationCost.toLocaleString('ar-LY')}) `}
              {!includePrintInPrice && printCost > 0 && `(شامل الطباعة ${printCost.toLocaleString('ar-LY')})`}
            </p>
          ) : null}

          {/* Previous Total - الإجمالي السابق - More Prominent */}
          {originalTotal > 0 && (
            <div className="mt-3 pt-3 border-t border-green-500/30">
              <div className="flex justify-between items-center p-2 rounded-lg bg-muted/50">
                <span className="text-sm font-medium text-foreground">الإجمالي السابق:</span>
                <span className="font-bold text-base text-foreground font-manrope">{originalTotal.toLocaleString('ar-LY')} {currencySymbol}</span>
              </div>
            </div>
          )}
        </div>

        {/* Price Difference Warning */}
        {originalTotal > 0 && priceDifference !== 0 && (
          <div className={cn(
            "p-4 rounded-xl border space-y-2",
            priceDifference > 0 
              ? "bg-amber-500/10 border-amber-500/40" 
              : "bg-red-500/10 border-red-500/40"
          )}>
            <div className="flex items-center gap-2">
              <div className={cn(
                "p-1.5 rounded-full",
                priceDifference > 0 ? "bg-amber-500/20" : "bg-red-500/20"
              )}>
                {priceDifference > 0 ? (
                  <TrendingUp className="h-4 w-4 text-primary" />
                ) : (
                  <TrendingDown className="h-4 w-4 text-red-600" />
                )}
              </div>
              <span className={cn(
                "font-semibold text-sm",
                priceDifference > 0 ? "text-amber-600 dark:text-amber-400" : "text-red-600 dark:text-red-400"
              )}>
                تنبيه: يوجد فرق عن الإجمالي السابق!
              </span>
            </div>
            <div className="flex justify-between items-center text-sm">
              <span className="text-muted-foreground">الفرق:</span>
              <span className={cn(
                "font-bold font-manrope",
                priceDifference > 0 ? "text-amber-600" : "text-red-600"
              )}>
                {priceDifference > 0 ? '+' : ''}{priceDifference.toLocaleString('ar-LY')} {currencySymbol}
              </span>
            </div>
            <p className="text-xs text-muted-foreground">
              {priceDifference > 0 
                ? 'الإجمالي الحالي أعلى من السابق. تأكد من أن هذا التغيير مطلوب.'
                : 'الإجمالي الحالي أقل من السابق. تأكد من أن هذا التغيير مطلوب.'}
            </p>
          </div>
        )}

        {/* Action Buttons */}
        <div className="grid grid-cols-2 gap-3 pt-2">
          <Button 
            variant="outline"
            onClick={onCancel}
            className="h-12 text-base"
          >
            <X className="h-4 w-4 mr-2" />
            إلغاء
          </Button>
          <Button 
            onClick={() => {
              // Show confirmation dialog if there's a price difference
              if (originalTotal > 0 && priceDifference !== 0) {
                setShowConfirmDialog(true);
              } else {
                onSave();
              }
            }} 
            disabled={saving}
            className="h-12 text-base bg-primary text-primary-foreground hover:bg-primary/90 shadow-lg shadow-primary/25"
          >
            {saving ? (
              <div className="flex items-center gap-2">
                <div className="h-5 w-5 animate-spin rounded-full border border-primary-foreground border-t-transparent"></div>
                جاري الحفظ...
              </div>
            ) : (
              <>
                <Save className="h-4 w-4 mr-2" />
                حفظ التعديلات
              </>
            )}
          </Button>
        </div>

        {/* Price Difference Confirmation Dialog */}
        <AlertDialog open={showConfirmDialog} onOpenChange={setShowConfirmDialog}>
          <AlertDialogContent className="max-w-md">
            <AlertDialogHeader>
              <AlertDialogTitle className="flex items-center gap-2 text-amber-600">
                <AlertTriangle className="h-5 w-5" />
                تأكيد تغيير الإجمالي
              </AlertDialogTitle>
              <AlertDialogDescription asChild>
              <div className="space-y-4 pt-2">
                <p className="text-foreground font-medium">
                  يوجد فرق في إجمالي العقد عن القيمة السابقة:
                </p>
                
                <div className="space-y-3 p-4 rounded-xl bg-muted/50 border border-border">
                  <div className="flex justify-between items-center">
                    <span className="text-muted-foreground">الإجمالي السابق:</span>
                    <span className="font-bold text-base font-manrope">{originalTotal.toLocaleString('ar-LY')} {currencySymbol}</span>
                  </div>
                  <Separator />
                  <div className="flex justify-between items-center">
                    <span className="text-muted-foreground">الإجمالي الجديد:</span>
                    <span className="font-bold text-base text-green-600 font-manrope">{adjustedFinalTotal.toLocaleString('ar-LY')} {currencySymbol}</span>
                  </div>
                  <Separator />
                  <div className="flex justify-between items-center">
                    <span className="text-muted-foreground">الفرق:</span>
                    <span className={cn(
                      "font-bold text-base font-manrope",
                      priceDifference > 0 ? "text-amber-600" : "text-red-600"
                    )}>
                      {priceDifference > 0 ? '+' : ''}{priceDifference.toLocaleString('ar-LY')} {currencySymbol}
                    </span>
                  </div>
                </div>
                
                <p className="text-sm text-muted-foreground">
                  هل أنت متأكد من حفظ هذه التعديلات؟
                </p>
              </div>
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter className="gap-2">
              <AlertDialogCancel>إلغاء</AlertDialogCancel>
              <AlertDialogAction 
                onClick={() => {
                  setShowConfirmDialog(false);
                  onSave();
                }}
                className="bg-primary hover:bg-primary/90"
              >
                <Save className="h-4 w-4 mr-2" />
                تأكيد الحفظ
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </CardContent>
    </Card>
  );
}
