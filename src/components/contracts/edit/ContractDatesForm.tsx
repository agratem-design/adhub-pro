import { useMemo } from 'react';
import { usePricingDurations } from '@/hooks/usePricingDurations';
import { contractDurationOptions, durationEnd, durationName } from '@/utils/pricingDuration';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Button } from '@/components/ui/button';
import { Calendar as CalendarIcon, CalendarDays, Clock, Flag } from 'lucide-react';
import { format } from 'date-fns';
import { ar } from 'date-fns/locale';
import { EditSection, Field, Segmented, ToggleRow } from './ui';

interface ContractDatesFormProps {
  startDate: string;
  setStartDate: (date: string) => void;
  endDate: string;
  pricingMode: 'months' | 'days';
  setPricingMode: (mode: 'months' | 'days') => void;
  durationMonths: number;
  setDurationMonths: (months: number) => void;
  durationDays: number;
  setDurationDays: (days: number) => void;
  use30DayMonth?: boolean;
  setUse30DayMonth?: (use: boolean) => void;
}

export function ContractDatesForm({
  startDate, setStartDate, pricingMode, setPricingMode, durationMonths, setDurationMonths,
  durationDays, setDurationDays, use30DayMonth = true, setUse30DayMonth,
}: ContractDatesFormProps) {
  const { data: durations } = usePricingDurations();
  const monthOptions = useMemo(() => contractDurationOptions(durations, durationMonths), [durations, durationMonths]);
  const selectedOption = monthOptions.find(o => Math.abs(o.months - Number(durationMonths)) < 0.001);

  const calculatedEndDate = useMemo(() => {
    if (!startDate) return null;
    const end = pricingMode === 'months' ? durationEnd(startDate, durationMonths, use30DayMonth, durations) : new Date(startDate);
    if (pricingMode === 'days') end.setDate(end.getDate() + durationDays);
    return isNaN(end.getTime()) ? null : end;
  }, [startDate, pricingMode, durationMonths, durationDays, use30DayMonth, durations]);
  const totalDays = calculatedEndDate ? Math.round((calculatedEndDate.getTime() - new Date(startDate).getTime()) / 86400000) : 0;

  return (
    <EditSection icon={CalendarIcon} title="الفترة" description="تاريخ البداية والمدة؛ تاريخ النهاية يُحسب تلقائياً">
      <Segmented
        value={pricingMode}
        onChange={setPricingMode}
        options={[
          { value: 'months', label: 'بالأشهر', icon: CalendarDays },
          { value: 'days', label: 'بالأيام', icon: Clock },
        ]}
      />

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="تاريخ البداية" icon={CalendarIcon}>
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" className="h-10 w-full justify-start gap-2 font-medium">
                <CalendarIcon className="h-4 w-4 text-primary" />
                {startDate ? format(new Date(startDate), 'dd MMMM yyyy', { locale: ar }) : <span className="text-muted-foreground">اختر التاريخ</span>}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="z-[10000] w-auto p-0" align="start">
              <Calendar
                mode="single"
                selected={startDate ? new Date(startDate) : undefined}
                onSelect={date => setStartDate(date ? format(date, 'yyyy-MM-dd') : '')}
                locale={ar}
                className="pointer-events-auto rounded-xl"
              />
            </PopoverContent>
          </Popover>
        </Field>

        {pricingMode === 'months' ? (
          <Field label="المدة" icon={CalendarDays} hint={`${monthOptions.length} مدة متاحة من جدول المدد`}>
            <Select value={selectedOption ? String(selectedOption.months) : String(durationMonths)} onValueChange={v => setDurationMonths(Number(v))}>
              <SelectTrigger className="h-10 font-medium">
                <SelectValue placeholder="اختر المدة">
                  <span className="flex items-center gap-2">
                    <span>{selectedOption?.name || durationName(durationMonths, durations)}</span>
                    {selectedOption && <span className="rounded bg-primary/10 px-1.5 text-xs font-semibold tabular-nums text-primary">{selectedOption.days} يوم</span>}
                  </span>
                </SelectValue>
              </SelectTrigger>
              <SelectContent className="z-[10000] max-h-80">
                {monthOptions.map(o => (
                  <SelectItem key={o.months} value={String(o.months)} className="cursor-pointer py-2">
                    <span className="flex w-full min-w-[200px] items-center justify-between gap-4">
                      <span className="flex flex-col">
                        <span className="font-semibold">{o.name}</span>
                        {o.label && o.label !== o.name && <span className="text-xs text-muted-foreground">{o.label}</span>}
                      </span>
                      <span className="rounded-md bg-muted px-2 py-0.5 text-xs font-semibold tabular-nums text-muted-foreground">{o.days} يوم</span>
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        ) : (
          <Field label="عدد الأيام" icon={Clock}>
            <Input type="number" min={1} value={durationDays} onChange={e => setDurationDays(Number(e.target.value) || 0)} className="h-10 tabular-nums" />
          </Field>
        )}
      </div>

      {pricingMode === 'months' && setUse30DayMonth && (
        <ToggleRow
          title="الشهر = 30 يوماً"
          description={use30DayMonth ? 'كل شهر يُحسب 30 يوماً ثابتاً' : 'تُحسب أيام كل شهر الفعلية'}
          checked={use30DayMonth}
          onChange={setUse30DayMonth}
        />
      )}

      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border">
        <div className="bg-muted/30 px-3 py-2.5">
          <p className="flex items-center gap-1 text-xs text-muted-foreground"><Flag className="h-3.5 w-3.5" />تاريخ النهاية</p>
          <p className="text-sm font-bold">{calculatedEndDate ? format(calculatedEndDate, 'dd MMMM yyyy', { locale: ar }) : '—'}</p>
        </div>
        <div className="bg-muted/30 px-3 py-2.5">
          <p className="text-xs text-muted-foreground">إجمالي الأيام</p>
          <p className="text-sm font-bold tabular-nums text-primary">{totalDays} يوم</p>
        </div>
      </div>
    </EditSection>
  );
}
