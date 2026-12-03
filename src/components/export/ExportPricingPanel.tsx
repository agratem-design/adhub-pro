import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import * as XLSX from 'xlsx';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Download, ExternalLink, Info, Loader2, RefreshCw } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  addPricingSheet, EXPORT_PRICING_CATEGORY, getExportPricingCategory, listPricingCategories, setExportPricingCategory,
} from '@/utils/excelExportSheets';

const DURATIONS = [
  { key: 'one_month', label: 'شهرياً' },
  { key: '2_months', label: 'شهرين' },
  { key: '3_months', label: '3 أشهر' },
  { key: '6_months', label: '6 أشهر' },
  { key: 'full_year', label: 'سنوي' },
  { key: 'one_day', label: 'يومي' },
] as const;
type DurationKey = (typeof DURATIONS)[number]['key'];

interface PricingRow {
  id: number;
  size: string;
  billboard_level: string;
  duration_prices: Record<string, number> | null;
  [key: string]: any;
}

const LEVEL_ORDER: Record<string, number> = { S: 1, A: 2, B: 3, C: 4 };

/** نفس منطق شيت التصدير: السعر المخصص للمدة إن وُجد وإلا السعر الأساسي. */
const effectivePrice = (row: PricingRow, key: DurationKey) => {
  const custom = row.duration_prices && typeof row.duration_prices === 'object' ? row.duration_prices[key] : undefined;
  return Number(custom ?? row[key] ?? 0);
};

export default function ExportPricingPanel() {
  const [rows, setRows] = useState<PricingRow[]>([]);
  const [levelNames, setLevelNames] = useState<Map<string, string>>(new Map());
  const [sizeOrder, setSizeOrder] = useState<Map<string, number>>(new Map());
  const [loading, setLoading] = useState(true);
  const [duration, setDuration] = useState<DurationKey>('one_month');
  const [editing, setEditing] = useState<{ id: number; value: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [category, setCategory] = useState<string>(EXPORT_PRICING_CATEGORY);
  const [categories, setCategories] = useState<string[]>([]);
  const [savingCategory, setSavingCategory] = useState(false);

  const load = async (cat?: string) => {
    setLoading(true);
    const [current, cats] = cat ? [cat, categories] : await Promise.all([getExportPricingCategory(), listPricingCategories()]);
    if (!cat) { setCategory(current); setCategories(cats.includes(current) ? cats : [current, ...cats]); }
    const [{ data: p, error }, { data: lv }, { data: sz }] = await Promise.all([
      supabase.from('pricing').select('*').eq('customer_category', current),
      supabase.from('billboard_levels').select('level_code, level_name'),
      supabase.from('sizes').select('name, sort_order'),
    ]);
    if (error) toast.error('فشل تحميل أسعار التصدير');
    setRows((p || []) as PricingRow[]);
    setLevelNames(new Map((lv || []).map((l: any) => [String(l.level_code), String(l.level_name || '')])));
    setSizeOrder(new Map((sz || []).map((s: any) => [String(s.name).trim(), Number(s.sort_order ?? 9999)])));
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const changeCategory = async (next: string) => {
    if (next === category) return;
    setSavingCategory(true);
    const ok = await setExportPricingCategory(next);
    setSavingCategory(false);
    if (!ok) { toast.error('فشل حفظ فئة أسعار التصدير'); return; }
    setCategory(next);
    setEditing(null);
    toast.success(`أسعار التصدير الآن من فئة «${next}»`);
    load(next);
  };

  const levels = useMemo(
    () => Array.from(new Set(rows.map(r => r.billboard_level).filter(Boolean)))
      .sort((a, b) => (LEVEL_ORDER[a] ?? 99) - (LEVEL_ORDER[b] ?? 99) || a.localeCompare(b)),
    [rows],
  );

  const sizes = useMemo(
    () => Array.from(new Set(rows.map(r => String(r.size || '').trim()).filter(Boolean)))
      .sort((a, b) => (sizeOrder.get(a) ?? 9999) - (sizeOrder.get(b) ?? 9999) || a.localeCompare(b)),
    [rows, sizeOrder],
  );

  const cellIndex = useMemo(() => {
    const m = new Map<string, PricingRow>();
    rows.forEach(r => m.set(`${String(r.size || '').trim()}|${r.billboard_level}`, r));
    return m;
  }, [rows]);

  const durationLabel = DURATIONS.find(d => d.key === duration)!.label;

  const saveCell = async () => {
    if (!editing) return;
    const value = Number(editing.value);
    if (Number.isNaN(value) || value < 0) { toast.error('قيمة غير صالحة'); return; }
    const row = rows.find(r => r.id === editing.id);
    if (!row) return;

    const update: Record<string, any> = { [duration]: value };
    // إذا كان للمدة سعر مخصص فهو الذي يُصدَّر، فنحدّثه أيضاً
    if (row.duration_prices && typeof row.duration_prices === 'object' && duration in row.duration_prices) {
      update.duration_prices = { ...row.duration_prices, [duration]: value };
    }

    setSaving(true);
    const { error } = await supabase.from('pricing').update(update as any)
      .eq('id', row.id).eq('customer_category', category);
    setSaving(false);
    if (error) { toast.error('فشل حفظ السعر'); return; }
    setRows(prev => prev.map(r => (r.id === row.id ? { ...r, ...update } : r)));
    setEditing(null);
    toast.success(`تم حفظ سعر ${row.size} — مستوى ${row.billboard_level} (${durationLabel})`);
  };

  const downloadPreview = async () => {
    setDownloading(true);
    try {
      const wb = XLSX.utils.book_new();
      await addPricingSheet(wb);
      if (!wb.SheetNames.length) { toast.error('لا توجد أسعار لتصديرها'); return; }
      XLSX.writeFile(wb, `شيت_أسعار_التصدير_${new Date().toISOString().slice(0, 10)}.xlsx`);
    } finally {
      setDownloading(false);
    }
  };

  if (loading && rows.length === 0) {
    return <div className="flex min-h-[240px] items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>;
  }

  return (
    <div className="space-y-4">
      {/* مصدر الأسعار بوضوح */}
      <div className="flex flex-col gap-3 rounded-xl border border-primary/20 bg-primary/5 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex gap-3">
          <Info className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
          <div className="space-y-1 text-sm leading-relaxed">
            <div className="flex flex-wrap items-center gap-2 font-bold">
              <span>فئة أسعار التصدير:</span>
              <Select value={category} onValueChange={changeCategory} disabled={savingCategory}>
                <SelectTrigger className="h-9 w-48 bg-background font-bold" aria-label="فئة أسعار التصدير">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {categories.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                </SelectContent>
              </Select>
              {savingCategory && <Loader2 className="h-4 w-4 animate-spin text-primary" />}
            </div>
            <p className="text-muted-foreground">
              الصفوف = المقاس، والأعمدة = مستوى اللوحة (S / A / B …). أي تعديل هنا يُحفظ في الأسعار الرئيسية لفئة {category} ويظهر في التصدير مباشرة. تغيير الفئة يُطبَّق على كل ملفات التصدير.
            </p>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <Button variant="outline" size="sm" className="gap-1.5" onClick={() => load()}>
            <RefreshCw className="h-4 w-4" /> تحديث
          </Button>
          <Button variant="outline" size="sm" className="gap-1.5" onClick={downloadPreview} disabled={downloading}>
            {downloading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            تنزيل شيت الأسعار كما يُصدَّر
          </Button>
          <Button asChild size="sm" variant="ghost" className="gap-1.5">
            <Link to="/admin/export-pricing"><ExternalLink className="h-4 w-4" /> الصفحة الكاملة</Link>
          </Button>
        </div>
      </div>

      <Card className="overflow-hidden">
        <CardHeader className="space-y-3 border-b pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-base">
              أسعار {durationLabel} — فئة {category} (د.ل)
            </CardTitle>
            <span className="text-xs text-muted-foreground">انقر على السعر لتعديله · Enter للحفظ · Esc للإلغاء</span>
          </div>
          <div role="tablist" aria-label="مدة الإيجار" className="flex flex-wrap gap-1.5">
            {DURATIONS.map(d => (
              <button
                key={d.key}
                role="tab"
                aria-selected={duration === d.key}
                onClick={() => { setDuration(d.key); setEditing(null); }}
                className={`rounded-lg border px-3 py-1.5 text-sm transition-colors ${duration === d.key ? 'border-primary bg-primary/10 font-bold text-primary' : 'border-border hover:bg-muted'}`}
              >
                {d.label}
              </button>
            ))}
          </div>
        </CardHeader>
        <CardContent className="overflow-x-auto p-0">
          {sizes.length === 0 ? (
            <div className="p-10 text-center text-sm text-muted-foreground">
              لا توجد أسعار لفئة {category}. أضفها من صفحة الأسعار.
            </div>
          ) : (
            <table className="w-full min-w-[520px] text-sm">
              <thead>
                <tr className="border-b bg-muted/50">
                  <th className="sticky right-0 z-10 bg-muted p-3 text-right font-bold">المقاس</th>
                  {levels.map(l => (
                    <th key={l} className="p-3 text-center">
                      <div className="font-bold">مستوى <span dir="ltr">{l}</span></div>
                      {levelNames.get(l) && <div className="text-xs font-normal text-muted-foreground">{levelNames.get(l)}</div>}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sizes.map(size => (
                  <tr key={size} className="border-b last:border-0 hover:bg-muted/20">
                    <td className="sticky right-0 z-10 bg-card p-3 font-bold">{size}</td>
                    {levels.map(l => {
                      const row = cellIndex.get(`${size}|${l}`);
                      if (!row) return <td key={l} className="p-3 text-center text-muted-foreground">—</td>;
                      const isEditing = editing?.id === row.id;
                      const value = effectivePrice(row, duration);
                      return (
                        <td key={l} className="p-1.5 text-center">
                          {isEditing ? (
                            <Input
                              type="number"
                              autoFocus
                              disabled={saving}
                              value={editing.value}
                              onChange={e => setEditing({ id: row.id, value: e.target.value })}
                              onKeyDown={e => {
                                if (e.key === 'Enter') saveCell();
                                if (e.key === 'Escape') setEditing(null);
                              }}
                              onBlur={() => !saving && setEditing(null)}
                              className="mx-auto h-9 w-28 text-center tabular-nums"
                              aria-label={`سعر ${size} مستوى ${l} ${durationLabel}`}
                            />
                          ) : (
                            <button
                              onClick={() => setEditing({ id: row.id, value: String(value) })}
                              className={`w-full rounded-lg px-2 py-2 tabular-nums transition-colors hover:bg-primary/10 hover:text-primary ${value ? 'font-semibold' : 'text-muted-foreground'}`}
                              title="انقر للتعديل"
                            >
                              {value ? value.toLocaleString('en-US') : '0'}
                            </button>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
