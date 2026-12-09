import { useEffect, useRef, useState } from 'react';
import { ChevronDown, ClipboardPaste, Copy, FileText, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useStandardContractTerms } from '@/hooks/useCustomerContractTerms';
import { formatContractTermsText, mergePastedContractTerms, parseContractTermsText, type CustomerContractTerm } from '@/lib/customerContractTerms';

interface Props {
  value: CustomerContractTerm[];
  onChange: (value: CustomerContractTerm[]) => void;
  onSave?: (value?: CustomerContractTerm[]) => void;
  saveFormId?: string;
  saving?: boolean;
}

export function CustomerContractTermsEditor({ value, onChange, onSave, saveFormId, saving }: Props) {
  const [expanded, setExpanded] = useState<string | null>(null);
  const [pasteDraft, setPasteDraft] = useState<string | null>(null);
  const [clipboardStatus, setClipboardStatus] = useState('');
  const newTermId = useRef<string | null>(null);
  const expandedCard = useRef<HTMLElement | null>(null);
  const pasteField = useRef<HTMLTextAreaElement>(null);
  const standard = useStandardContractTerms(true);
  const overrides = new Map(value.filter(term => term.baseTermId !== null).map(term => [term.baseTermId, term]));
  const standardIds = new Set(standard.data?.map(term => term.id));
  const rows = [
    ...(standard.data || []).map(base => ({
      term: overrides.get(base.id) ?? { id: base.id, baseTermId: base.id, title: base.term_title, content: base.term_content },
      saved: overrides.has(base.id),
      unavailable: false,
    })),
    ...value.filter(term => !term.baseTermId || (standard.isSuccess && !standardIds.has(term.baseTermId)))
      .map(term => ({ term, saved: true, unavailable: !!term.baseTermId })),
  ];
  const copyableTerms = rows.filter(row => !row.unavailable).map(row => row.term);
  const canCopy = standard.isSuccess && copyableTerms.length > 0 && copyableTerms.every(term => term.title.trim() && term.content.trim());
  const parsed = pasteDraft?.trim() ? parseContractTermsText(pasteDraft) : [];
  const canApply = parsed.length > 0 && parsed.every(term => term.title && term.content);
  const createId = () => `extra-${globalThis.crypto?.randomUUID?.() || Math.random().toString(36).slice(2)}`;
  const applyPaste = () => {
    const merged = mergePastedContractTerms(parsed, standard.data || [], value, createId);
    if (merged !== value) onChange(merged);
    return merged === value ? undefined : merged;
  };
  const copyAll = async () => {
    const text = formatContractTermsText(copyableTerms);
    try {
      await navigator.clipboard.writeText(text);
      setClipboardStatus('تم نسخ جميع البنود.');
    } catch {
      setPasteDraft(text);
      setClipboardStatus('يمكنك نسخ البنود يدويًا من الحقل أدناه.');
    }
  };

  const update = (term: CustomerContractTerm, changes: Partial<CustomerContractTerm>) => {
    const updated = { ...term, ...changes };
    onChange(value.some(item => item.id === term.id)
      ? value.map(item => item.id === term.id ? updated : item)
      : [...value, updated]);
  };

  useEffect(() => {
    if (expanded && expanded === newTermId.current) {
      newTermId.current = null;
      expandedCard.current?.scrollIntoView?.({ block: 'nearest' });
      expandedCard.current?.querySelector('input')?.focus({ preventScroll: true });
    }
  }, [expanded]);

  return (
    <form id={saveFormId} aria-label="بنود العقد الخاصة" className="space-y-4" onSubmit={event => {
      event.preventDefault();
      if (!onSave || saving) return;
      if (!pasteDraft?.trim()) {
        onSave();
        return;
      }
      if (!canApply || !standard.isSuccess) {
        pasteField.current?.focus();
        return;
      }
      onSave(applyPaste());
    }}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold">بنود العقد الخاصة</h3>
          <p className="mt-1 text-sm text-muted-foreground">افتح البند لتعديل عنوانه أو نصه لهذا العميل.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" disabled={!canCopy} onClick={() => void copyAll()}>
            <Copy className="size-4" /> نسخ جميع البنود
          </Button>
          <Button type="button" variant="outline" size="sm" aria-expanded={pasteDraft !== null} onClick={() => {
            setClipboardStatus('');
            setPasteDraft(pasteDraft === null ? '' : null);
          }}><ClipboardPaste className="size-4" /> لصق البنود</Button>
          <Button type="button" variant="outline" size="sm" onClick={() => {
            const id = createId();
            newTermId.current = id;
            onChange([...value, { id, baseTermId: null, title: '', content: '' }]);
            setExpanded(id);
          }}><Plus className="size-4" /> إضافة بند خاص</Button>
        </div>
      </div>
      {clipboardStatus && <p role="status" className="text-sm text-muted-foreground">{clipboardStatus}</p>}
      {pasteDraft !== null && (
        <div className="space-y-3 rounded-xl border bg-card p-3">
          <label className="block space-y-1 text-sm">
            <span>نص البنود</span>
            <Textarea ref={pasteField} rows={6} value={pasteDraft} placeholder={'## المقدمة\nنص المقدمة\n\n## البند الأول\nنص البند'}
              onChange={event => setPasteDraft(event.target.value)} />
          </label>
          <div className="flex flex-wrap gap-2">
            {onSave && <Button type="submit" size="sm" disabled={saving || !canApply || !standard.isSuccess}>
              {saving ? 'جارٍ الحفظ…' : 'تطبيق وحفظ البنود'}
            </Button>}
            <Button type="button" size="sm" variant={onSave ? 'outline' : 'default'} disabled={saving || !canApply || !standard.isSuccess} onClick={() => {
              const merged = applyPaste();
              setClipboardStatus(merged ? `تم تطبيق ${parsed.length} بند على مسودة العميل. اضغط «حفظ البنود» لاعتماد التعديلات.` : 'البنود الملصقة مطابقة للبنود الحالية.');
              setPasteDraft(null);
            }}>تطبيق البنود</Button>
          </div>
          {parsed.length > 0 && (
            <ol aria-label="البنود المتعرّف عليها" className="max-h-52 list-decimal space-y-1 overflow-y-auto ps-5 text-sm">
              {parsed.map((term, index) => <li key={index}><strong>{term.title}</strong><p className="line-clamp-2 text-muted-foreground">{term.content || 'نص البند فارغ'}</p></li>)}
            </ol>
          )}
          {pasteDraft.trim() && !canApply && <p role="status" className="text-sm text-muted-foreground">ضع عنوان كل بند في سطر واضح وأكمل نصه.</p>}
          <p className="text-xs text-muted-foreground">تُحدّث البنود المطابقة في العنوان وتُضاف العناوين الجديدة كبنود خاصة.</p>
        </div>
      )}
      {standard.isPending && <p role="status" className="text-sm text-muted-foreground">جارٍ تحميل البنود العامة…</p>}
      {standard.isError && <p role="alert" className="text-sm text-destructive">تعذّر تحميل البنود العامة. <button type="button" className="underline" onClick={() => void standard.refetch()}>إعادة المحاولة</button></p>}
      {standard.isSuccess && !rows.length && <p className="text-sm text-muted-foreground">لا توجد بنود عامة نشطة.</p>}
      <div className="space-y-2">
        {rows.map(({ term, saved, unavailable }) => {
          const isOpen = expanded === term.id;
          return (
            <article key={term.id} ref={isOpen ? expandedCard : undefined} className={`rounded-xl border ${isOpen ? 'border-primary/40 bg-card' : 'border-border bg-muted/15'}`}>
              <button type="button" aria-expanded={isOpen} onClick={() => setExpanded(isOpen ? null : term.id)}
                className="flex w-full items-start gap-3 rounded-xl px-3 py-3 text-start hover:bg-muted/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                <FileText aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="break-words text-sm font-semibold">{term.title.trim() || 'بند خاص جديد'}</span>
                    {saved && <span className="text-xs text-primary">
                      {unavailable ? 'البند العام غير نشط' : term.baseTermId ? 'معدّل لهذا العميل' : 'بند إضافي'}
                    </span>}
                  </span>
                  {!isOpen && <span className="mt-1 block line-clamp-2 break-words text-sm leading-relaxed text-muted-foreground">{term.content}</span>}
                </span>
                <ChevronDown aria-hidden className={`mt-0.5 size-4 shrink-0 text-muted-foreground ${isOpen ? 'rotate-180' : ''}`} />
              </button>
              {isOpen && (
                <div className="space-y-3 border-t px-3 py-3">
                  <label className="block space-y-1 text-sm">
                    <span>عنوان البند</span>
                    <Input value={term.title} onChange={event => update(term, { title: event.target.value })} />
                  </label>
                  <label className="block space-y-1 text-sm">
                    <span>نص البند</span>
                    <Textarea rows={6} value={term.content} onChange={event => update(term, { content: event.target.value })} />
                  </label>
                  {saved && <Button type="button" variant="ghost" size="sm" onClick={() => onChange(value.filter(item => item.id !== term.id))}>
                    {term.baseTermId ? <RotateCcw className="size-4" /> : <Trash2 className="size-4" />}
                    {term.baseTermId ? 'استعادة البند العام' : 'حذف البند'}
                  </Button>}
                </div>
              )}
            </article>
          );
        })}
      </div>
    </form>
  );
}
