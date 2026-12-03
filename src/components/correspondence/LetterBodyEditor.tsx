import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ChangeEvent, type ClipboardEvent, type KeyboardEvent } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  AlignCenter, AlignLeft, AlignRight, ArrowDown, ArrowUp, Bold, ChevronDown, ClipboardPaste, Copy, Eraser, Eye,
  FilePlus2, Heading, ImagePlus, IndentDecrease, IndentIncrease, Italic, List, ListOrdered, Loader2, Pencil, PenTool,
  Plus, Quote, Redo2, Sigma, Table2, Tags, Trash2, Undo2, Wand2,
} from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { useSystemDialog } from '@/contexts/SystemDialogContext';
import { clipboardImageFiles } from '@/lib/imageClipboard';
import {
  SIGNATURES_CLOSE, SIGNATURES_OPEN, SIGNATURES_SEP, cleanPastedMarkdown, htmlToMarkup, isSignaturePartyLine, isTotalLabel,
  parseCellNumber, parseImageLine, renderMarkup, serializeImageLine, signatureBlock, signatureGroups, splitPastedLetter, tsvToMarkupTable,
  type ImageAlign, type PastedLetterParts,
} from '@/services/correspondence';
import { buildEditorSnippets } from '@/services/proposalTemplates';

export interface SignatureField { label: string; value: string }
export interface SignatureParty { title: string; subtitle?: string; fields: SignatureField[] }

/** النص مقسّم إلى فقرات نصية وجداول وصور وكتل توقيعات — يُخزَّن في قاعدة البيانات كنص مبسّط */
export type Seg =
  | { kind: 'text'; value: string }
  | { kind: 'table'; rows: string[][] }
  | { kind: 'image'; url: string; caption: string; width: number; align: ImageAlign; pending?: boolean }
  | { kind: 'signatures'; parties: SignatureParty[] };

const isRow = (l: string) => /^\s*\|.*\|\s*$/.test(l);
const isSep = (cells: string[]) => cells.every(c => /^\s*:?-{2,}:?\s*$/.test(c));
const splitRow = (l: string) => l.trim().slice(1, -1).split('|').map(c => c.trim());
const padRows = (rows: string[][]) => { const n = Math.max(1, ...rows.map(r => r.length)); return rows.map(r => Array.from({ length: n }, (_, i) => r[i] || '')); };
const stripDots = (s: string) => (/^[.…_\-–\s]{3,}$/.test(s.trim()) ? '' : s.trim());

function parseSignatureParties(lines: string[]): SignatureParty[] {
  const cols: string[][] = [];
  let cur: string[] = [];
  const push = () => { if (cur.length) cols.push(cur); cur = []; };
  for (const raw of lines) {
    const l = raw.trim();
    if (!l) continue;
    if (l === SIGNATURES_SEP || /^\|/.test(l)) { push(); continue; }
    const plain = l.replace(/\*\*/g, '').trim();
    if (cur.length && isSignaturePartyLine(plain) && (!/^[^:：]{2,25}[:：]/.test(plain) || /^الطرف/.test(plain))) push();
    cur.push(l);
  }
  push();
  return cols.map(col => {
    const title = (col[0] || '').replace(/\*\*/g, '').trim() || 'الطرف';
    let subtitle: string | undefined;
    const fields: SignatureField[] = [];
    for (let k = 1; k < col.length; k++) {
      const line = col[k].replace(/\*\*/g, '').trim();
      const fm = line.match(/^([^:：]{1,30})[:：]\s*(.*)$/);
      if (fm) fields.push({ label: fm[1].trim(), value: stripDots(fm[2]) });
      else if (k === 1 && !subtitle) subtitle = line;
      else if (line) fields.push({ label: line, value: '' });
    }
    if (!fields.length) fields.push({ label: 'الاسم', value: '' }, { label: 'التوقيع والختم', value: '' });
    return { title, subtitle, fields };
  });
}

function serializeSignatures(parties: SignatureParty[]): string {
  const valid = parties.filter(p => p.title.trim() || p.fields.some(f => f.label.trim() || f.value.trim()));
  if (!valid.length) return '';
  const blocks = valid.map(p => [
    `**${p.title.trim() || 'الطرف'}**`,
    ...(p.subtitle?.trim() ? [p.subtitle.trim()] : []),
    ...p.fields.filter(f => f.label.trim() || f.value.trim()).map(f => `${f.label.trim()}${f.label.trim() ? ':' : ''}${f.value.trim() ? ` ${f.value.trim()}` : ''}`),
  ]);
  return [SIGNATURES_OPEN, ...blocks.map(b => b.join('\n')).join(`\n${SIGNATURES_SEP}\n`).split('\n'), SIGNATURES_CLOSE].join('\n');
}

/** دمج الفقرات المتجاورة، وضمان فقرة قبل وبعد كل عنصر مرئي ليسهل الكتابة حوله */
function normalize(segs: Seg[]): Seg[] {
  const out: Seg[] = [];
  for (const s of segs) {
    const last = out[out.length - 1];
    if (s.kind === 'text' && last?.kind === 'text') last.value = [last.value.trimEnd(), s.value.trimStart()].filter(Boolean).join('\n\n');
    else {
      if (s.kind !== 'text' && last?.kind !== 'text') out.push({ kind: 'text', value: '' });
      if (s.kind === 'table') out.push({ kind: 'table', rows: padRows(s.rows) });
      else if (s.kind === 'signatures') out.push({ kind: 'signatures', parties: s.parties.map(p => ({ ...p, fields: p.fields.map(f => ({ ...f })) })) });
      else out.push({ ...s });
    }
  }
  if (out[out.length - 1]?.kind !== 'text') out.push({ kind: 'text', value: '' });
  return out;
}

export function parseBody(body: string): Seg[] {
  const segs: Seg[] = [];
  let sigBuf: string[] | null = null;
  for (const line of String(body || '').replace(/\r/g, '').split('\n')) {
    const t = line.trim();
    if (sigBuf !== null) {
      if (t === SIGNATURES_CLOSE) {
        const parties = parseSignatureParties(sigBuf);
        if (parties.length) segs.push({ kind: 'signatures', parties });
        sigBuf = null;
      } else sigBuf.push(line);
      continue;
    }
    if (t === SIGNATURES_OPEN) { sigBuf = []; continue; }
    const last = segs[segs.length - 1];
    const img = parseImageLine(line);
    if (img) { segs.push({ kind: 'image', ...img }); continue; }
    if (isRow(line)) {
      const cells = splitRow(line);
      if (isSep(cells)) continue;
      if (last?.kind === 'table') last.rows.push(cells);
      else segs.push({ kind: 'table', rows: [cells] });
    } else if (last?.kind === 'text') last.value += '\n' + line;
    else segs.push({ kind: 'text', value: line });
  }
  if (sigBuf !== null) {
    const parties = parseSignatureParties(sigBuf);
    if (parties.length) segs.push({ kind: 'signatures', parties });
  }
  return normalize(segs.map(s => (s.kind === 'text' ? { ...s, value: s.value.replace(/^\n+|\n+$/g, '') } : s)));
}

const cellOut = (c: string) => (c || '').replace(/\s*\n\s*/g, ' ').replace(/\|/g, '/').trim();
export function serialize(segs: Seg[]): string {
  return segs.map(s => {
    if (s.kind === 'text') return s.value.replace(/^\n+|\n+$/g, '');
    if (s.kind === 'image') return s.pending ? '' : serializeImageLine(s);
    if (s.kind === 'signatures') return serializeSignatures(s.parties);
    return s.rows.filter(r => r.some(c => c.trim())).map(r => `| ${r.map(cellOut).join(' | ')} |`).join('\n');
  }).filter(p => p.trim()).join('\n\n');
}

/** يحوّل محتوى الحافظة إلى نص مبسّط إن كان يحتوي جدولاً (ChatGPT / إكسل / Word / Sheets) */
function clipboardToMarkup(html: string, plain: string): string | null {
  if (/<table[\s>]/i.test(html)) return htmlToMarkup(html);
  if (plain.split(/\r?\n/).filter(isRow).length >= 2) return cleanPastedMarkdown(plain);
  if (/\t/.test(plain) && /\n/.test(plain.trim())) return tsvToMarkupTable(plain);
  return null;
}

const LIST_LINE_RE = /^(\s*)((?:[0-9٠-٩]{1,2}[.)-]|[-•*]))(\s+|$)(.*)$/;

function AutoTextarea({ value, onChange, onPaste, onSelect, onShortcut, inputRef, placeholder, font, className }: {
  value: string;
  onChange: (v: string) => void;
  onPaste: (e: ClipboardEvent<HTMLTextAreaElement>) => void;
  onSelect: (start: number, end: number) => void;
  onShortcut?: (action: 'bold' | 'italic' | 'undo' | 'redo' | 'indent' | 'outdent', el: HTMLTextAreaElement) => boolean;
  inputRef: (el: HTMLTextAreaElement | null) => void;
  placeholder?: string;
  font?: string;
  className?: string;
}) {
  const ref = useRef<HTMLTextAreaElement | null>(null);
  useLayoutEffect(() => { const el = ref.current; if (el) { el.style.height = 'auto'; el.style.height = `${el.scrollHeight + 2}px`; } }, [value]);
  const track = () => { const el = ref.current; onSelect(el?.selectionStart ?? value.length, el?.selectionEnd ?? value.length); };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing) return;
    const el = e.currentTarget;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && !e.altKey) {
      const k = e.key.toLowerCase();
      if (k === 'b' && onShortcut?.('bold', el)) { e.preventDefault(); return; }
      if (k === 'i' && onShortcut?.('italic', el)) { e.preventDefault(); return; }
      if (k === 'z' && !e.shiftKey && onShortcut?.('undo', el)) { e.preventDefault(); return; }
      if ((k === 'y' || (k === 'z' && e.shiftKey)) && onShortcut?.('redo', el)) { e.preventDefault(); return; }
    }
    if (e.key === 'Tab') {
      const pos = el.selectionStart;
      const ls = value.lastIndexOf('\n', pos - 1) + 1;
      const leRaw = value.indexOf('\n', Math.max(el.selectionEnd - (el.selectionEnd > pos ? 1 : 0), ls));
      const le = leRaw < 0 ? value.length : leRaw;
      const lines = value.slice(ls, le).split('\n');
      if (lines.some(l => LIST_LINE_RE.test(l))) {
        e.preventDefault();
        onSelect(pos, el.selectionEnd);
        onShortcut?.(e.shiftKey ? 'outdent' : 'indent', el);
        return;
      }
    }
    if (e.key !== 'Enter' || e.shiftKey) return;
    const pos = el.selectionStart;
    if (pos !== el.selectionEnd) return;
    const lineStart = value.lastIndexOf('\n', pos - 1) + 1;
    const lineEndRaw = value.indexOf('\n', pos);
    const lineEnd = lineEndRaw < 0 ? value.length : lineEndRaw;
    if (pos !== lineEnd) return;
    const line = value.slice(lineStart, lineEnd);

    // استمرار الاقتباس (> ) وإنهاؤه عند الضغط على Enter في سطر فارغ
    const qMatch = line.match(/^(\s*>\s*)(.*)$/);
    if (qMatch) {
      e.preventDefault();
      let next: string, caret: number;
      if (!qMatch[2].trim()) { next = value.slice(0, lineStart) + value.slice(lineEnd); caret = lineStart; }
      else { const ins = `\n${qMatch[1]}`; next = value.slice(0, pos) + ins + value.slice(pos); caret = pos + ins.length; }
      onChange(next);
      requestAnimationFrame(() => { const t = ref.current; if (t) { t.setSelectionRange(caret, caret); onSelect(caret, caret); } });
      return;
    }

    const m = line.match(/^(\s*)(?:([0-9٠-٩]+)([.)-])|([-•*]))\s+(.*)$/) || line.match(/^(\s*)(?:([0-9٠-٩]+)([.)-])|([-•*]))\s*()$/);
    if (!m) return;
    e.preventDefault();
    let next: string, caret: number;
    if (!m[5].trim()) {
      // إن كانت القائمة متداخلة، يرجع لمستوى أقل؛ وإلا يُنهي القائمة
      if (m[1].length >= 2) {
        const unindented = `${m[1].slice(Math.min(3, m[1].length))}${m[2] ? `${m[2]}${m[3]} ` : `${m[4]} `}`;
        next = value.slice(0, lineStart) + unindented + value.slice(lineEnd);
        caret = lineStart + unindented.length;
      } else {
        next = value.slice(0, lineStart) + value.slice(lineEnd);
        caret = lineStart;
      }
    } else {
      const arabic = m[2] && /[٠-٩]/.test(m[2]);
      const n = m[2] ? Number(m[2].replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x0660))) + 1 : 0;
      const marker = m[2] ? `${arabic ? String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[+d]) : n}${m[3]} ` : `${m[4]} `;
      const ins = `\n${m[1]}${marker}`;
      next = value.slice(0, pos) + ins + value.slice(pos); caret = pos + ins.length;
    }
    onChange(next);
    requestAnimationFrame(() => { const t = ref.current; if (t) { t.setSelectionRange(caret, caret); onSelect(caret, caret); } });
  };

  return (
    <textarea ref={el => { ref.current = el; inputRef(el); }} value={value} dir="rtl" placeholder={placeholder} rows={2} onKeyDown={onKeyDown}
      onChange={e => { onChange(e.target.value); onSelect(e.target.selectionStart, e.target.selectionEnd); }} onPaste={onPaste} onSelect={track} onFocus={track}
      style={{ fontFamily: font }}
      className={cn('block w-full resize-none overflow-hidden bg-transparent px-3 py-2.5 text-base leading-8 outline-none placeholder:text-muted-foreground/70 md:text-[17px]', className)} />
  );
}

const fmtNumber = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 });

// ===== جدول ذكي مثل إكسل: ترقيم تلقائي + ضرب العدد × السعر + صف إجمالي يُحدَّث مع كل كتابة =====
const hd = (c: string) => (c || '').replace(/\*\*/g, '').trim();
const SERIAL_RE = /^(م|ت|#|ر\.?\s?م|رقم|الرقم|ت\.?|التسلسل|تسلسل|no\.?)$/i;
const NO_SUM_RE = /(سنة|السنة|عام|تاريخ|هاتف|جوال|رقم|كود|نسبة|%|مقاس|المقاس|الأبعاد|ترتيب)/;
const QTY_RE = /^(ال)?(عدد|كمية|كميه)/;
const PRICE_RE = /(سعر|الفئة|فئة)/;
const AMOUNT_RE = /(إجمالي|اجمالي|الإجمالي|المجموع|مجموع|القيمة|قيمة|المبلغ|مبلغ)/;
const SUMMABLE_HINT_RE = /(مبلغ|قيمة|سعر|تكلفة|إجمالي|اجمالي|مجموع|عدد|كمية|د\.?ل|دينار|مساحة|المساحة)/;

const isTotalRow = (r: string[]) => isTotalLabel(r[0] || '') || r.some(c => isTotalLabel(c));
export const serialCol = (head: string[]) => head.findIndex(c => SERIAL_RE.test(hd(c)));

function recalcTable(rows: string[][], opts: { autoTotal: boolean }): string[][] {
  if (rows.length < 2) return rows;
  const head = rows[0].map(hd);
  const sc = serialCol(head);
  const qc = head.findIndex(c => QTY_RE.test(c));
  const pc = head.findIndex(c => PRICE_RE.test(c) && !AMOUNT_RE.test(c));
  const ac = head.findIndex((c, i) => i !== pc && i !== qc && i !== sc && AMOUNT_RE.test(c));
  let next = rows.map(r => [...r]);
  const totalIdx = next.findIndex((r, i) => i > 0 && isTotalRow(r));
  let total = totalIdx > 0 ? next.splice(totalIdx, 1)[0] : null;
  const body = next.slice(1);
  if (sc >= 0) {
    let n = 0;
    body.forEach(r => { r[sc] = r.some((c, j) => j !== sc && c.trim()) ? String(++n) : ''; });
  }
  if (qc >= 0 && pc >= 0 && ac >= 0) {
    body.forEach(r => {
      const q = parseCellNumber(r[qc]), p = parseCellNumber(r[pc]);
      if (q !== null && p !== null) r[ac] = fmtNumber(q * p);
    });
  }
  const sums = head.map((h, c) => {
    if (c === sc || c === pc || NO_SUM_RE.test(h)) return '';
    const cells = body.map(r => (r[c] || '').trim()).filter(Boolean);
    const nums = cells.map(parseCellNumber);
    if (!cells.length || nums.some(n => n === null) || cells.some(x => x.includes('%'))) return '';
    return fmtNumber(nums.reduce((s, n) => s + (n as number), 0));
  });
  const worth = head.some((h, c) => sums[c] && SUMMABLE_HINT_RE.test(h) && body.filter(r => parseCellNumber(r[c]) !== null).length >= 2);
  if (!total && opts.autoTotal && worth) total = head.map(() => '');
  if (total) {
    const old = total;
    const label = sc === 0 && head.length > 1 ? 1 : 0;
    const labelText = old.find(c => isTotalLabel(c)) || 'الإجمالي';
    total = head.map((_, c) => (c === label ? labelText : c === sc ? '' : sums[c] ? (/^\*\*.*\*\*$/.test(old[c] || '') ? `**${sums[c]}**` : sums[c]) : ''));
  }
  next = [next[0], ...body, ...(total ? [total] : [])];
  return next;
}

function MoveButtons({ onMoveUp, onMoveDown }: { onMoveUp?: () => void; onMoveDown?: () => void }) {
  if (!onMoveUp && !onMoveDown) return null;
  return (
    <span className="inline-flex items-center gap-0.5 rounded-md border border-primary/20 bg-background p-0.5">
      <button type="button" disabled={!onMoveUp} onClick={onMoveUp} title="تحريك لأعلى" aria-label="تحريك الكتلة لأعلى"
        className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary disabled:cursor-not-allowed disabled:opacity-35"><ArrowUp className="h-3.5 w-3.5" /></button>
      <button type="button" disabled={!onMoveDown} onClick={onMoveDown} title="تحريك لأسفل" aria-label="تحريك الكتلة لأسفل"
        className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary disabled:cursor-not-allowed disabled:opacity-35"><ArrowDown className="h-3.5 w-3.5" /></button>
    </span>
  );
}

function TableBlock({ rows, onChange, onRemove, onMoveUp, onMoveDown }: { rows: string[][]; onChange: (rows: string[][]) => void; onRemove: () => void; onMoveUp?: () => void; onMoveDown?: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const noAutoTotal = useRef(false);
  const cols = rows[0]?.length || 1;
  const commit = (next: string[][]) => onChange(recalcTable(next, { autoTotal: !noAutoTotal.current }));
  const focusCell = (r: number, c: number) => requestAnimationFrame(() => box.current?.querySelector<HTMLInputElement>(`[data-cell="${r}-${c}"]`)?.focus());
  const setCell = (r: number, c: number, v: string) => commit(rows.map((row, i) => (i === r ? row.map((x, j) => (j === c ? v : x)) : row)));
  const totalAt = rows.length > 1 && isTotalRow(rows[rows.length - 1]) ? rows.length - 1 : -1;
  const sc = serialCol(rows[0] || []);
  const computedCol = (() => {
    const h = (rows[0] || []).map(hd);
    const qc = h.findIndex(c => QTY_RE.test(c)), pc = h.findIndex(c => PRICE_RE.test(c) && !AMOUNT_RE.test(c));
    return qc >= 0 && pc >= 0 ? h.findIndex((c, i) => i !== pc && i !== qc && i !== sc && AMOUNT_RE.test(c)) : -1;
  })();
  const addRow = (after = (totalAt > 0 ? totalAt : rows.length) - 1) => { const next = [...rows]; next.splice(after + 1, 0, Array(cols).fill('')); onChange(next); return after + 1; };
  const removeRow = (r: number) => { if (rows.length <= 1) return; if (r === totalAt) noAutoTotal.current = true; commit(rows.filter((_, i) => i !== r)); };
  const addCol = (after = cols - 1) => { commit(rows.map(r => { const n = [...r]; n.splice(after + 1, 0, ''); return n; })); focusCell(0, after + 1); };
  const insertRowBelow = (r: number) => { const at = addRow(r === totalAt ? r - 1 : r); focusCell(at, 0); };
  const removeCol = (c: number) => cols > 1 && commit(rows.map(r => r.filter((_, j) => j !== c)));
  const toggleTotal = () => {
    if (totalAt > 0) { noAutoTotal.current = true; onChange(rows.slice(0, totalAt)); toast.info('أُزيل صف الإجمالي'); return; }
    noAutoTotal.current = false;
    const next = recalcTable([...rows, ['الإجمالي', ...Array(cols - 1).fill('')]], { autoTotal: true });
    if (next[next.length - 1].slice(1).some(v => v.trim())) { onChange(next); toast.success('الإجمالي يُحسب تلقائياً مع كل تعديل'); }
    else toast.info('لا توجد أعمدة أرقام لجمعها');
  };
  const toggleNumbering = () => {
    if (sc >= 0) { commit(rows.map(r => r.filter((_, j) => j !== sc))); return; }
    commit(rows.map((r, i) => [i === 0 ? 'م' : '', ...r]));
    toast.success('ترقيم تلقائي للصفوف');
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>, r: number, c: number) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (r === rows.length - 1 || r + 1 === totalAt) addRow(r);
    focusCell(r + 1, c);
  };
  return (
    <div ref={box} className="my-1 overflow-hidden rounded-xl border-2 border-primary/30 bg-primary/[0.03]">
      <div className="flex flex-wrap items-center gap-1.5 border-b border-primary/20 bg-primary/10 px-2 py-1.5">
        <span className="me-auto flex items-center gap-1.5 px-1 text-sm font-semibold"><Table2 className="h-4 w-4 text-primary" />جدول <span className="text-xs font-normal text-muted-foreground">{rows.length} صف × {cols} عمود</span></span>
        <MoveButtons onMoveUp={onMoveUp} onMoveDown={onMoveDown} />
        <Button type="button" size="sm" variant="outline" className="h-9 bg-background" onClick={() => { const r = addRow(); focusCell(r, 0); }}><Plus className="h-3.5 w-3.5" />صف</Button>
        <Button type="button" size="sm" variant="outline" className="h-9 bg-background" onClick={() => addCol()}><Plus className="h-3.5 w-3.5" />عمود</Button>
        <Button type="button" size="sm" variant="outline" className="h-9 bg-background" title={sc >= 0 ? 'إزالة عمود الترقيم' : 'يضيف عمود «م» يُرقَّم تلقائياً'} aria-pressed={sc >= 0} onClick={toggleNumbering}><ListOrdered className="h-3.5 w-3.5" />{sc >= 0 ? 'إزالة الترقيم' : 'ترقيم'}</Button>
        <Button type="button" size="sm" variant="outline" className="h-9 bg-background" title={totalAt > 0 ? 'إزالة صف الإجمالي' : 'يضيف صفاً يجمع أعمدة الأرقام تلقائياً'} aria-pressed={totalAt > 0} onClick={toggleTotal}><Sigma className="h-3.5 w-3.5" />{totalAt > 0 ? 'إزالة الإجمالي' : 'الإجمالي'}</Button>
        <Button type="button" size="sm" variant="ghost" className="h-9 text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={onRemove}><Trash2 className="h-3.5 w-3.5" />حذف الجدول</Button>
      </div>
      <div className="overflow-x-auto overscroll-x-contain">
        <table className="w-full border-collapse text-base">
          <tbody>
            <tr>
              {(rows[0] || ['']).map((_, c) => (
                <td key={c} className="p-0.5 text-center">
                  <span className="inline-flex items-center gap-0.5 rounded-md border border-primary/20 bg-background/70">
                    <button type="button" aria-label={`إضافة عمود بعد العمود ${c + 1}`} title="إضافة عمود بجانبه (يساراً)" onClick={() => addCol(c)} className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-primary/10 hover:text-primary"><Plus className="h-3.5 w-3.5" /></button>
                    {cols > 1 && <button type="button" aria-label={`حذف العمود ${c + 1}`} title="حذف العمود" onClick={() => removeCol(c)} className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-destructive/10 hover:text-destructive"><Trash2 className="h-3.5 w-3.5" /></button>}
                  </span>
                </td>
              ))}
              <td />
            </tr>
            {rows.map((row, r) => (
              <tr key={r}>
                {row.map((v, c) => (
                  <td key={c} className="border border-primary/25 p-0">
                    <input data-cell={`${r}-${c}`} value={v} dir="rtl" enterKeyHint="next"
                      readOnly={r > 0 && (c === sc || c === computedCol || (r === totalAt && c > 0))}
                      title={r > 0 && c === sc ? 'ترقيم تلقائي' : r > 0 && c === computedCol ? 'يُحسب تلقائياً: العدد × السعر' : r === totalAt && c > 0 ? 'يُجمع تلقائياً' : undefined}
                      onChange={e => setCell(r, c, e.target.value)} onKeyDown={e => onKey(e, r, c)}
                      placeholder={r === 0 ? `عنوان ${c + 1}` : ''} inputMode={r > 0 && c > 0 && parseCellNumber(v) !== null ? 'decimal' : undefined}
                      className={cn('h-11 w-full min-w-[7.5rem] bg-transparent px-2.5 text-base outline-none focus:bg-background focus:ring-2 focus:ring-inset focus:ring-primary/60',
                        r === 0 && 'bg-primary/10 text-center font-bold', r === totalAt && 'bg-primary/15 font-bold', r > 0 && parseCellNumber(v) !== null && 'text-center tabular-nums',
                        r > 0 && (c === sc || c === computedCol) && 'cursor-default bg-muted/50 text-muted-foreground', c === sc && 'min-w-[3rem] text-center')} />
                  </td>
                ))}
                <td className="w-[4.75rem] whitespace-nowrap p-0.5 text-center">
                  <button type="button" aria-label={`إضافة صف أسفل الصف ${r + 1}`} title={r === totalAt ? 'إضافة صف قبل الإجمالي' : 'إضافة صف أسفله'} onClick={() => insertRowBelow(r)} className="inline-flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground hover:bg-primary/10 hover:text-primary"><Plus className="h-4 w-4" /></button>
                  {rows.length > 1 && <button type="button" aria-label={`حذف الصف ${r + 1}`} title="حذف الصف" onClick={() => removeRow(r)} className="inline-flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground hover:bg-destructive/10 hover:text-destructive"><Trash2 className="h-4 w-4" /></button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="px-3 py-1.5 text-xs text-muted-foreground">الصف الأول هو العناوين. Enter ينقلك للخانة التالية، والترقيم والإجمالي (العدد × السعر) يُحسبان تلقائياً.</p>
    </div>
  );
}

type ImageSeg = Extract<Seg, { kind: 'image' }>;

function ImageBlock({ img, onChange, onRemove, onMoveUp, onMoveDown }: { img: ImageSeg; onChange: (patch: Partial<ImageSeg>) => void; onRemove: () => void; onMoveUp?: () => void; onMoveDown?: () => void }) {
  const [broken, setBroken] = useState(false);
  const aligns: { id: ImageAlign; label: string; Icon: typeof AlignRight }[] = [{ id: 'right', label: 'يمين', Icon: AlignRight }, { id: 'center', label: 'وسط', Icon: AlignCenter }, { id: 'left', label: 'يسار', Icon: AlignLeft }];
  return (
    <div className="my-1 overflow-hidden rounded-xl border-2 border-primary/30 bg-primary/[0.03]">
      <div className="flex flex-wrap items-center gap-1.5 border-b border-primary/20 bg-primary/10 px-2 py-1.5">
        <span className="me-auto flex items-center gap-1.5 px-1 text-sm font-semibold"><ImagePlus className="h-4 w-4 text-primary" />صورة</span>
        <MoveButtons onMoveUp={onMoveUp} onMoveDown={onMoveDown} />
        <div className="inline-flex rounded-lg border border-border bg-background p-0.5" role="group" aria-label="محاذاة الصورة">
          {aligns.map(({ id, label, Icon }) => (
            <button key={id} type="button" title={label} aria-label={label} aria-pressed={img.align === id} onClick={() => onChange({ align: id })}
              className={cn('inline-flex h-8 w-8 items-center justify-center rounded-md transition-colors duration-200', img.align === id ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground')}><Icon className="h-4 w-4" /></button>
          ))}
        </div>
        <label className="flex items-center gap-2 rounded-lg border border-border bg-background px-2 py-1 text-xs text-muted-foreground">العرض
          <input type="range" min={20} max={100} step={5} value={img.width} onChange={e => onChange({ width: Number(e.target.value) })} className="w-24 accent-primary" aria-label="عرض الصورة" />
          <span className="w-9 tabular-nums">{img.width}%</span>
        </label>
        <Button type="button" size="sm" variant="ghost" className="h-9 text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={onRemove}><Trash2 className="h-3.5 w-3.5" />حذف الصورة</Button>
      </div>
      <div className={cn('relative flex bg-[repeating-conic-gradient(#f3f3f3_0_25%,#fff_0_50%)] bg-[length:16px_16px] p-3', img.align === 'center' ? 'justify-center' : img.align === 'right' ? 'justify-start' : 'justify-end')} dir="rtl">
        {broken
          ? <div className="rounded-lg border border-dashed border-destructive/40 bg-background px-4 py-6 text-center text-sm text-destructive">تعذّر عرض الصورة</div>
          : <img src={img.url} alt={img.caption} style={{ width: `${img.width}%` }} className={cn('max-h-[420px] rounded object-contain', img.pending && 'opacity-60')} onError={() => setBroken(true)} onLoad={() => setBroken(false)} />}
        {img.pending && <div className="absolute inset-0 flex items-center justify-center"><span className="flex items-center gap-2 rounded-full bg-background/90 px-3 py-1.5 text-sm font-medium shadow"><Loader2 className="h-4 w-4 animate-spin text-primary" />جارٍ رفع الصورة…</span></div>}
      </div>
      <input value={img.caption} dir="rtl" placeholder="وصف أسفل الصورة (اختياري)" onChange={e => onChange({ caption: e.target.value })}
        className="h-11 w-full border-t border-primary/20 bg-transparent px-3 text-center text-sm outline-none placeholder:text-muted-foreground/70 focus:bg-background focus:ring-2 focus:ring-inset focus:ring-primary/60" />
    </div>
  );
}

/** كتلة توقيعات الأطراف المرئية: تحرير الجهات والحقول جنباً إلى جنب بدل نصوص :::توقيعات */
function SignaturesBlock({ parties, onChange, onRemove, onMoveUp, onMoveDown }: {
  parties: SignatureParty[];
  onChange: (parties: SignatureParty[]) => void;
  onRemove: () => void;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
}) {
  const updateParty = (idx: number, patch: Partial<SignatureParty>) =>
    onChange(parties.map((p, k) => (k === idx ? { ...p, ...patch } : p)));
  const updateField = (pIdx: number, fIdx: number, patch: Partial<SignatureField>) =>
    updateParty(pIdx, { fields: parties[pIdx].fields.map((f, k) => (k === fIdx ? { ...f, ...patch } : f)) });
  const addField = (pIdx: number) =>
    updateParty(pIdx, { fields: [...parties[pIdx].fields, { label: 'التاريخ', value: '' }] });
  const removeField = (pIdx: number, fIdx: number) =>
    updateParty(pIdx, { fields: parties[pIdx].fields.filter((_, k) => k !== fIdx) });
  const addParty = () => {
    if (parties.length >= 3) return;
    onChange([...parties, {
      title: `عن الطرف ${parties.length === 1 ? 'الثاني' : 'الثالث'}`,
      fields: [{ label: 'الاسم', value: '' }, { label: 'الصفة', value: '' }, { label: 'التوقيع', value: '' }, { label: 'الختم', value: '' }],
    }]);
  };
  const removeParty = (pIdx: number) => {
    if (parties.length <= 1) return;
    onChange(parties.filter((_, k) => k !== pIdx));
  };
  return (
    <div className="my-1 overflow-hidden rounded-xl border-2 border-primary/30 bg-primary/[0.03]">
      <div className="flex flex-wrap items-center gap-1.5 border-b border-primary/20 bg-primary/10 px-2 py-1.5">
        <span className="me-auto flex items-center gap-1.5 px-1 text-sm font-semibold"><PenTool className="h-4 w-4 text-primary" />اعتماد وتوقيع الأطراف <span className="text-xs font-normal text-muted-foreground">{parties.length} {parties.length === 2 ? 'طرفان' : 'أطراف'}</span></span>
        <MoveButtons onMoveUp={onMoveUp} onMoveDown={onMoveDown} />
        {parties.length < 3 && <Button type="button" size="sm" variant="outline" className="h-9 bg-background" onClick={addParty}><Plus className="h-3.5 w-3.5" />طرف إضافي</Button>}
        <Button type="button" size="sm" variant="ghost" className="h-9 text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={onRemove}><Trash2 className="h-3.5 w-3.5" />حذف الكتلة</Button>
      </div>
      <div className={cn('grid gap-3 p-3', parties.length >= 3 ? 'md:grid-cols-3' : parties.length === 2 ? 'md:grid-cols-2' : 'grid-cols-1')}>
        {parties.map((party, pIdx) => (
          <div key={pIdx} className="space-y-2 rounded-lg border border-primary/20 bg-background/80 p-3">
            <div className="flex items-center gap-1.5">
              <input value={party.title} dir="rtl" placeholder="عنوان الطرف (مثل: عن شركة…)" aria-label={`عنوان الطرف ${pIdx + 1}`}
                onChange={e => updateParty(pIdx, { title: e.target.value })}
                className="h-9 min-w-0 flex-1 rounded-md border border-border bg-muted/30 px-2.5 text-sm font-bold outline-none focus:border-primary focus:bg-background" />
              {parties.length > 1 && (
                <button type="button" onClick={() => removeParty(pIdx)} title="إزالة هذا الطرف" aria-label={`إزالة الطرف ${pIdx + 1}`}
                  className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-destructive/10 hover:text-destructive"><Trash2 className="h-3.5 w-3.5" /></button>
              )}
            </div>
            {party.subtitle !== undefined && (
              <input value={party.subtitle} dir="rtl" placeholder="وصف إضافي أو اسم الشركة"
                onChange={e => updateParty(pIdx, { subtitle: e.target.value })}
                className="h-8 w-full rounded-md border border-border/70 bg-transparent px-2 text-xs text-muted-foreground outline-none focus:border-primary focus:bg-background focus:text-foreground" />
            )}
            <div className="space-y-1.5">
              {party.fields.map((field, fIdx) => (
                <div key={fIdx} className="flex items-center gap-1.5">
                  <input value={field.label} dir="rtl" placeholder="الحقل" aria-label={`اسم الحقل ${fIdx + 1}`}
                    onChange={e => updateField(pIdx, fIdx, { label: e.target.value })}
                    className="h-8 w-24 shrink-0 rounded border border-border/80 bg-muted/20 px-2 text-xs font-semibold outline-none focus:border-primary focus:bg-background" />
                  <input value={field.value} dir="rtl" placeholder="فارغ للكتابة والختم" aria-label={`قيمة ${field.label || 'الحقل'}`}
                    onChange={e => updateField(pIdx, fIdx, { value: e.target.value })}
                    className="h-8 min-w-0 flex-1 rounded border border-dashed border-border bg-transparent px-2 text-xs outline-none placeholder:text-muted-foreground/60 focus:border-solid focus:border-primary focus:bg-background" />
                  <button type="button" onClick={() => removeField(pIdx, fIdx)} title="حذف الحقل" aria-label={`حذف حقل ${field.label || fIdx + 1}`}
                    className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-destructive/10 hover:text-destructive"><Trash2 className="h-3.5 w-3.5" /></button>
                </div>
              ))}
            </div>
            <Button type="button" size="sm" variant="ghost" className="h-8 w-full text-xs text-primary hover:bg-primary/10" onClick={() => addField(pIdx)}>
              <Plus className="h-3.5 w-3.5" />إضافة حقل
            </Button>
          </div>
        ))}
      </div>
      <p className="px-3 pb-2 text-xs text-muted-foreground">ختم الشركة وتوقيعها يوضعان تلقائياً في خانة شركتك عند الطباعة.</p>
    </div>
  );
}

type Caret = { i: number; start: number; end: number };

/** حقول المراسلة التي يمكن نقل نص محدد إليها من المتن */
export type DefinableField = 'recipient' | 'subject' | 'greeting' | 'closing' | 'signer_name' | 'signer_title';
const FIELD_LABELS: Record<DefinableField, string> = {
  recipient: 'الموجَّه إليه', subject: 'الموضوع', greeting: 'التحية', closing: 'الختام', signer_name: 'اسم الموقِّع', signer_title: 'صفة الموقِّع',
};
type BlockRole = 'title' | 'heading' | 'subheading' | 'signatures' | 'plain';
const BLOCK_LABELS: Record<BlockRole, string> = {
  title: 'عنوان المستند في الوسط (#)',
  heading: 'عنوان قسم رئيسي (##)',
  subheading: 'عنوان فرعي (###)',
  signatures: 'توقيعات الأطراف (خانات جنباً إلى جنب)',
  plain: 'نص عادي (إزالة التعريف)',
};
const bareLine = (l: string) => l.replace(/^\s*(#{1,6}\s+|[-•*>]\s+|[0-9٠-٩]{1,2}[.)]\s+)/, '').replace(/\*\*/g, '').trim();

/** محرر نص المراسلة: فقرات + جداول + صور + كتل توقيعات + تراجع/إعادة + معاينة منسّقة */
export function LetterBodyEditor({ value, onChange, font, companyNames = [], onLetter, onDefine }: {
  value: string; onChange: (v: string) => void; font?: string; companyNames?: string[];
  /** توزيع مراسلة ملصوقة على الحقول — يعيد دالة للتراجع */
  onLetter?: (parts: PastedLetterParts) => (() => void) | void;
  /** نقل النص المحدد من المتن إلى حقل في المراسلة — يعيد دالة للتراجع */
  onDefine?: (field: DefinableField, text: string) => (() => void) | void;
}) {
  const { confirm } = useSystemDialog();
  const [segs, setSegs] = useState<Seg[]>(() => parseBody(value));
  const [viewMode, setViewMode] = useState<'edit' | 'preview'>('edit');
  const [hist, setHist] = useState<{ past: Seg[][]; future: Seg[][] }>({ past: [], future: [] });
  const lastTypeTs = useRef(0);
  const lastOut = useRef(value);
  const caret = useRef<Caret | null>(null);
  const els = useRef(new Map<number, HTMLTextAreaElement>());
  const fileInput = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(0);
  const segsRef = useRef(segs);
  segsRef.current = segs;

  useEffect(() => {
    if (value !== lastOut.current) {
      lastOut.current = value;
      setSegs(parseBody(value));
      setHist({ past: [], future: [] });
    }
  }, [value]);

  const applySegs = (next: Seg[], record: 'push' | 'coalesce' | 'none' = 'push') => {
    const prev = segsRef.current;
    if (record === 'push') {
      lastTypeTs.current = 0;
      setHist(h => ({ past: [...h.past.slice(-59), prev], future: [] }));
    } else if (record === 'coalesce') {
      const now = Date.now();
      if (now - lastTypeTs.current > 700) {
        setHist(h => ({ past: [...h.past.slice(-59), prev], future: [] }));
      }
      lastTypeTs.current = now;
    }
    segsRef.current = next;
    setSegs(next);
    const s = serialize(next);
    lastOut.current = s;
    onChange(s);
  };

  const commit = (next: Seg[], typing = false) => applySegs(next, typing ? 'coalesce' : 'push');
  const commitUndoable = (next: Seg[], msg: string) => {
    const prev = segsRef.current;
    applySegs(next, 'push');
    toast.success(msg, { action: { label: 'تراجع', onClick: () => applySegs(prev, 'push') } });
  };

  const undo = () => {
    if (!hist.past.length) return false;
    const prev = hist.past[hist.past.length - 1];
    const cur = segsRef.current;
    setHist(h => ({ past: h.past.slice(0, -1), future: [cur, ...h.future.slice(0, 59)] }));
    segsRef.current = prev;
    setSegs(prev);
    const s = serialize(prev);
    lastOut.current = s;
    onChange(s);
    return true;
  };
  const redo = () => {
    if (!hist.future.length) return false;
    const next = hist.future[0];
    const cur = segsRef.current;
    setHist(h => ({ past: [...h.past.slice(-59), cur], future: h.future.slice(1) }));
    segsRef.current = next;
    setSegs(next);
    const s = serialize(next);
    lastOut.current = s;
    onChange(s);
    return true;
  };

  const caretOrEnd = (): Caret => {
    const c = caret.current;
    if (c && segs[c.i]?.kind === 'text') return c;
    const lastTextIdx = [...segs].reverse().findIndex(s => s.kind === 'text');
    const i = lastTextIdx >= 0 ? segs.length - 1 - lastTextIdx : segs.length - 1;
    const len = ((segs[i] as { value?: string })?.value || '').length;
    return { i, start: len, end: len };
  };

  const insertAt = (i: number, start: number, end: number, markup: string, msg: string) => {
    const s = segs[i];
    const text = s?.kind === 'text' ? s.value : '';
    commitUndoable(normalize([...segs.slice(0, i), { kind: 'text', value: text.slice(0, start) }, ...parseBody(markup), { kind: 'text', value: text.slice(end) }, ...segs.slice(i + 1)]), msg);
  };

  const applyLetter = (parts: PastedLetterParts) => {
    const undoFn = onLetter!(parts);
    const filled = [parts.recipient && 'الموجَّه إليه', parts.subject && 'الموضوع', parts.greeting && 'التحية', parts.closing && 'الختام', parts.signer_name && 'الموقِّع', parts.signer_title && 'الصفة', parts.letter_date && 'التاريخ'].filter(Boolean);
    toast.success(`تم ترتيب المراسلة${filled.length ? `: ${filled.join('، ')}` : ''}`, undoFn ? { action: { label: 'تراجع', onClick: undoFn } } : undefined);
  };

  const letterParts = (markup: string) => (onLetter ? splitPastedLetter(markup, companyNames) : null);
  const hasRichStructure = (m: string) => m.split('\n').some(l => isRow(l) || l.trim() === SIGNATURES_OPEN || /^#{1,4}\s/.test(l.trim()) || /^\s*[-•*]\s+/.test(l) || /^[0-9٠-٩]{1,2}[.)]\s+/.test(l.trim()));

  const handlePasted = async (markup: string, at: Caret, alwaysInsert: boolean) => {
    const parts = letterParts(markup);
    if (parts && (parts.subject || parts.greeting || parts.recipient)) {
      if (!serialize(segs).trim()) { applyLetter(parts); return true; }
      const replace = await confirm({ title: 'لصق مراسلة كاملة', message: 'النص الملصوق مراسلة أو عرض كامل. هل تستبدل به المراسلة الحالية وتُرتَّب في الحقول، أم يُضاف في مكان المؤشر؟', confirmText: 'استبدال وترتيب', cancelText: 'إضافة في مكان المؤشر' } as any);
      if (replace) applyLetter(parts); else insertAt(at.i, at.start, at.end, markup, 'تم اللصق');
      return true;
    }
    if (alwaysInsert || hasRichStructure(markup)) {
      insertAt(at.i, at.start, at.end, markup, markup.split('\n').some(isRow) ? 'تم لصق الجدول' : 'تم اللصق');
      return true;
    }
    return false;
  };

  const pasteInto = (i: number) => (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const pastedImages = clipboardImageFiles(e.clipboardData);
    if (pastedImages.length) {
      e.preventDefault();
      void uploadImages(pastedImages, { i, start: e.currentTarget.selectionStart, end: e.currentTarget.selectionEnd });
      return;
    }
    const html = e.clipboardData.getData('text/html'), plain = e.clipboardData.getData('text/plain');
    const markup = clipboardToMarkup(html, plain) ?? (html.trim() && /<(table|h[1-6]|ul|ol|strong|b)\b/i.test(html) ? htmlToMarkup(html) : cleanPastedMarkdown(plain));
    const el = e.currentTarget, at = { i, start: el.selectionStart, end: el.selectionEnd };
    const parts = letterParts(markup);
    const hasLetter = !!(parts && (parts.subject || parts.greeting || parts.recipient));
    const hasBlocks = markup.split('\n').some(l => isRow(l) || l.trim() === SIGNATURES_OPEN);
    if (!hasLetter && !hasBlocks && markup === plain.trim()) return;
    if (!hasLetter && !hasBlocks && !plain.includes('__') && !plain.includes('```')) return;
    e.preventDefault();
    void handlePasted(markup, at, true);
  };

  const organize = () => {
    const parts = letterParts(serialize(segs));
    if (parts) applyLetter(parts); else toast.info('لم يُعثر على أجزاء مراسلة (الموجَّه إليه، الموضوع، التحية، الختام) لترتيبها');
  };
  const insertTable = () => { const at = caretOrEnd(); insertAt(at.i, at.end, at.end, '| البند | التفاصيل |\n|  |  |', 'أُدرج جدول'); };
  const insertSignatures = () => {
    const at = caretOrEnd();
    const companyLabel = companyNames[0] ? `عن ${companyNames[0]}` : 'عن الطرف الأول';
    const block = [
      SIGNATURES_OPEN,
      `**${companyLabel}**`,
      'الاسم:',
      'الصفة:',
      'التوقيع:',
      'الختم:',
      SIGNATURES_SEP,
      '**عن الطرف الثاني**',
      'الاسم:',
      'الصفة:',
      'التوقيع:',
      'الختم:',
      SIGNATURES_CLOSE,
    ].join('\n');
    insertAt(at.i, at.end, at.end, block, 'أُدرجت كتلة التوقيعات');
  };

  const moveSeg = (idx: number, dir: -1 | 1) => {
    const target = idx + dir * 2;
    const alt = idx + dir;
    const cur = [...segs];
    const swapIdx = cur[alt]?.kind === 'text' && !cur[alt].value.trim() && cur[target] ? target : alt;
    if (swapIdx < 0 || swapIdx >= cur.length) return;
    [cur[idx], cur[swapIdx]] = [cur[swapIdx], cur[idx]];
    commit(normalize(cur));
  };

  const placeImage = (url: string, at: Caret, pending = false) => {
    const cur = segsRef.current;
    const ok = cur[at.i]?.kind === 'text';
    const i = ok ? at.i : cur.length - 1;
    const text = (cur[i] as { value: string }).value;
    const pos = ok ? Math.min(at.end, text.length) : text.length;
    const next = normalize([...cur.slice(0, i), { kind: 'text', value: text.slice(0, pos) }, { kind: 'image', url, caption: '', width: 75, align: 'center', pending }, { kind: 'text', value: text.slice(pos) }, ...cur.slice(i + 1)]);
    applySegs(next, 'none');
    return { i: next.findIndex(x => x.kind === 'image' && x.url === url) + 1, start: 0, end: 0 } as Caret;
  };
  const finishImage = (localUrl: string, url: string) => {
    applySegs(segsRef.current.map(x => (x.kind === 'image' && x.url === localUrl ? { kind: 'image', url, caption: x.caption, width: x.width, align: x.align } as Seg : x)), 'push');
    URL.revokeObjectURL(localUrl);
  };
  const dropImage = (localUrl: string) => {
    applySegs(normalize(segsRef.current.filter(x => !(x.kind === 'image' && x.url === localUrl))), 'none');
    URL.revokeObjectURL(localUrl);
  };
  const uploadImages = async (files: File[], at: Caret) => {
    const imgs = files.filter(f => f.type.startsWith('image/'));
    if (!imgs.length) { toast.error('اختر ملف صورة'); return; }
    let where = at;
    const jobs = imgs.map(f => { const local = URL.createObjectURL(f); where = placeImage(local, where, true); return { f, local }; });
    setUploading(n => n + jobs.length);
    let svc: typeof import('@/services/imageUploadService') | null = null;
    let supabaseEnabled = false;
    try {
      svc = await import('@/services/imageUploadService');
      supabaseEnabled = (await svc.getImageUploadProvider()) === 'supabase_storage';
    } catch (e: any) { toast.error(e?.message || 'تعذّر تحديد خدمة رفع الصور', { duration: 9000 }); }
    for (const { f, local } of jobs) {
      try {
        if (!svc) throw new Error('تعذّر رفع الصورة');
        const name = `letter-image-${Date.now()}`;
        const url = supabaseEnabled ? await svc.uploadImage(await svc.prepareImageForUpload(f), name, 'letters') : await svc.uploadWithAutoFallback(f, name, 'letters');
        finishImage(local, url);
        toast.success('رُفعت الصورة وأُدرجت في النص');
      } catch (e: any) {
        dropImage(local);
        toast.error(`فشل رفع الصورة: ${e?.message || 'خطأ غير معروف'}`, { duration: 9000 });
      } finally { setUploading(n => n - 1); }
    }
  };
  const onPickImages = (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length) void uploadImages(files, caretOrEnd());
  };
  const patchSeg = (i: number, patch: Partial<ImageSeg>) => commit(segs.map((x, j) => (j === i && x.kind === 'image' ? { ...x, ...patch } : x)));

  const pasteButton = async () => {
    if (!window.isSecureContext || !navigator.clipboard) {
      toast.info('المتصفح يمنع زر اللصق على هذا الرابط (http). الصق مباشرة داخل الخانة: Ctrl+V، أو ضغطة مطوّلة ثم «لصق» على الهاتف', { duration: 7000 });
      return;
    }
    try {
      let html = '', plain = '';
      if (navigator.clipboard?.read) {
        for (const item of await navigator.clipboard.read()) {
          if (item.types.includes('text/html')) html = await (await item.getType('text/html')).text();
          if (item.types.includes('text/plain')) plain = await (await item.getType('text/plain')).text();
        }
      } else plain = await navigator.clipboard.readText();
      const markup = clipboardToMarkup(html, plain) ?? (html.trim() && /<(table|h[1-6]|ul|ol|strong|b)\b/i.test(html) ? htmlToMarkup(html) : cleanPastedMarkdown(plain));
      if (!markup.trim()) { toast.info('الحافظة فارغة'); return; }
      await handlePasted(markup, caretOrEnd(), true);
    } catch { toast.error('اسمح للمتصفح بالوصول إلى الحافظة، أو الصق مباشرة داخل الخانة'); }
  };

  /** تبديل الغامق/المائل بذكاء (يزيل الرموز إذا كانت موجودة بدل مضاعفتها) */
  const toggleInlineWrap = (v: string, start: number, end: number, marker: '**' | '*') => {
    const len = marker.length;
    const sel = v.slice(start, end);
    if (sel.startsWith(marker) && sel.endsWith(marker) && sel.length >= len * 2) {
      const inner = sel.slice(len, -len);
      return { next: v.slice(0, start) + inner + v.slice(end), selStart: start, selEnd: end - len * 2 };
    }
    if (v.slice(start - len, start) === marker && v.slice(end, end + len) === marker) {
      return { next: v.slice(0, start - len) + sel + v.slice(end + len), selStart: start - len, selEnd: end - len };
    }
    return { next: `${v.slice(0, start)}${marker}${sel}${marker}${v.slice(end)}`, selStart: start + len, selEnd: end + len };
  };

  type FormatKind = 'bold' | 'italic' | 'h1' | 'h2' | 'h3' | 'plain' | 'list' | 'numbered' | 'indent' | 'outdent' | 'quote';
  const format = (kind: FormatKind) => {
    if (viewMode === 'preview') setViewMode('edit');
    const at = caretOrEnd();
    const seg = segs[at.i];
    if (seg?.kind !== 'text') return;
    const v = seg.value;
    let next = v, selStart = at.start, selEnd = at.end;

    if (kind === 'bold' || kind === 'italic') {
      const res = toggleInlineWrap(v, at.start, at.end, kind === 'bold' ? '**' : '*');
      next = res.next; selStart = res.selStart; selEnd = res.selEnd;
    } else {
      const ls = v.lastIndexOf('\n', at.start - 1) + 1;
      const le = v.indexOf('\n', Math.max(at.end - (at.end > at.start ? 1 : 0), ls));
      const block = v.slice(ls, le < 0 ? v.length : le);
      const lines = block.split('\n');
      let out: string;

      if (kind === 'numbered') {
        const re = /^\s*[0-9٠-٩]+[.)-]\s+/;
        const on = lines.every(l => !l.trim() || re.test(l));
        let n = 0;
        out = lines.map(l => (!l.trim() ? l : on ? l.replace(re, '') : `${++n}. ${l.replace(/^(#{1,4}\s+|[-•*>]\s+)/, '').replace(re, '')}`)).join('\n');
      } else if (kind === 'indent') {
        out = lines.map(l => {
          if (!l.trim()) return l;
          const m = l.match(/^(\s*)([0-9٠-٩]+[.)-])\s+(.*)$/);
          if (m && m[1].length < 2) return `   - ${m[3]}`;
          return `   ${l}`;
        }).join('\n');
      } else if (kind === 'outdent') {
        out = lines.map(l => l.replace(/^ {1,3}/, '')).join('\n');
      } else if (kind === 'h1' || kind === 'h2' || kind === 'h3' || kind === 'plain') {
        const prefix = kind === 'h1' ? '# ' : kind === 'h2' ? '## ' : kind === 'h3' ? '### ' : '';
        const on = prefix && lines.every(l => !l.trim() || l.trim().startsWith(prefix));
        out = lines.map(l => {
          if (!l.trim()) return l;
          const clean = l.trim().replace(/^#{1,6}\s+/, '');
          return !prefix || on ? clean : `${prefix}${clean.replace(/\*\*/g, '')}`;
        }).join('\n');
      } else if (kind === 'quote') {
        const on = lines.every(l => !l.trim() || l.trim().startsWith('>'));
        out = lines.map(l => (!l.trim() ? l : on ? l.replace(/^\s*>\s?/, '') : `> ${l.replace(/^\s*>\s?/, '')}`)).join('\n');
      } else {
        const mark = '- ';
        const on = lines.every(l => !l.trim() || /^\s*[-•*]\s+/.test(l));
        out = lines.map(l => (!l.trim() ? l : on ? l.replace(/^(\s*)[-•*]\s+/, '$1') : `${mark}${l.replace(/^(#{1,4}\s+|[-•*>]\s+|\s*[0-9٠-٩]+[.)-]\s+)/, '')}`)).join('\n');
      }
      next = v.slice(0, ls) + out + v.slice(le < 0 ? v.length : le);
      selStart = ls; selEnd = ls + out.length;
    }
    commit(segs.map((x, j) => (j === at.i ? { kind: 'text', value: next } : x)));
    caret.current = { i: at.i, start: selStart, end: selEnd };
    requestAnimationFrame(() => { const el = els.current.get(at.i); if (el) { el.focus(); el.setSelectionRange(selStart, selEnd); } });
  };
  const keep = (e: { preventDefault: () => void }) => e.preventDefault();

  const handleShortcut = (action: 'bold' | 'italic' | 'undo' | 'redo' | 'indent' | 'outdent') => {
    if (action === 'undo') return undo();
    if (action === 'redo') return redo();
    format(action);
    return true;
  };

  /** التحديد الحالي، أو السطر الذي فيه المؤشر إن لم يُحدَّد شيء؛ wholeLines يوسّعه إلى أسطر كاملة */
  const selectionRange = (wholeLines: boolean) => {
    const c = caret.current;
    if (!c || segs[c.i]?.kind !== 'text') return null;
    const v = (segs[c.i] as { value: string }).value;
    let { start, end } = c;
    if (wholeLines || start === end) {
      start = v.lastIndexOf('\n', start - 1) + 1;
      const e = v.indexOf('\n', Math.max(end - (end > start ? 1 : 0), start));
      end = e < 0 ? v.length : e;
    }
    return v.slice(start, end).trim() ? { i: c.i, v, start, end } : null;
  };

  /** تعريف النص المحدد: نقله إلى حقل أو جعله عنواناً / عنواناً فرعياً / توقيعات / نصاً عادياً */
  const define = (role: DefinableField | BlockRole) => {
    const block = role === 'title' || role === 'heading' || role === 'subheading' || role === 'signatures' || role === 'plain';
    const r = selectionRange(block);
    if (!r) { toast.info('حدّد النص أولاً (أو ضع المؤشر في السطر) ثم اختر تعريفه'); return; }
    const sel = r.v.slice(r.start, r.end);
    const lines = sel.split('\n');
    let out: string;
    if (!block) {
      const text = lines.map(bareLine).filter(Boolean).join(' ');
      const prev = segs;
      const undoField = onDefine?.(role as DefinableField, text) || undefined;
      const before = r.v.slice(0, r.start).replace(/\n+$/, ''), after = r.v.slice(r.end).replace(/^\n+/, '');
      commit(segs.map((x, j) => (j === r.i ? { kind: 'text', value: [before, after].filter(Boolean).join(before && after ? '\n' : '') } : x)));
      toast.success(`نُقل إلى «${FIELD_LABELS[role as DefinableField]}»`, { action: { label: 'تراجع', onClick: () => { applySegs(prev, 'push'); if (typeof undoField === 'function') undoField(); } } });
      return;
    }
    if (role === 'title') out = `# ${lines.map(bareLine).filter(Boolean).join(' ')}`;
    else if (role === 'heading') out = lines.filter(l => l.trim()).map(l => `## ${bareLine(l)}`).join('\n');
    else if (role === 'subheading') out = lines.filter(l => l.trim()).map(l => `### ${bareLine(l)}`).join('\n');
    else if (role === 'signatures') {
      const groups = signatureGroups(lines);
      if (!groups.length) { toast.info('حدّد أسطر التوقيعات (عنوان كل طرف ثم الاسم والتوقيع…)'); return; }
      out = signatureBlock(groups);
    } else out = lines.filter(l => ![SIGNATURES_OPEN, SIGNATURES_CLOSE, SIGNATURES_SEP].includes(l.trim())).map(l => (l.trim() ? bareLine(l) : l)).join('\n');
    const next = r.v.slice(0, r.start) + out + r.v.slice(r.end);
    const parsed = normalize([...segs.slice(0, r.i), ...parseBody(next), ...segs.slice(r.i + 1)]);
    commitUndoable(parsed, `عُرِّف التحديد: ${BLOCK_LABELS[role as BlockRole]}`);
  };

  const copyAll = async () => {
    const text = serialize(segs);
    if (!text.trim()) { toast.info('لا يوجد نص لنسخه'); return; }
    const html = `<div dir="rtl">${renderMarkup(text)}</div>`;
    try {
      if (window.isSecureContext && typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
        await navigator.clipboard.write([new ClipboardItem({ 'text/plain': new Blob([text], { type: 'text/plain' }), 'text/html': new Blob([html], { type: 'text/html' }) })]);
        toast.success('نُسخ النص'); return;
      }
    } catch { /* ننتقل للطريقة البديلة */ }
    const onCopy = (e: globalThis.ClipboardEvent) => { e.preventDefault(); e.clipboardData?.setData('text/plain', text); e.clipboardData?.setData('text/html', html); };
    const ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;';
    document.body.appendChild(ta); ta.select();
    document.addEventListener('copy', onCopy);
    let ok: boolean;
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    document.removeEventListener('copy', onCopy); ta.remove();
    if (ok) toast.success('نُسخ النص'); else toast.error('تعذّر النسخ — حدّد النص وانسخه يدوياً');
  };

  const clearAll = () => {
    if (!serialize(segs).trim()) return;
    commitUndoable(normalize([{ kind: 'text', value: '' }]), 'مُسح النص');
  };

  const snippets = useMemo(() => buildEditorSnippets(companyNames[0] || 'الشركة'), [companyNames]);
  const serialized = useMemo(() => serialize(segs), [segs]);
  const previewHtml = useMemo(
    () => (viewMode === 'preview' ? renderMarkup(serialized, typeof window !== 'undefined' ? window.location.origin : '', { companyName: companyNames[0] }) : ''),
    [viewMode, serialized, companyNames],
  );
  const stats = useMemo(() => {
    const words = serialized.replace(/\|/g, ' ').trim().split(/\s+/).filter(Boolean).length;
    const tables = segs.filter(s => s.kind === 'table').length;
    const sigBlocks = segs.filter(s => s.kind === 'signatures').length;
    const images = segs.filter(s => s.kind === 'image').length;
    return { words, tables, sigBlocks, images };
  }, [serialized, segs]);

  const tool = 'h-9 bg-background px-2.5';
  return (
    <div className="overflow-hidden rounded-xl border-2 border-border bg-background shadow-sm transition-colors focus-within:border-primary/60">
      <div className="sticky top-0 z-10 space-y-1.5 border-b border-border bg-muted/60 px-2 py-1.5 backdrop-blur">
        <div className="flex flex-wrap items-center gap-1.5">
          <Button type="button" size="sm" variant="outline" className={tool} disabled={!hist.past.length} onMouseDown={keep} onClick={() => undo()} title="تراجع (Ctrl+Z)" aria-label="تراجع"><Undo2 className="h-4 w-4" /></Button>
          <Button type="button" size="sm" variant="outline" className={tool} disabled={!hist.future.length} onMouseDown={keep} onClick={() => redo()} title="إعادة (Ctrl+Y)" aria-label="إعادة"><Redo2 className="h-4 w-4" /></Button>
          <span className="mx-0.5 h-6 w-px bg-border" aria-hidden="true" />
          <DropdownMenu dir="rtl">
            <DropdownMenuTrigger asChild>
              <Button type="button" size="sm" variant="outline" className={tool} onMouseDown={keep} title="مستوى العنوان (# / ## / ###)"><Heading className="h-4 w-4" /><span className="hidden sm:inline">عنوان</span><ChevronDown className="h-3 w-3 opacity-60" /></Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-56 text-right" onCloseAutoFocus={e => e.preventDefault()}>
              <DropdownMenuItem onSelect={() => format('h1')}><span className="font-extrabold">عنوان المستند (#)</span></DropdownMenuItem>
              <DropdownMenuItem onSelect={() => format('h2')}><span className="font-bold">قسم رئيسي (##)</span></DropdownMenuItem>
              <DropdownMenuItem onSelect={() => format('h3')}><span className="font-semibold">عنوان فرعي (###)</span></DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => format('plain')}>فقرة عادية</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button type="button" size="sm" variant="outline" className={tool} onMouseDown={keep} onClick={() => format('bold')} title="غامق (Ctrl+B)" aria-label="غامق"><Bold className="h-4 w-4" /></Button>
          <Button type="button" size="sm" variant="outline" className={tool} onMouseDown={keep} onClick={() => format('italic')} title="مائل (Ctrl+I)" aria-label="مائل"><Italic className="h-4 w-4" /></Button>
          <Button type="button" size="sm" variant="outline" className={tool} onMouseDown={keep} onClick={() => format('list')} title="قائمة نقاط (-)"><List className="h-4 w-4" /><span className="hidden sm:inline">قائمة</span></Button>
          <Button type="button" size="sm" variant="outline" className={tool} onMouseDown={keep} onClick={() => format('numbered')} title="ترقيم تلقائي 1. 2. 3."><ListOrdered className="h-4 w-4" /><span className="hidden sm:inline">ترقيم</span></Button>
          <Button type="button" size="sm" variant="outline" className={tool} onMouseDown={keep} onClick={() => format('indent')} title="تداخل القائمة الفرعية (Tab)" aria-label="مسافة بادئة"><IndentIncrease className="h-4 w-4" /></Button>
          <Button type="button" size="sm" variant="outline" className={tool} onMouseDown={keep} onClick={() => format('outdent')} title="تقليل التداخل (Shift+Tab)" aria-label="إنقاص المسافة البادئة"><IndentDecrease className="h-4 w-4" /></Button>
          <Button type="button" size="sm" variant="outline" className={tool} onMouseDown={keep} onClick={() => format('quote')} title="ملاحظة / تنبيه جانبي (>)" aria-label="ملاحظة"><Quote className="h-4 w-4" /></Button>
          <DropdownMenu dir="rtl">
            <DropdownMenuTrigger asChild>
              <Button type="button" size="sm" variant="outline" className={tool} onMouseDown={keep} title="حدّد نصاً ثم عرّفه: انقله إلى حقل (الموضوع، الموجَّه إليه…) أو اجعله عنواناً أو توقيعات"><Tags className="h-4 w-4" /><span className="hidden md:inline">تعريف التحديد</span></Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-64 text-right" onCloseAutoFocus={e => e.preventDefault()}>
              {onDefine && <>
                <DropdownMenuLabel className="text-xs text-muted-foreground">نقل إلى حقل في المراسلة</DropdownMenuLabel>
                {(Object.keys(FIELD_LABELS) as DefinableField[]).map(f => <DropdownMenuItem key={f} onSelect={() => define(f)}>{FIELD_LABELS[f]}</DropdownMenuItem>)}
                <DropdownMenuSeparator />
              </>}
              <DropdownMenuLabel className="text-xs text-muted-foreground">تنسيق داخل النص</DropdownMenuLabel>
              {(Object.keys(BLOCK_LABELS) as BlockRole[]).map(b => <DropdownMenuItem key={b} onSelect={() => define(b)}>{BLOCK_LABELS[b]}</DropdownMenuItem>)}
            </DropdownMenuContent>
          </DropdownMenu>
          <div className="ms-auto inline-flex rounded-lg border border-border bg-background p-0.5 text-xs">
            <button type="button" onClick={() => setViewMode('edit')} aria-pressed={viewMode === 'edit'}
              className={cn('inline-flex h-8 cursor-pointer items-center gap-1 rounded-md px-2.5 font-medium transition-colors', viewMode === 'edit' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground')}><Pencil className="h-3.5 w-3.5" />تحرير</button>
            <button type="button" onClick={() => setViewMode('preview')} aria-pressed={viewMode === 'preview'}
              className={cn('inline-flex h-8 cursor-pointer items-center gap-1 rounded-md px-2.5 font-medium transition-colors', viewMode === 'preview' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground')}><Eye className="h-3.5 w-3.5" />معاينة منسّقة</button>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Button type="button" size="sm" variant="outline" className={tool} onMouseDown={keep} onClick={insertTable}><Table2 className="h-4 w-4" />جدول</Button>
          <Button type="button" size="sm" variant="outline" className={tool} onMouseDown={keep} onClick={insertSignatures} title="إدراج كتلة اعتماد وتوقيع للطرفين جنباً إلى جنب"><PenTool className="h-4 w-4" />توقيعات</Button>
          <input ref={fileInput} type="file" accept="image/*" multiple className="hidden" aria-label="صورة داخل المراسلة" onChange={onPickImages} />
          <Button type="button" size="sm" variant="outline" className={tool} onMouseDown={keep} disabled={uploading > 0} onClick={() => fileInput.current?.click()} title="إدراج صورة في مكان المؤشر بين النصوص (أو الصق صورة داخل النص)">{uploading > 0 ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />}صورة</Button>
          <DropdownMenu dir="rtl">
            <DropdownMenuTrigger asChild>
              <Button type="button" size="sm" variant="outline" className={tool} onMouseDown={keep} title="إدراج قوالب جاهزة لبنود التكاليف والملاحظات والتعاون"><FilePlus2 className="h-4 w-4" />إدراج قالب<ChevronDown className="h-3 w-3 opacity-60" /></Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-72 text-right" onCloseAutoFocus={e => e.preventDefault()}>
              <DropdownMenuLabel className="text-xs text-muted-foreground">عناصر العروض والاتفاقيات</DropdownMenuLabel>
              {snippets.map(sn => (
                <DropdownMenuItem key={sn.id} onSelect={() => { const at = caretOrEnd(); insertAt(at.i, at.end, at.end, sn.markup, `أُدرج: ${sn.label}`); }} className="flex-col items-start gap-0.5">
                  <span className="font-semibold">{sn.label}</span>
                  <span className="text-xs text-muted-foreground">{sn.description}</span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <span className="mx-0.5 h-6 w-px bg-border" aria-hidden="true" />
          <Button type="button" size="sm" variant="outline" className={tool} onClick={pasteButton}><ClipboardPaste className="h-4 w-4" />لصق</Button>
          {onLetter && <Button type="button" size="sm" variant="outline" className={tool} title="يوزّع الموجَّه إليه والموضوع والتحية والختام والتوقيعات تلقائياً" onClick={organize}><Wand2 className="h-4 w-4" />تنظيم</Button>}
          <span className="mx-0.5 h-6 w-px bg-border" aria-hidden="true" />
          <Button type="button" size="sm" variant="outline" className={tool} onClick={copyAll} title="نسخ النص كاملاً (مع الجداول)"><Copy className="h-4 w-4" /><span className="hidden sm:inline">نسخ</span></Button>
          <Button type="button" size="sm" variant="outline" className={cn(tool, 'text-destructive hover:bg-destructive/10 hover:text-destructive')} onClick={clearAll} title="مسح النص كاملاً (يمكن التراجع)"><Eraser className="h-4 w-4" /><span className="hidden sm:inline">مسح</span></Button>
        </div>
      </div>

      {viewMode === 'preview' ? (
        <div dir="rtl" className="min-h-[16rem] space-y-2 p-4 text-right text-sm leading-7 [&_blockquote]:my-2 [&_blockquote]:border-r-4 [&_blockquote]:border-primary [&_blockquote]:bg-primary/5 [&_blockquote]:px-3 [&_blockquote]:py-2 [&_h2.doc-title]:mb-3 [&_h2.doc-title]:text-center [&_h2.doc-title]:text-lg [&_h2.doc-title]:font-extrabold [&_h3]:mt-4 [&_h3]:border-r-4 [&_h3]:border-primary [&_h3]:pr-2.5 [&_h3]:text-base [&_h3]:font-bold [&_h4]:mt-3 [&_h4]:border-r-2 [&_h4]:border-primary/60 [&_h4]:pr-2 [&_h4]:font-bold [&_ol]:list-decimal [&_ol]:space-y-1 [&_ol]:pr-5 [&_p.callout-total]:my-2 [&_p.callout-total]:border-r-4 [&_p.callout-total]:border-primary [&_p.callout-total]:bg-primary/10 [&_p.callout-total]:px-3 [&_p.callout-total]:py-1.5 [&_p.callout-total]:font-bold [&_p.item-head]:mt-3 [&_p.item-head]:font-bold [&_p.meta-badge]:inline-block [&_p.meta-badge]:rounded [&_p.meta-badge]:border [&_p.meta-badge]:border-primary/30 [&_p.meta-badge]:bg-primary/10 [&_p.meta-badge]:px-2.5 [&_p.meta-badge]:py-0.5 [&_p.meta-badge]:font-semibold [&_table]:my-2 [&_table]:w-full [&_table]:border-collapse [&_td]:border [&_td]:border-border [&_td]:p-1.5 [&_th]:border [&_th]:border-border [&_th]:bg-primary/10 [&_th]:p-1.5 [&_th]:font-bold [&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pr-5 [&_ul.sub-list]:pr-9 [&_ul.sub-list]:list-[circle] [&_.sigs]:mt-4 [&_.sigs]:grid [&_.sigs]:grid-cols-1 [&_.sigs]:gap-3 sm:[&_.sigs]:grid-cols-2 [&_.sig-col]:rounded-lg [&_.sig-col]:border-t-2 [&_.sig-col]:border-primary [&_.sig-col]:bg-primary/5 [&_.sig-col]:p-3 [&_.sig-head]:text-center [&_.sig-head]:font-bold [&_.sig-field]:mt-2 [&_.sig-field]:flex [&_.sig-field]:gap-2 [&_.sig-val]:flex-1 [&_.sig-val]:border-b [&_.sig-val]:border-dotted [&_.sig-val]:border-muted-foreground"
          style={{ fontFamily: font }}>
          {previewHtml ? <div dangerouslySetInnerHTML={{ __html: previewHtml }} />
            : <p className="py-12 text-center text-muted-foreground">لا يوجد نص للمعاينة بعد — اكتب النص أو الصق من الحافظة.</p>}
        </div>
      ) : (
        <div className="space-y-1 p-1.5">
          {segs.map((s, i) => {
            const firstSeg = segs[0], lastSeg = segs[segs.length - 1];
            const canUp = i > 1 || (i === 1 && firstSeg?.kind === 'text' && !!firstSeg.value.trim());
            const canDown = i < segs.length - 2 || (i === segs.length - 2 && lastSeg?.kind === 'text' && !!lastSeg.value.trim());
            if (s.kind === 'text') {
              return (
                <AutoTextarea key={i} value={s.value} font={font} onPaste={pasteInto(i)} onSelect={(start, end) => { caret.current = { i, start, end }; }}
                  onShortcut={(action, el) => { caret.current = { i, start: el.selectionStart, end: el.selectionEnd }; return handleShortcut(action); }}
                  inputRef={el => { if (el) els.current.set(i, el); else els.current.delete(i); }}
                  onChange={v => commit(segs.map((x, j) => (j === i ? { kind: 'text', value: v } : x)), true)}
                  placeholder={i === 0 ? 'اكتب تفاصيل المراسلة أو العرض هنا… أو الصق نصاً منسقاً من ChatGPT أو Word' : i === segs.length - 1 ? 'تابع الكتابة هنا…' : ''}
                  className={cn(i === 0 && segs.length === 1 && 'min-h-[16rem]', segs.length > 1 && !s.value && 'py-1 leading-6')} />
              );
            }
            if (s.kind === 'image') {
              return (
                <ImageBlock key={i} img={s}
                  onMoveUp={canUp ? () => moveSeg(i, -1) : undefined}
                  onMoveDown={canDown ? () => moveSeg(i, 1) : undefined}
                  onChange={patch => patchSeg(i, patch)}
                  onRemove={() => commitUndoable(normalize(segs.filter((_, j) => j !== i)), 'حُذفت الصورة')} />
              );
            }
            if (s.kind === 'signatures') {
              return (
                <SignaturesBlock key={i} parties={s.parties}
                  onMoveUp={canUp ? () => moveSeg(i, -1) : undefined}
                  onMoveDown={canDown ? () => moveSeg(i, 1) : undefined}
                  onChange={parties => commit(segs.map((x, j) => (j === i ? { kind: 'signatures', parties } : x)))}
                  onRemove={() => commitUndoable(normalize(segs.filter((_, j) => j !== i)), 'حُذفت كتلة التوقيعات')} />
              );
            }
            return (
              <TableBlock key={i} rows={s.rows}
                onMoveUp={canUp ? () => moveSeg(i, -1) : undefined}
                onMoveDown={canDown ? () => moveSeg(i, 1) : undefined}
                onChange={rows => commit(segs.map((x, j) => (j === i ? { kind: 'table', rows } : x)))}
                onRemove={() => commitUndoable(normalize(segs.filter((_, j) => j !== i)), 'حُذف الجدول')} />
            );
          })}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-muted/30 px-3 py-1.5 text-xs text-muted-foreground">
        <div className="flex flex-wrap items-center gap-3 tabular-nums">
          <span>{stats.words} كلمة</span>
          {stats.tables > 0 && <span>{stats.tables} جدول</span>}
          {stats.sigBlocks > 0 && <span>{stats.sigBlocks} كتلة توقيعات</span>}
          {stats.images > 0 && <span>{stats.images} صورة</span>}
        </div>
        <span className="hidden md:inline">Ctrl+B غامق · Ctrl+I مائل · Tab تداخل القائمة · Ctrl+Z تراجع</span>
      </div>
    </div>
  );
}
