import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Loader2, Search } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

/**
 * جلب لوحات عدة عقود دفعة واحدة إلى عقد جديد.
 * كل لوحة تُصنَّف حسب حالتها عند بداية العقد الجديد:
 * غير مؤجرة، مؤجرة لنفس الزبون (تجديد)، أو مؤجرة لزبون آخر (لا يمكن اختيارها).
 */

// نفس أعمدة كتالوج صفحة إنشاء العقد حتى تُسعَّر اللوحات المجلوبة وتُعرض مثل غيرها
export const CONTRACT_BOARD_COLUMNS = '"ID","Billboard_Name","Status","Rent_End_Date","Size","Level","Price","Nearest_Landmark","City","Image_URL","Faces_Count","GPS_Coordinates","Municipality","District","size_id","Contract_Number","Customer_Name"';

type BoardState = 'free' | 'same_customer' | 'other_customer';
type Filter = 'all' | BoardState;

interface ContractRow {
  Contract_Number: number;
  'Customer Name': string | null;
  customer_id: string | null;
  'Ad Type': string | null;
  'Contract Date': string | null;
  'End Date': string | null;
  billboard_ids: string | null;
}

interface BoardRow {
  board: any;
  state: BoardState;
  sourceContracts: number[];
  rentedTo?: string;
  rentedUntil?: string;
}

const STATE_META: Record<BoardState, { label: string; cls: string }> = {
  free: { label: 'غير مؤجرة', cls: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' },
  same_customer: { label: 'مؤجرة لنفس الزبون', cls: 'bg-sky-500/15 text-sky-600 dark:text-sky-400' },
  other_customer: { label: 'مؤجرة لزبون آخر', cls: 'bg-rose-500/15 text-rose-600 dark:text-rose-400' },
};

const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'الكل' },
  { key: 'free', label: 'غير مؤجرة' },
  { key: 'same_customer', label: 'مؤجرة لنفس الزبون' },
  { key: 'other_customer', label: 'مؤجرة لزبون آخر' },
];

const CONTRACT_COLUMNS = 'Contract_Number,"Customer Name",customer_id,"Ad Type","Contract Date","End Date",billboard_ids';
const day = (v: unknown) => String(v || '').slice(0, 10);
const idsOf = (v: unknown) => String(v || '').split(',').map(s => Number(s.trim())).filter(n => Number.isFinite(n) && n > 0);
const sameName = (a: unknown, b: unknown) => !!a && !!b && String(a).trim() === String(b).trim();

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  customerId: string | null;
  customerName: string;
  /** بداية العقد الجديد؛ اللوحة المنتهي إيجارها قبلها تُعد غير مؤجرة */
  startDate: string;
  selectedIds: string[];
  onAdd: (boards: any[]) => void;
}

export function ContractBoardsImportDialog({ open, onOpenChange, customerId, customerName, startDate, selectedIds, onAdd }: Props) {
  const [query, setQuery] = useState('');
  const [contracts, setContracts] = useState<ContractRow[]>([]);
  const [searching, setSearching] = useState(false);
  const [pickedContracts, setPickedContracts] = useState<Map<number, ContractRow>>(new Map());
  const [rows, setRows] = useState<BoardRow[]>([]);
  const [loadingBoards, setLoadingBoards] = useState(false);
  const [filter, setFilter] = useState<Filter>('all');
  const [pickedBoards, setPickedBoards] = useState<Set<number>>(new Set());

  useEffect(() => {
    if (!open) { setQuery(''); setPickedContracts(new Map()); setRows([]); setPickedBoards(new Set()); setFilter('all'); }
  }, [open]);

  // البحث في العقود: بدون نص تُعرض عقود الزبون الحالي، وإلا البحث بالرقم أو اسم الزبون أو نوع الإعلان
  useEffect(() => {
    if (!open) return;
    let active = true;
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const text = query.trim().replace(/[,()"%]/g, ' ').trim();
        let request = supabase.from('Contract').select(CONTRACT_COLUMNS).order('Contract_Number', { ascending: false }).limit(60);
        if (/^\d+$/.test(text)) request = request.eq('Contract_Number', Number(text));
        else if (text) request = request.or(`"Customer Name".ilike.%${text}%,"Ad Type".ilike.%${text}%`);
        else if (customerId) request = request.eq('customer_id', customerId);
        else if (customerName) request = request.eq('Customer Name', customerName);
        const { data, error } = await request;
        if (error) throw error;
        if (active) setContracts((data as unknown as ContractRow[]) || []);
      } catch (e: any) {
        if (active) toast.error(e?.message || 'تعذر البحث في العقود');
      } finally {
        if (active) setSearching(false);
      }
    }, 300);
    return () => { active = false; clearTimeout(timer); };
  }, [open, query, customerId, customerName]);

  // تحميل لوحات العقود المختارة وتصنيفها
  useEffect(() => {
    const picked = Array.from(pickedContracts.values());
    if (!picked.length) { setRows([]); return; }
    let active = true;
    setLoadingBoards(true);
    (async () => {
      try {
        const sources = new Map<number, number[]>();
        for (const c of picked) for (const id of idsOf(c.billboard_ids)) sources.set(id, [...(sources.get(id) || []), c.Contract_Number]);
        const ids = Array.from(sources.keys());
        const boards: any[] = [];
        for (let i = 0; i < ids.length; i += 200) {
          const { data, error } = await supabase.from('billboards').select(CONTRACT_BOARD_COLUMNS).in('ID', ids.slice(i, i + 200));
          if (error) throw error;
          boards.push(...(data || []));
        }
        // زبون العقد المسجّلة عليه كل لوحة حالياً
        const ownerNumbers = Array.from(new Set(boards.map(b => Number(b.Contract_Number)).filter(n => n > 0)));
        const owners = new Map<number, ContractRow>();
        if (ownerNumbers.length) {
          const { data, error } = await supabase.from('Contract').select(CONTRACT_COLUMNS).in('Contract_Number', ownerNumbers);
          if (error) throw error;
          for (const c of (data as unknown as ContractRow[]) || []) owners.set(Number(c.Contract_Number), c);
        }
        const from = day(startDate) || new Date().toISOString().slice(0, 10);
        // الزبون المرجعي: زبون العقد الجديد، وإن لم يُختر بعد فزبون العقود المجلوبة (إن كانت كلها لزبون واحد)
        const pickedCustomers = new Set(picked.map(c => c.customer_id || String(c['Customer Name'] || '').trim()));
        const refId = customerId || (pickedCustomers.size === 1 ? picked[0].customer_id : null);
        const refName = customerName || (pickedCustomers.size === 1 ? String(picked[0]['Customer Name'] || '') : '');
        const classified: BoardRow[] = boards.map(board => {
          const owner = owners.get(Number(board.Contract_Number));
          const rentedUntil = day(owner?.['End Date'] || board.Rent_End_Date);
          const rented = !!owner && !!rentedUntil && rentedUntil >= from;
          const base = { board, sourceContracts: sources.get(Number(board.ID)) || [] };
          if (!rented) return { ...base, state: 'free' as const };
          const same = (!!refId && owner!.customer_id === refId) || sameName(owner!['Customer Name'], refName);
          return { ...base, state: same ? 'same_customer' as const : 'other_customer' as const, rentedTo: owner!['Customer Name'] || '', rentedUntil };
        }).sort((a, b) => String(a.board.Billboard_Name).localeCompare(String(b.board.Billboard_Name)));
        if (!active) return;
        setRows(classified);
        // تحديد تلقائي لكل ما يمكن إضافته ولم يُضف بعد
        setPickedBoards(new Set(classified.filter(r => r.state !== 'other_customer' && !selectedIds.includes(String(r.board.ID))).map(r => Number(r.board.ID))));
      } catch (e: any) {
        if (active) toast.error(e?.message || 'تعذر تحميل لوحات العقود');
      } finally {
        if (active) setLoadingBoards(false);
      }
    })();
    return () => { active = false; };
    // selectedIds مقصود خارج الاعتماديات: التحديد التلقائي يحدث عند تغيير العقود فقط
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pickedContracts, startDate, customerId, customerName]);

  const counts = useMemo(() => rows.reduce((acc, r) => ({ ...acc, [r.state]: acc[r.state] + 1 }),
    { all: rows.length, free: 0, same_customer: 0, other_customer: 0 } as Record<Filter, number>), [rows]);
  const visible = rows.filter(r => filter === 'all' || r.state === filter);
  const selectableVisible = visible.filter(r => r.state !== 'other_customer' && !selectedIds.includes(String(r.board.ID)));
  const allVisiblePicked = selectableVisible.length > 0 && selectableVisible.every(r => pickedBoards.has(Number(r.board.ID)));

  const toggleContract = (c: ContractRow) => setPickedContracts(prev => {
    const next = new Map(prev);
    if (next.has(c.Contract_Number)) next.delete(c.Contract_Number); else next.set(c.Contract_Number, c);
    return next;
  });
  const toggleBoard = (id: number) => setPickedBoards(prev => { const s = new Set(prev); if (s.has(id)) s.delete(id); else s.add(id); return s; });
  const toggleAllVisible = () => setPickedBoards(prev => {
    const s = new Set(prev);
    for (const r of selectableVisible) { if (allVisiblePicked) s.delete(Number(r.board.ID)); else s.add(Number(r.board.ID)); }
    return s;
  });

  const submit = () => {
    const boards = rows.filter(r => pickedBoards.has(Number(r.board.ID)) && r.state !== 'other_customer').map(r => r.board);
    if (!boards.length) { toast.error('اختر لوحة واحدة على الأقل'); return; }
    onAdd(boards);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent dir="rtl" className="flex max-h-[90vh] max-w-5xl flex-col gap-4">
        <DialogHeader>
          <DialogTitle>جلب لوحات من عقود</DialogTitle>
          <DialogDescription>اختر عقداً أو أكثر، ثم حدد اللوحات المراد إضافتها. المؤجرة لزبون آخر عند بداية العقد لا يمكن إضافتها.</DialogDescription>
        </DialogHeader>

        <div className="grid min-h-0 flex-1 gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          {/* العقود */}
          <div className="flex min-h-0 flex-col rounded-lg border border-border">
            <div className="relative border-b border-border p-2">
              <Search className="pointer-events-none absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={query} onChange={e => setQuery(e.target.value)} placeholder="رقم العقد، الزبون، نوع الإعلان" className="pr-8" aria-label="بحث في العقود" />
            </div>
            <div className="min-h-[220px] flex-1 overflow-y-auto">
              {searching ? (
                <div className="flex items-center justify-center gap-2 p-6 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />جارٍ البحث...</div>
              ) : contracts.length === 0 ? (
                <p className="p-6 text-center text-sm text-muted-foreground">{query.trim() ? 'لا توجد عقود مطابقة' : 'ابحث عن عقد بالرقم أو اسم الزبون'}</p>
              ) : contracts.map(c => {
                const checked = pickedContracts.has(c.Contract_Number);
                return (
                  <label key={c.Contract_Number} className={cn('flex cursor-pointer items-start gap-2.5 border-b border-border/60 px-3 py-2.5 text-sm hover:bg-muted/40', checked && 'bg-primary/5')}>
                    <Checkbox checked={checked} onCheckedChange={() => toggleContract(c)} className="mt-0.5" aria-label={`اختيار العقد ${c.Contract_Number}`} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-2">
                        <b>#{c.Contract_Number}</b>
                        <span className="text-xs text-muted-foreground">{idsOf(c.billboard_ids).length} لوحة</span>
                      </span>
                      <span className="block truncate">{c['Customer Name']}{c['Ad Type'] ? ` · ${c['Ad Type']}` : ''}</span>
                      <span className="block text-xs tabular-nums text-muted-foreground"><bdi>{day(c['Contract Date'])}</bdi> ← <bdi>{day(c['End Date'])}</bdi></span>
                    </span>
                  </label>
                );
              })}
            </div>
          </div>

          {/* اللوحات */}
          <div className="flex min-h-0 flex-col rounded-lg border border-border">
            <div className="flex flex-wrap items-center gap-1.5 border-b border-border p-2">
              {FILTERS.map(f => (
                <Button key={f.key} type="button" size="sm" variant={filter === f.key ? 'default' : 'outline'} className="h-8 gap-1.5" onClick={() => setFilter(f.key)} aria-pressed={filter === f.key}>
                  {f.label}<span className="tabular-nums opacity-75">{counts[f.key]}</span>
                </Button>
              ))}
            </div>
            <div className="min-h-[220px] flex-1 overflow-y-auto">
              {loadingBoards ? (
                <div className="flex items-center justify-center gap-2 p-6 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />جارٍ تحميل اللوحات...</div>
              ) : !pickedContracts.size ? (
                <p className="p-6 text-center text-sm text-muted-foreground">اختر عقداً من القائمة لعرض لوحاته</p>
              ) : visible.length === 0 ? (
                <p className="p-6 text-center text-sm text-muted-foreground">لا توجد لوحات في هذا التصنيف</p>
              ) : (
                <>
                  <label className="flex cursor-pointer items-center gap-2.5 border-b border-border bg-muted/30 px-3 py-2 text-xs font-semibold">
                    <Checkbox checked={allVisiblePicked} onCheckedChange={toggleAllVisible} disabled={!selectableVisible.length} aria-label="تحديد كل اللوحات المعروضة" />
                    تحديد كل المعروض ({selectableVisible.length})
                  </label>
                  {visible.map(r => {
                    const id = Number(r.board.ID);
                    const already = selectedIds.includes(String(id));
                    const blocked = r.state === 'other_customer';
                    const location = [r.board.Nearest_Landmark, r.board.District, r.board.Municipality].filter(Boolean).join(' · ');
                    return (
                      <label key={id} className={cn('flex items-start gap-2.5 border-b border-border/60 px-3 py-2.5 text-sm', blocked || already ? 'cursor-not-allowed opacity-60' : 'cursor-pointer hover:bg-muted/40')}>
                        <Checkbox checked={already || pickedBoards.has(id)} disabled={blocked || already} onCheckedChange={() => toggleBoard(id)} className="mt-0.5" aria-label={`اختيار اللوحة ${r.board.Billboard_Name}`} />
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-center gap-1.5">
                            <b>{r.board.Billboard_Name}</b>
                            <span className="text-xs text-muted-foreground">{r.board.Size}</span>
                            <span className={cn('rounded px-1.5 py-0.5 text-[11px] font-semibold', STATE_META[r.state].cls)}>{STATE_META[r.state].label}</span>
                            {already && <span className="text-[11px] text-muted-foreground">مضافة للعقد</span>}
                          </span>
                          {location && <span className="block truncate text-xs text-muted-foreground">{location}</span>}
                          {r.state !== 'free' && (
                            <span className="block text-xs text-muted-foreground">لـ {r.rentedTo} حتى <bdi>{r.rentedUntil}</bdi></span>
                          )}
                          {r.sourceContracts.length > 1 && <span className="block text-[11px] text-muted-foreground">في العقود {r.sourceContracts.map(n => `#${n}`).join('، ')}</span>}
                        </span>
                      </label>
                    );
                  })}
                </>
              )}
            </div>
          </div>
        </div>

        <DialogFooter className="gap-2 sm:justify-between">
          <p className="text-xs text-muted-foreground">
            {counts.same_customer > 0 ? 'المؤجرة لنفس الزبون تُضاف كتجديد؛ تأكد أن بداية العقد الجديد بعد نهاية القديم.' : ' '}
          </p>
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>إلغاء</Button>
            <Button type="button" onClick={submit} disabled={!pickedBoards.size}>إضافة {pickedBoards.size || ''} لوحة</Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
