// @ts-nocheck
import React, { useEffect, useMemo, useState, useDeferredValue, useRef } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  Search,
  Check,
  Repeat2,
  MapPin,
  Ruler,
  Sparkles,
  ChevronRight,
  ShieldCheck,
  AlertCircle,
  Loader2,
  Building2,
  Layers,
  Eye,
  X,
} from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { createRequestId } from '@/lib/requestId';
import {
  executeInstantBillboardSwap,
  InstantBillboardSwapResult,
} from '@/services/contractBillboardSwapService';
import { BillboardImage } from '@/components/BillboardImage';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import type { PendingBillboardSwap } from '@/lib/pendingBillboardSwaps';
import { ReplacementBillboardCatalogSelector } from './ReplacementBillboardCatalogSelector';

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  originalBillboard: any;
  contractNumber: number;
  contractStartDate?: string;
  contractEndDate?: string;
  customerName?: string | null;
  adType?: string | null;
  contractedPrice?: number;
  onSwapped?: (result: InstantBillboardSwapResult) => void;
  /** عند تمريره: لا يُنفَّذ التبديل فوراً، بل يُسجَّل معلّقاً ويُنفَّذ عند حفظ العقد */
  onQueue?: (swap: PendingBillboardSwap) => void;
  /** لوحات محجوزة كبدائل معلّقة لا تظهر كمرشحة */
  excludeBillboardIds?: string[];
}

export function isSameCanonicalSize(
  orig: { size_id?: number | string | null; Size_ID?: number | string | null; Size?: string | null; size?: string | null } | null | undefined,
  cand: { size_id?: number | string | null; Size_ID?: number | string | null; Size?: string | null; size?: string | null } | null | undefined
): boolean {
  if (!orig || !cand) return false;
  const origSizeId = orig.size_id ?? orig.Size_ID;
  const candSizeId = cand.size_id ?? cand.Size_ID;

  // Strict Canonical Rule: Must have valid matching size_id foreign keys to sizes table
  if (origSizeId != null && candSizeId != null && String(origSizeId).trim() !== '' && String(candSizeId).trim() !== '') {
    return String(origSizeId).trim() === String(candSizeId).trim();
  }

  // If size_id is missing on either side, it is NOT a verified canonical match
  return false;
}

/**
 * Informational text similarity helper for unverified suggestions only.
 * NEVER used for canonical same-size filtering.
 */
export function isDimensionTextSimilar(
  orig: { Size?: string | null; size?: string | null } | null | undefined,
  cand: { Size?: string | null; size?: string | null } | null | undefined
): boolean {
  if (!orig || !cand) return false;
  const normalize = (s: string | null | undefined) =>
    String(s || '')
      .replace(/×|\*|X|x/g, 'x')
      .replace(/\s+/g, '')
      .replace(/متر|m/g, '')
      .trim()
      .toLowerCase();

  const sOrig = normalize(orig.Size || orig.size);
  const sCand = normalize(cand.Size || cand.size);
  return !!sOrig && sOrig === sCand;
}

/** أسباب جاهزة للتبديل، و"other" يفتح حقلاً لكتابة سبب مخصص */
const SWAP_REASON_OPTIONS: { key: string; label: string }[] = [
  { key: 'installation_error', label: 'خطأ في التركيب' },
  { key: 'removed', label: 'تمت إزالة اللوحة' },
  { key: 'customer_request', label: 'بناءً على رغبة الزبون' },
  { key: 'damaged', label: 'لوحة متضررة / صيانة' },
  { key: 'better_location', label: 'موقع أفضل' },
  { key: 'other', label: 'سبب آخر' },
];

export function InstantBillboardSwapDialog({
  open,
  onOpenChange,
  originalBillboard,
  contractNumber,
  contractStartDate,
  contractEndDate,
  customerName,
  adType,
  contractedPrice,
  onSwapped,
  onQueue,
  excludeBillboardIds,
}: Props) {
  const deferred = typeof onQueue === 'function';
  const [allBillboards, setAllBillboards] = useState<any[]>([]);
  const [loadingBillboards, setLoadingBillboards] = useState(false);
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);

  // Filters — "نفس المقاس" is ON by default
  const [filterSameSizeOnly, setFilterSameSizeOnly] = useState(true);
  const [filterSameCityOnly, setFilterSameCityOnly] = useState(false);
  const [filterSameLevelOnly, setFilterSameLevelOnly] = useState(false);

  const [selectedCandidate, setSelectedCandidate] = useState<any | null>(null);
  const [isConfirmStep, setIsConfirmStep] = useState(false);
  const [isExecuting, setIsExecuting] = useState(false);
  const [swapReasonKey, setSwapReasonKey] = useState('');
  const [customSwapReason, setCustomSwapReason] = useState('');
  const swapReason = swapReasonKey === 'other'
    ? customSwapReason.trim()
    : SWAP_REASON_OPTIONS.find((o) => o.key === swapReasonKey)?.label ?? '';
  const isInstallationError = swapReasonKey === 'installation_error';
  const swapMode = isInstallationError ? 'installation_error' : 'standard';
  const swapRequestIdRef = useRef<string | null>(null);

  // Image Preview Modal State
  const [previewImageBillboard, setPreviewImageBillboard] = useState<any | null>(null);

  const effectiveContractedPrice = Number(
    contractedPrice || originalBillboard?.Price || originalBillboard?.price || 0
  );

  // جلب اللوحات المتاحة عند فتح النافذة
  useEffect(() => {
    swapRequestIdRef.current = null;
    if (!open) {
      setSelectedCandidate(null);
      setIsConfirmStep(false);
      setSearch('');
      setPreviewImageBillboard(null);
      return;
    }

    setSelectedCandidate(null);
    setIsConfirmStep(false);
    setSwapReasonKey('');
    setCustomSwapReason('');
    setFilterSameSizeOnly(true);
    setFilterSameCityOnly(false);
    setFilterSameLevelOnly(false);

    const loadCandidates = async () => {
      setLoadingBillboards(true);
      try {
        const { data, error } = await supabase
          .from('billboards')
          .select(
            'ID, Billboard_Name, City, Municipality, District, Nearest_Landmark, Size, size_id, Price, Level, Image_URL, image_name, Status, Contract_Number, GPS_Coordinates, GPS_Link, Faces_Count, Category_Level'
          )
          .limit(3000);

        if (!error && data) {
          // استبعاد اللوحة الأصلية واستبعاد المحجوزة لعقود أخرى
          const availableOnly = data.filter((b) => {
            const isOrig = Number(b.ID) === Number(originalBillboard?.ID);
            if (isOrig) return false;
            // المتاحة فقط
            const isRentedToOther =
              b.Contract_Number && Number(b.Contract_Number) !== Number(contractNumber);
            if (isRentedToOther) return false;
            const status = String(b.Status || '').trim().toLowerCase();
            const isAvailable =
              status === 'متاح' ||
              status === 'available' ||
              (!b.Contract_Number && status !== 'صيانة' && status !== 'maintenance');
            return isAvailable;
          });

          setAllBillboards(availableOnly);
        }
      } catch (err) {
        console.error('Failed to load candidate billboards for instant swap:', err);
      } finally {
        setLoadingBillboards(false);
      }
    };

    loadCandidates();
  }, [open, originalBillboard?.ID, contractNumber]);

  // تصفية وترتيب اللوحات البديلة بذكاء (Smart Ranking)
  const rankedCandidates = useMemo(() => {
    if (!originalBillboard || allBillboards.length === 0) return [];

    let list = allBillboards;
    if (excludeBillboardIds?.length) {
      const excluded = new Set(excludeBillboardIds.map(String));
      list = list.filter((b) => !excluded.has(String(b.ID)));
    }

    // 1. فلتر نفس المقاس باستخدام المعرف الرسمي المعتمد (size_id)
    if (filterSameSizeOnly) {
      list = list.filter((b) => isSameCanonicalSize(originalBillboard, b));
    }

    // 2. فلتر نفس المدينة أو البلدية
    if (filterSameCityOnly && (originalBillboard.City || originalBillboard.Municipality)) {
      const origCity = String(originalBillboard.City || '').trim().toLowerCase();
      const origMun = String(originalBillboard.Municipality || '').trim().toLowerCase();
      list = list.filter((b) => {
        const cCity = String(b.City || '').trim().toLowerCase();
        const cMun = String(b.Municipality || '').trim().toLowerCase();
        return (origCity && cCity === origCity) || (origMun && cMun === origMun);
      });
    }

    // 3. فلتر نفس المستوى / الفئة
    if (filterSameLevelOnly && (originalBillboard.Level || originalBillboard.Category_Level)) {
      const origLevel = String(originalBillboard.Level || originalBillboard.Category_Level || '')
        .trim()
        .toLowerCase();
      list = list.filter((b) => {
        const cLevel = String(b.Level || b.Category_Level || '').trim().toLowerCase();
        return origLevel && cLevel === origLevel;
      });
    }

    // 4. بحث نصي ذكي
    const q = deferredSearch.trim().toLowerCase();
    if (q) {
      list = list.filter((b) =>
        [
          b.Billboard_Name,
          String(b.ID),
          b.City,
          b.Municipality,
          b.District,
          b.Nearest_Landmark,
          b.Size,
          b.Level,
        ]
          .map((v) => String(v || '').toLowerCase())
          .some((t) => t.includes(q))
      );
    }

    // 5. حساب درجات التطابق والترتيب الذكي (Smart Ranking)
    const origCity = String(originalBillboard.City || '').trim().toLowerCase();
    const origMun = String(originalBillboard.Municipality || '').trim().toLowerCase();
    const origLevel = String(originalBillboard.Level || originalBillboard.Category_Level || '')
      .trim()
      .toLowerCase();

    const scored = list.map((cand) => {
      let score = 0;
      const cCity = String(cand.City || '').trim().toLowerCase();
      const cMun = String(cand.Municipality || '').trim().toLowerCase();
      const cLevel = String(cand.Level || cand.Category_Level || '').trim().toLowerCase();

      const isSameSize = isSameCanonicalSize(originalBillboard, cand);
      const isSameMun = origMun && cMun === origMun;
      const isSameCity = origCity && cCity === origCity;
      const isSameLevel = origLevel && cLevel === origLevel;

      if (isSameSize) score += 50;
      if (isSameMun) score += 30;
      else if (isSameCity) score += 20;
      if (isSameLevel) score += 15;

      let matchLabel = 'بديل متاح';
      if (isSameSize && (isSameMun || isSameCity) && isSameLevel) {
        matchLabel = 'تطابق كامل (مقاس + موقع + فئة)';
      } else if (isSameSize && (isSameMun || isSameCity)) {
        matchLabel = 'تطابق (مقاس + موقع)';
      } else if (isSameSize) {
        matchLabel = 'نفس المقاس';
      }

      return {
        ...cand,
        matchScore: score,
        matchLabel,
        isSameSize,
      };
    });

    // ترتيب حسب الدرجة الأعلى
    return scored.sort((a, b) => b.matchScore - a.matchScore);
  }, [
    allBillboards,
    originalBillboard,
    filterSameSizeOnly,
    filterSameCityOnly,
    filterSameLevelOnly,
    deferredSearch,
    excludeBillboardIds,
  ]);

  // اللوحات المحجوزة كبدائل معلّقة + القائمة المتاحة الممررة لمحدد الكتالوج
  const excludedSet = useMemo(
    () => new Set((excludeBillboardIds || []).map(String)),
    [excludeBillboardIds],
  );
  const availableBillboards = allBillboards;

  // تنفيذ الاستبدال الفوري الذري
  const handleExecuteSwap = async () => {
    if (!selectedCandidate || !originalBillboard || isExecuting) return;

    if (!swapRequestIdRef.current) {
      swapRequestIdRef.current = createRequestId();
    }

    if (deferred) {
      onQueue!({
        originalBillboardId: String(originalBillboard.ID),
        originalBillboardName: originalBillboard.Billboard_Name || `#${originalBillboard.ID}`,
        replacementBillboardId: String(selectedCandidate.ID),
        replacementBillboardName: selectedCandidate.Billboard_Name || `#${selectedCandidate.ID}`,
        reason: swapReason,
        requestId: swapRequestIdRef.current!,
        mode: swapMode,
      });
      swapRequestIdRef.current = null;
      toast.info(
        isInstallationError
          ? 'تم تسجيل تصحيح خطأ التركيب؛ سيُعتمد عند الضغط على «حفظ العقد»'
          : 'تم تسجيل التبديل؛ سيُعتمد عند الضغط على «حفظ العقد»',
      );
      onOpenChange(false);
      return;
    }

    setIsExecuting(true);
    try {
      const result = await executeInstantBillboardSwap({
        contractNumber,
        originalBillboardId: Number(originalBillboard.ID),
        replacementBillboardId: Number(selectedCandidate.ID),
        swapRequestId: swapRequestIdRef.current || undefined,
        reason: swapReason,
        mode: swapMode,
      });

      if (result.success) {
        swapRequestIdRef.current = null;
        toast.success(
          isInstallationError
            ? `تم تصحيح خطأ التركيب: اللوحة #${selectedCandidate.ID} (${selectedCandidate.Billboard_Name || ''}) حلّت مكان اللوحة الخاطئة دون إيقاف أو ملحق، ومهمة تركيبها قيد الانتظار`
            : `تم استبدال اللوحة بنجاح باللوحة #${selectedCandidate.ID} (${selectedCandidate.Billboard_Name || ''}) دون أي تغيير في إجمالي العقد`
        );
        onOpenChange(false);
        if (onSwapped) {
          onSwapped(result);
        }
      } else {
        toast.error(result.error || 'تعذر إتمام عملية التبديل الفوري');
      }
    } catch (err: any) {
      toast.error(err.message || 'حدث خطأ غير متوقع أثناء الاستبدال');
    } finally {
      setIsExecuting(false);
    }
  };

  return (
    <>
      <Dialog open={open} onOpenChange={(v) => !isExecuting && onOpenChange(v)}>
        <DialogContent
          className={cn(
            'bg-background border-border shadow-md',
            !isConfirmStep
              ? 'max-w-[98vw] w-[98vw] h-[95vh] overflow-y-auto p-3 md:p-6'
              : 'max-w-4xl max-h-[92vh] flex flex-col p-0 overflow-hidden',
          )}
          dir="rtl"
          data-draft-operation={deferred ? '' : undefined}
        >
          {!isConfirmStep ? (
            <>
              <DialogTitle className="sr-only">تبديل اللوحة في العقد #{contractNumber}</DialogTitle>
              <DialogDescription className="sr-only">
                اختر اللوحة البديلة من القائمة أو الخريطة مع الحفاظ على إجمالي العقد ثابتاً دون أي فرق مالي للزبون
              </DialogDescription>
              <ReplacementBillboardCatalogSelector
                billboards={availableBillboards.filter(
                  (bb: any) =>
                    String(bb.ID) !== String(originalBillboard?.ID) && !excludedSet.has(String(bb.ID)),
                )}
                loading={loadingBillboards}
                selectedBillboardId={selectedCandidate ? String(selectedCandidate.ID) : null}
                onSelectBillboard={(bb) => setSelectedCandidate(bb)}
                originalBillboard={originalBillboard}
                defaultSizeFilter={originalBillboard?.Size || originalBillboard?.size || undefined}
                headerTitle={
                  <span className="flex items-center gap-2">
                    <Repeat2 className="w-5 h-5 text-primary" />
                    <span>تبديل اللوحة في العقد #{contractNumber}</span>
                    <Badge variant="outline" className="border-primary/40 text-primary bg-primary/5 text-xs">
                      1:1 مباشر (فرق 0.00 د.ل)
                    </Badge>
                  </span>
                }
                headerActions={
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => onOpenChange(false)}
                      disabled={isExecuting}
                      className="h-9"
                    >
                      إلغاء
                    </Button>
                    <Button
                      type="button"
                      disabled={!selectedCandidate || isExecuting}
                      onClick={() => setIsConfirmStep(true)}
                      className="h-9 gap-1.5 font-bold"
                    >
                      <span>
                        {selectedCandidate
                          ? `متابعة الاستبدال باللوحة #${selectedCandidate.ID}`
                          : 'اختر لوحة بديلة للمتابعة'}
                      </span>
                      <ChevronRight className="w-4 h-4" />
                    </Button>
                  </div>
                }
                bannerContent={
                  <div className="px-3 py-2.5 rounded-xl bg-card border border-border grid grid-cols-1 md:grid-cols-12 gap-3 text-xs items-center">
                    <div className="md:col-span-4 flex items-center gap-2.5">
                      <div
                        className="w-12 h-12 rounded-lg bg-muted overflow-hidden shrink-0 border border-border relative group cursor-pointer"
                        onClick={() => setPreviewImageBillboard(originalBillboard)}
                        title="تكبير الصورة"
                      >
                        <BillboardImage
                          billboard={originalBillboard}
                          className="w-full h-full object-cover transition-transform group-hover:scale-105"
                        />
                      </div>
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[11px] text-muted-foreground">اللوحة الحالية:</span>
                          <strong className="text-foreground text-xs truncate">
                            {originalBillboard?.Billboard_Name || `#${originalBillboard?.ID}`}
                          </strong>
                          <span className="text-[10px] text-muted-foreground font-mono">
                            #{originalBillboard?.ID}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                          <span className="flex items-center gap-1">
                            <Ruler className="w-3.5 h-3.5 text-primary" />
                            {originalBillboard?.Size || '—'}
                          </span>
                          <span>•</span>
                          <span className="flex items-center gap-1">
                            <MapPin className="w-3.5 h-3.5 text-primary" />
                            {originalBillboard?.City || '—'}
                            {originalBillboard?.Municipality ? ` (${originalBillboard.Municipality})` : ''}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="md:col-span-4 flex items-center gap-2.5">
                      {selectedCandidate ? (
                        <>
                          <div className="w-12 h-12 rounded-lg bg-muted overflow-hidden shrink-0 border border-primary/40">
                            <BillboardImage
                              billboard={selectedCandidate}
                              className="w-full h-full object-cover"
                            />
                          </div>
                          <div className="min-w-0">
                            <div className="text-[11px] text-primary font-semibold">اللوحة البديلة المختارة:</div>
                            <strong className="text-foreground text-xs truncate block">
                              {selectedCandidate.Billboard_Name || `#${selectedCandidate.ID}`} (#{selectedCandidate.ID})
                            </strong>
                            <div className="text-[11px] text-muted-foreground truncate">
                              {selectedCandidate.Size} • {selectedCandidate.City}
                            </div>
                          </div>
                        </>
                      ) : (
                        <div className="text-muted-foreground text-xs">
                          لم يتم تحديد اللوحة البديلة بعد — اختر لوحة من القائمة أو الخريطة أدناه
                        </div>
                      )}
                    </div>

                    <div className="md:col-span-4 p-2.5 rounded-xl bg-primary/10 border border-primary/25 flex items-center gap-2.5">
                      <ShieldCheck className="w-5 h-5 text-primary shrink-0" />
                      <div className="space-y-0.5">
                        <div className="font-bold text-foreground text-xs flex items-center gap-1">
                          <span>سعر الموضع التعاقدي:</span>
                          <span className="text-primary font-mono">
                            {effectiveContractedPrice.toLocaleString('ar-LY')} د.ل
                          </span>
                        </div>
                        <p className="text-[10px] text-muted-foreground leading-tight">
                          إجمالي العقد ثابت تماماً (فرق العقد للزبون: 0.00 د.ل)
                        </p>
                      </div>
                    </div>
                  </div>
                }
              />
            </>
          ) : (
            <>
              {/* Header */}
              <DialogHeader className="p-4 bg-muted/40 border-b border-border/80">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="p-2.5 rounded-xl bg-primary/10 text-primary border border-primary/20 shadow-sm">
                      <Repeat2 className="w-5 h-5" />
                    </div>
                    <div>
                      <DialogTitle className="text-base sm:text-lg font-bold text-foreground flex items-center gap-2">
                        <span>التبديل الفوري للوحة</span>
                        <Badge variant="outline" className="border-primary/40 text-primary bg-primary/5 text-xs">
                          1:1 مباشر
                        </Badge>
                      </DialogTitle>
                      <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                        {deferred
                          ? 'اختر البديلة؛ لا يتغير شيء حتى تضغط «حفظ العقد»'
                          : 'استبدال اللوحة الحالية بلوحة بديلة متاحة داخل نفس العقد مع الحفاظ التام على السعر'}
                      </DialogDescription>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className="border-border text-muted-foreground bg-background text-xs">
                      عقد #{contractNumber}
                    </Badge>
                  </div>
                </div>
              </DialogHeader>

              {/* Confirmation Step */}
              <div className="p-6 flex flex-col gap-4 overflow-y-auto">
              <div className="p-4 rounded-2xl bg-muted/30 border border-border space-y-4 shadow-sm">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-bold text-foreground flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-primary" />
                    مراجعة وتأكيد التبديل الفوري
                  </h4>
                  <Badge variant="outline" className="border-emerald-500/30 text-emerald-600 bg-emerald-500/5 text-xs">
                    استبدال متكافئ 1:1
                  </Badge>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Original Billboard */}
                  <div className="p-3.5 rounded-xl bg-card border border-destructive/30 space-y-2">
                    <span className="text-xs text-destructive font-semibold flex items-center gap-1.5">
                      <div className="w-2 h-2 rounded-full bg-destructive" />
                      {isInstallationError
                        ? 'اللوحة المركّبة بالخطأ (تُحذف من العقد وتعود متاحة):'
                        : 'اللوحة الحالية (ستتحرر وتصبح متاحة):'}
                    </span>
                    <div className="flex items-center gap-3">
                      <div className="w-12 h-12 rounded-lg bg-muted overflow-hidden shrink-0 border border-border">
                        <BillboardImage billboard={originalBillboard} className="w-full h-full object-cover" />
                      </div>
                      <div className="min-w-0">
                        <strong className="text-xs text-foreground block truncate">
                          {originalBillboard?.Billboard_Name || `#${originalBillboard?.ID}`}
                        </strong>
                        <p className="text-[11px] text-muted-foreground">
                          {originalBillboard?.Size} • {originalBillboard?.City}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Replacement Billboard */}
                  <div className="p-3.5 rounded-xl bg-card border border-emerald-500/40 space-y-2">
                    <span className="text-xs text-emerald-600 font-semibold flex items-center gap-1.5">
                      <div className="w-2 h-2 rounded-full bg-emerald-500" />
                      {isInstallationError
                        ? 'اللوحة الصحيحة (تأخذ مكانها بنفس السعر والتواريخ):'
                        : 'اللوحة البديلة (ستصبح مؤجرة داخل العقد):'}
                    </span>
                    <div className="flex items-center gap-3">
                      <div className="w-12 h-12 rounded-lg bg-muted overflow-hidden shrink-0 border border-emerald-500/30">
                        <BillboardImage billboard={selectedCandidate} className="w-full h-full object-cover" />
                      </div>
                      <div className="min-w-0">
                        <strong className="text-xs text-foreground block truncate">
                          {selectedCandidate?.Billboard_Name || `#${selectedCandidate?.ID}`}
                        </strong>
                        <p className="text-[11px] text-muted-foreground">
                          {selectedCandidate?.Size} • {selectedCandidate?.City}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Swap reason (required) */}
                <div className="p-3.5 rounded-xl bg-card border border-border space-y-2">
                  <Label className="text-xs font-semibold text-foreground">سبب التبديل <span className="text-destructive">*</span></Label>
                  <div className="flex flex-wrap gap-2">
                    {SWAP_REASON_OPTIONS.map((o) => (
                      <button
                        key={o.key}
                        type="button"
                        onClick={() => setSwapReasonKey(o.key)}
                        className={cn(
                          'px-3 py-1.5 rounded-lg border text-xs transition-colors cursor-pointer',
                          swapReasonKey === o.key
                            ? 'border-primary bg-primary/10 text-primary font-semibold'
                            : 'border-border text-muted-foreground hover:bg-muted/60'
                        )}
                      >
                        {o.label}
                      </button>
                    ))}
                  </div>
                  {swapReasonKey === 'other' && (
                    <Input
                      value={customSwapReason}
                      onChange={(e) => setCustomSwapReason(e.target.value)}
                      placeholder="اكتب السبب"
                      className="text-xs h-8"
                      maxLength={200}
                    />
                  )}
                </div>

                {/* Clear Financial Invariant Confirmation */}
                {isInstallationError ? (
                <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-2 text-xs" role="note">
                  <div className="font-bold text-amber-700 dark:text-amber-400 flex items-center gap-2">
                    <AlertCircle className="w-4 h-4" />
                    <span>تصحيح خطأ تركيب — بدون أي أثر في العقد</span>
                  </div>
                  <ul className="text-muted-foreground text-[11px] leading-relaxed list-disc pr-4 space-y-0.5">
                    <li>لا يُسجَّل إيقاف ولا يُنشأ ملحق، ويبقى سعر الموضع ({effectiveContractedPrice.toLocaleString('ar-LY')} د.ل) وتواريخه وإجمالي العقد كما هي.</li>
                    <li>تظهر اللوحة الصحيحة في العقد كأنها المختارة من البداية.</li>
                    <li>بند التركيب ينتقل إلى اللوحة الصحيحة ويعود «قيد الانتظار» لتركيبها، دون تكلفة إضافية على الزبون.</li>
                    <li>إزالة الإعلان من اللوحة الخاطئة تتم ميدانياً؛ لا تُنشأ لها مهمة تلقائياً.</li>
                  </ul>
                </div>
                ) : (
                <div className="p-3.5 rounded-xl bg-primary/10 border border-primary/25 space-y-1.5 text-xs">
                  <div className="font-bold text-primary flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4" />
                    <span>الضمان المالي لعملية التبديل الفوري:</span>
                  </div>
                  <p className="text-muted-foreground text-[11px] leading-relaxed">
                    عملية التبديل الفوري هي إحلال مباشر للوحة البديلة في موضع اللوحة الحالية. يستمر العقد بنفس
                    السعر المتفق عليه (<strong className="text-foreground">{effectiveContractedPrice.toLocaleString('ar-LY')} د.ل</strong>)
                    دون تغيير إجمالي العقد. إذا كانت اللوحة مركبة، تُسجّل كموقوفة وتبقى تكلفة تركيبها والطباعة المفعّلة على الزبون، ويُخصّص الإيجار المتبقي للبديلة من تاريخ الاستبدال. أما غير المركبة فتنتقل مهامها إلى البديلة. إن كانت اللوحة رُكّبت بالخطأ فاختر «خطأ في التركيب».
                  </p>
                </div>
                )}
              </div>
            </div>

              {/* Footer */}
              <DialogFooter className="p-3 bg-muted/20 border-t border-border flex items-center justify-between">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setIsConfirmStep(false)}
                  disabled={isExecuting}
                  className="cursor-pointer"
                >
                  رجوع لاختيار اللوحة
                </Button>
                <Button
                  size="sm"
                  disabled={isExecuting || !swapReason}
                  onClick={handleExecuteSwap}
                  className="gap-2 bg-primary hover:bg-primary/90 text-primary-foreground font-bold shadow-md cursor-pointer"
                >
                  {isExecuting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>جاري تنفيذ التبديل الذري...</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-4 h-4" />
                      <span>
                        {isInstallationError
                          ? deferred ? 'اعتماد التصحيح عند حفظ العقد' : 'تصحيح خطأ التركيب الآن'
                          : deferred ? 'اعتماد التبديل عند حفظ العقد' : 'تأكيد واستبدال الآن'}
                      </span>
                    </>
                  )}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Image Preview Sub-Dialog */}
      {previewImageBillboard && (
        <Dialog open={!!previewImageBillboard} onOpenChange={() => setPreviewImageBillboard(null)}>
          <DialogContent className="max-w-2xl p-0 overflow-hidden bg-black/95 border-border" dir="rtl">
            <DialogTitle className="sr-only">معاينة صورة اللوحة الإعلانية</DialogTitle>
            <DialogDescription className="sr-only">صورة مكبرة للوحة الإعلانية بدقة عالية</DialogDescription>
            <div className="relative">
              <div className="p-3 bg-black/60 text-white flex items-center justify-between border-b border-white/10">
                <div>
                  <strong className="text-sm block">
                    {previewImageBillboard?.Billboard_Name || `لوحة #${previewImageBillboard?.ID}`}
                  </strong>
                  <span className="text-xs text-white/70">
                    {previewImageBillboard?.Size} • {previewImageBillboard?.City}
                  </span>
                </div>
                <button
                  onClick={() => setPreviewImageBillboard(null)}
                  className="p-1 rounded-full text-white/80 hover:text-white hover:bg-white/10 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="max-h-[70vh] flex items-center justify-center p-4">
                <BillboardImage
                  billboard={previewImageBillboard}
                  className="max-h-[60vh] max-w-full object-contain rounded-lg shadow-lg"
                />
              </div>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
