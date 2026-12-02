import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FileSignature, Loader2, Search } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { CONTRACT_LETTER_KINDS, contractDays, searchContractsForLetters, type ContractForLetter, type ContractLetterKind } from '@/services/contractLetters';

/** اختيار عقد من نظام العقود لإنشاء مراسلة منه (نص العقد / إشعار انتهاء / مطالبة) */
export function ContractLetterDialog({ open, onOpenChange, onPick }: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onPick: (contract: ContractForLetter, kind: ContractLetterKind) => void;
}) {
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  const [kind, setKind] = useState<ContractLetterKind>('contract');
  useEffect(() => { const t = setTimeout(() => setDebounced(q), 300); return () => clearTimeout(t); }, [q]);
  const contractsQ = useQuery({ queryKey: ['contracts-for-letters', debounced], queryFn: () => searchContractsForLetters(debounced), enabled: open });
  const list = contractsQ.data || [];
  const today = new Date().toISOString().slice(0, 10);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent dir="rtl" className="max-w-2xl text-right">
        <DialogHeader className="text-right sm:text-right">
          <DialogTitle className="flex items-center gap-2"><FileSignature className="h-5 w-5 text-primary" />مراسلة من عقد</DialogTitle>
          <DialogDescription>اختر نوع المستند ثم العقد؛ تُملأ بيانات الزبون واللوحات والمدة والمبالغ تلقائياً ويمكنك تعديلها قبل الحفظ.</DialogDescription>
        </DialogHeader>
        <div role="radiogroup" aria-label="نوع المستند" className="grid gap-2 sm:grid-cols-3">
          {CONTRACT_LETTER_KINDS.map(k => (
            <button key={k.id} type="button" role="radio" aria-checked={kind === k.id} onClick={() => setKind(k.id)} title={k.hint}
              className={cn('rounded-lg border p-2.5 text-right text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', kind === k.id ? 'border-primary bg-primary/10 font-bold' : 'border-border hover:border-primary/50')}>
              {k.label}<span className="mt-0.5 block text-xs font-normal leading-5 text-muted-foreground">{k.hint}</span>
            </button>
          ))}
        </div>
        <div className="relative">
          <Search className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input autoFocus value={q} onChange={e => setQ(e.target.value)} aria-label="البحث في العقود" placeholder="رقم العقد أو اسم الزبون أو نوع الإعلان…" className="h-11 pr-9" />
        </div>
        <div className="max-h-[22rem] min-h-32 overflow-y-auto rounded-lg border border-border">
          {contractsQ.isLoading ? <div className="flex items-center justify-center gap-2 p-8 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />جارٍ تحميل العقود…</div>
            : contractsQ.error ? <div className="p-4 text-sm text-destructive">{(contractsQ.error as Error).message}</div>
            : !list.length ? <div className="p-8 text-center text-sm text-muted-foreground">لا توجد عقود مطابقة</div>
            : <ul className="divide-y divide-border">
              {list.map(c => {
                const days = contractDays(c);
                const ended = !!c['End Date'] && String(c['End Date']).slice(0, 10) < today;
                return (
                  <li key={c.Contract_Number}>
                    <button type="button" onClick={() => onPick(c, kind)} className="flex w-full items-center gap-3 p-3 text-right transition-colors hover:bg-primary/5 focus-visible:bg-primary/5 focus-visible:outline-none">
                      <span className="grid h-10 min-w-12 shrink-0 place-items-center rounded-lg bg-primary/10 px-2 font-bold tabular-nums text-primary">{c.Contract_Number}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold">{c['Customer Name'] || c.Company || '—'}</span>
                        <span className="block truncate text-xs text-muted-foreground">{[c['Ad Type'], days != null ? `${days} يوماً` : null, c['End Date'] ? `ينتهي ${String(c['End Date']).slice(0, 10).split('-').reverse().join('/')}` : null].filter(Boolean).join(' · ')}</span>
                      </span>
                      {ended && <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">منتهٍ</span>}
                    </button>
                  </li>
                );
              })}
            </ul>}
        </div>
      </DialogContent>
    </Dialog>
  );
}
