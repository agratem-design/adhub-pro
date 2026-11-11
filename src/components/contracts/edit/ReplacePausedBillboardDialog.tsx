// @ts-nocheck
import React, { useEffect, useState } from 'react';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Check, X, Repeat2, Calendar, ShieldCheck, Loader2 } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { createReplacement } from '@/services/pausedBillboardReplacementService';
import { formatAmount } from '@/lib/formatUtils';
import { toast } from 'sonner';
import { BillboardImage } from '@/components/BillboardImage';
import { ReplacementBillboardCatalogSelector } from './ReplacementBillboardCatalogSelector';

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  pausedBillboardId: string;
  contractNumber: number;
  contractEndDate: string;
  pauseDate: string;
  pausedBillboardName: string;
  remainingAmount: number;
  pausedBillboard?: any;
  existingReplacement?: any;
  customerName?: string | null;
  adType?: string | null;
  onSaved?: () => void;
}

export function ReplacePausedBillboardDialog({
  open,
  onOpenChange,
  pausedBillboardId,
  contractNumber,
  contractEndDate,
  pauseDate,
  pausedBillboardName,
  remainingAmount,
  pausedBillboard,
  existingReplacement,
  customerName,
  adType,
  onSaved,
}: Props) {
  const [all, setAll] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [picked, setPicked] = useState<any>(null);
  const [startDate, setStartDate] = useState<string>(pauseDate || '');
  const [endDate, setEndDate] = useState<string>(contractEndDate || '');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const preservedAllocation =
    Number(existingReplacement?.allocated_amount) > 0
      ? Number(existingReplacement.allocated_amount)
      : Number(remainingAmount) || 0;

  useEffect(() => {
    if (!open) return;
    setPicked(null);
    setStartDate(existingReplacement?.start_date || pauseDate || '');
    setEndDate(existingReplacement?.end_date || contractEndDate || '');
    setNotes(existingReplacement?.notes || '');
    setLoading(true);
    (async () => {
      try {
        const { data } = await supabase
          .from('billboards')
          .select('*')
          .order('ID', { ascending: true });
        setAll(data || []);
      } finally {
        setLoading(false);
      }
    })();
  }, [open, remainingAmount, pauseDate, contractEndDate, existingReplacement]);

  const handleSave = async () => {
    if (!picked) {
      toast.error('اختر اللوحة البديلة');
      return;
    }
    if (!startDate || !endDate) {
      toast.error('تاريخ البداية والنهاية مطلوبان');
      return;
    }
    try {
      setSaving(true);
      await createReplacement({
        paused_billboard_id: pausedBillboardId,
        contract_number: contractNumber,
        replacement_billboard_id: Number(picked.ID),
        replacement_billboard_name: picked.Billboard_Name || null,
        start_date: startDate,
        end_date: endDate,
        allocated_amount: preservedAllocation,
        notes: notes || null,
        customerName,
        adType,
      });
      toast.success('تم تسجيل اللوحة البديلة بنجاح بدون أي فرق مالي على العقد');
      onOpenChange(false);
      onSaved?.();
    } catch (e: any) {
      toast.error('فشل الحفظ: ' + (e?.message || ''));
    } finally {
      setSaving(false);
    }
  };

  const defaultSize = String(pausedBillboard?.Size || pausedBillboard?.size || '').trim();

  return (
    <Dialog open={open} onOpenChange={(v) => !saving && onOpenChange(v)}>
      <DialogContent
        dir="rtl"
        className="max-w-[98vw] w-[98vw] h-[95vh] overflow-y-auto bg-background border-border p-3 md:p-6 shadow-xl"
      >
        <DialogTitle className="sr-only">اختيار لوحة بديلة للوحة الموقوفة في العقد #{contractNumber}</DialogTitle>
        <DialogDescription className="sr-only">
          اختر اللوحة البديلة من القائمة أو الخريطة مع الحفاظ على قيمة العقد ثابتة دون أي فرق مالي للزبون
        </DialogDescription>

        <ReplacementBillboardCatalogSelector
          billboards={all}
          loading={loading}
          selectedBillboardId={picked ? String(picked.ID) : null}
          onSelectBillboard={(b) => setPicked(b)}
          originalBillboard={pausedBillboard}
          defaultSizeFilter={defaultSize || undefined}
          headerTitle={
            <span className="flex items-center gap-2">
              <Repeat2 className="h-5 w-5 text-primary" />
              <span>اختيار لوحة بديلة في العقد #{contractNumber}</span>
            </span>
          }
          headerActions={
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={saving}
                className="h-9 gap-1.5"
              >
                <X className="h-4 w-4" />
                إلغاء
              </Button>
              <Button
                type="button"
                onClick={handleSave}
                disabled={!picked || saving}
                className="h-9 gap-1.5 font-bold"
              >
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                {saving
                  ? 'جاري الحفظ...'
                  : picked
                    ? `تأكيد اللوحة البديلة (#${picked.ID})`
                    : 'اختر لوحة بديلة للتأكيد'}
              </Button>
            </div>
          }
          bannerContent={
            <div className="rounded-xl border border-border bg-card p-3 space-y-3 text-xs">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-center">
                <div className="lg:col-span-4 flex items-center gap-2.5">
                  {pausedBillboard && (
                    <div className="w-11 h-11 rounded-lg bg-muted overflow-hidden shrink-0 border border-border">
                      <BillboardImage billboard={pausedBillboard} className="w-full h-full object-cover" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="text-[11px] text-muted-foreground">اللوحة الموقوفة المستبدلة:</div>
                    <div className="font-bold text-foreground truncate">{pausedBillboardName}</div>
                    {defaultSize && (
                      <Badge variant="outline" className="mt-0.5 text-[10px] h-5">
                        المقاس: {defaultSize}
                      </Badge>
                    )}
                  </div>
                </div>

                <div className="lg:col-span-4 flex items-center gap-2.5">
                  {picked ? (
                    <>
                      <div className="w-11 h-11 rounded-lg bg-muted overflow-hidden shrink-0 border border-primary/40">
                        <BillboardImage billboard={picked} className="w-full h-full object-cover" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-[11px] text-primary font-semibold">اللوحة البديلة المختارة:</div>
                        <div className="font-bold text-foreground truncate">
                          {picked.Billboard_Name || `#${picked.ID}`} (#{picked.ID})
                        </div>
                        <div className="text-[11px] text-muted-foreground truncate">
                          {picked.Size} · {picked.City} {picked.Nearest_Landmark ? `· ${picked.Nearest_Landmark}` : ''}
                        </div>
                      </div>
                    </>
                  ) : (
                    <div className="text-muted-foreground text-xs">
                      لم يتم تحديد اللوحة البديلة بعد — اختر لوحة من القائمة أو الخريطة أدناه
                    </div>
                  )}
                </div>

                <div className="lg:col-span-4 flex items-center gap-2 rounded-lg bg-primary/10 border border-primary/25 p-2.5">
                  <ShieldCheck className="h-5 w-5 text-primary shrink-0" />
                  <div>
                    <div className="font-bold text-foreground">
                      فرق التبديل على الزبون: <span className="text-primary font-mono">0.00 د.ل</span>
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      المبلغ المحفوظ للموضع: {formatAmount(preservedAllocation)} د.ل (إجمالي العقد ثابت)
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-border/60">
                <div className="flex items-center gap-2">
                  <Label className="text-[11px] font-semibold shrink-0 flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5 text-primary" />
                    من تاريخ:
                  </Label>
                  <Input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="h-8 text-xs"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <Label className="text-[11px] font-semibold shrink-0 flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5 text-primary" />
                    إلى تاريخ:
                  </Label>
                  <Input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="h-8 text-xs"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <Label className="text-[11px] font-semibold shrink-0">ملاحظة:</Label>
                  <Input
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="سبب التبديل أو ملاحظة للتركيب (اختياري)..."
                    className="h-8 text-xs"
                  />
                </div>
              </div>
            </div>
          }
        />
      </DialogContent>
    </Dialog>
  );
}
