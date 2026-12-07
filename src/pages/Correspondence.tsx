import { usePersistedState } from '@/hooks/usePersistedState';
import { useDraftBackup } from '@/hooks/useDraftBackup';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Skeleton } from '@/components/ui/skeleton';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { useSystemDialog } from '@/contexts/SystemDialogContext';
import { ArrowLeft, ArrowRight, Archive, ArchiveRestore, Briefcase, Building2, CalendarDays, Check, ChevronDown, Copy, FileSignature, FileText, FilePlus2, Image as ImageIcon, LayoutTemplate, Loader2, Mail, Pencil, Printer, Save, Search, Upload, X } from 'lucide-react';
import { preparePrintWindow, writePrintWindow } from '@/utils/printWindowHelper';
import { LetterPreview, MODE_HINT, PrintMenu } from '@/components/correspondence/LetterParts';
import { LetterBodyEditor } from '@/components/correspondence/LetterBodyEditor';
import { ContractLetterDialog } from '@/components/correspondence/ContractLetterDialog';
import { contractToLetter } from '@/services/contractLetters';
import {
  LETTER_FONTS, NUMBER_FONTS, PRINT_MODE_LABELS, archiveLetter, detectLetterCategory, displayReference, hasNoReference, hasSignaturesBlock, isContractBody, isProposalBody, newNoReference, letterheadCompaniesQuery, loadLetters, nextReference, normalizeDateOrder, normalizeDatePosition, renderLetterHtml, saveCompany, saveLetter, templatePreviewSvg,
  type RenderOptions,
  type Letter, type LetterCategory, type LetterDateOrder, type LetterDatePosition, type LetterheadCompany, type LetterPrintMode,
} from '@/services/correspondence';
import { CATEGORY_LABELS, PROPOSAL_STARTERS, SECTION_TABS, type CorrespondenceSectionFilter, type ProposalStarter } from '@/services/proposalTemplates';
import { CLASSIC_TEMPLATE, DEFAULT_SECONDARY, isClassicTemplate, LETTERHEAD_TEMPLATES, normalizeTemplateColor } from '@/services/letterheadTemplates';

/** المراسلات: صفحات متعددة عند امتلاء الصفحة + جداول + ترقيم الصفحات في الأسفل */
const LETTER_LAYOUT: RenderOptions = { paginate: true, markup: true, alwaysPageNumbers: true };

const today = () => new Date().toISOString().slice(0, 10);
const withLetterPrintOverrides = (letter: Letter, opts: { noStamp?: boolean; noSignature?: boolean }): Letter => ({
  ...letter,
  ...(opts.noStamp ? { with_stamp: false } : {}),
  ...(opts.noSignature ? { with_signature: false } : {}),
});

const emptyLetter = (c?: LetterheadCompany | null, letters: Letter[] = []): Letter => ({
  company_id: c?.id || '', reference_number: c ? nextReference(c.reference_prefix, letters.filter(l => l.company_id === c.id)) : '',
  letter_date: today(), recipient: '', greeting: 'تحية طيبة، وبعد،', subject: '', body: '',
  closing: 'وتفضلوا بقبول فائق الاحترام والتقدير.', signer_name: c?.signer_name || '', signer_title: c?.signer_title || '',
  with_stamp: true, with_signature: true,
});

function CompanyLogo({ company, compact = false }: { company: LetterheadCompany; compact?: boolean }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const showLogo = company.logo_url && failedUrl !== company.logo_url;
  return (
    <span className={cn('flex shrink-0 items-center justify-center overflow-hidden', compact ? 'h-12 w-12 rounded-xl border border-border/60 bg-white p-1.5' : 'h-36 w-full bg-white p-7 sm:h-44 sm:p-9')}>
      {showLogo ? <img src={company.logo_url!} alt={`شعار ${company.name}`} className="h-full w-full object-contain motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:scale-105" onError={() => setFailedUrl(company.logo_url!)} />
        : <Building2 aria-hidden="true" className={cn('text-amber-700', compact ? 'h-6 w-6' : 'h-14 w-14')} />}
    </span>
  );
}

/** صورة قابلة للرفع (شعار / ختم / توقيع) */
function ImageSlot({ label, url, hint, onChange, onUploading, folder, name }: { label: string; url?: string | null; hint: string; onChange: (u: string | null) => void; onUploading: (delta: number) => void; folder: string; name: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const upload = async (f?: File) => {
    if (!f) return;
    setBusy(true);
    onUploading(1);
    try {
      const { uploadImageWithFallback } = await import('@/services/imageUploadService');
      onChange(await uploadImageWithFallback(f, name, folder));
      toast.success(`تم رفع ${label}`);
    } catch (e: any) { toast.error(e.message || `فشل رفع ${label}`); } finally { setBusy(false); onUploading(-1); if (ref.current) ref.current.value = ''; }
  };
  return (
    <div className="space-y-1.5">
      <div className="text-sm font-medium">{label}</div>
      <div className="flex h-20 w-full items-center justify-center overflow-hidden rounded-lg border border-dashed border-border bg-[repeating-conic-gradient(#f3f3f3_0_25%,#fff_0_50%)] bg-[length:16px_16px]">
        {url ? <img src={url} alt={label} className="max-h-full max-w-full object-contain" /> : <span className="px-2 text-center text-xs text-muted-foreground">{hint}</span>}
      </div>
      <input ref={ref} type="file" accept="image/*" className="hidden" onChange={e => upload(e.target.files?.[0])} />
      <div className="flex gap-1">
        <Button type="button" variant="outline" size="sm" className="h-9 flex-1" aria-label={`رفع ${label}`} disabled={busy} onClick={() => ref.current?.click()}>{busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}{url ? 'استبدال' : 'رفع'}</Button>
        {url && <Button type="button" variant="ghost" size="sm" className="h-9" aria-label={`إزالة ${label}`} disabled={busy} onClick={() => onChange(null)}><X className="h-3.5 w-3.5" /></Button>}
      </div>
    </div>
  );
}

/** أمثلة مراسلات عشوائية لمعاينة القالب ببيانات الشركة الحقيقية */
const SAMPLE_LETTERS: Pick<Letter, 'recipient' | 'greeting' | 'subject' | 'body' | 'closing'>[] = [
  { recipient: 'السادة / بلدية طرابلس المركز المحترمين', greeting: 'تحية طيبة وبعد،', subject: 'طلب إذن تركيب لوحة إعلانية', body: 'بالإشارة إلى العقد المبرم معكم بشأن الانتفاع بعدد (5) مواقع إعلانية، نتقدم إليكم بطلب الموافقة والإذن بتركيب لوحة إعلانية بالموقع الكائن بجانب الطريق السريع، بمقاس (4×12 متر).\n\nويأتي هذا الطلب في إطار استكمال أعمال تجهيز واستغلال المواقع الإعلانية المشمولة بالعقد، وبما يتوافق مع الاشتراطات الفنية والتنظيمية المعمول بها لدى البلدية.', closing: 'وتفضلوا بقبول فائق الاحترام والتقدير.' },
  { recipient: 'السيد / مدير إدارة التسويق المحترم', greeting: 'تحية طيبة وبعد،', subject: 'عرض أسعار حملة إعلانية', body: 'يسرّنا أن نقدّم لكم عرض أسعار لحملة إعلانية لمدة ثلاثة أشهر على شبكة لوحاتنا في المواقع الرئيسية بالمدينة، ويشمل العرض الطباعة والتركيب والصيانة الدورية طوال مدة الحملة.\n\nونأمل أن ينال العرض رضاكم، ونحن على استعداد لأي استفسار أو تعديل يتناسب مع احتياجاتكم.', closing: 'مع خالص التحية والتقدير.' },
  { recipient: 'السادة / شركة النور للتجارة المحترمين', greeting: 'تحية طيبة وبعد،', subject: 'إشعار انتهاء مدة العقد', body: 'نحيطكم علماً بأن مدة العقد رقم (27) الخاص بحجز اللوحات الإعلانية ستنتهي بتاريخ نهاية الشهر الجاري، ونرجو التكرم بإفادتنا برغبتكم في التجديد قبل هذا التاريخ لضمان استمرار الحجز.\n\nوفي حال عدم التجديد سيتم إتاحة المواقع للحجز اعتباراً من اليوم التالي لانتهاء العقد.', closing: 'شاكرين لكم حسن تعاونكم.' },
];

function TemplatePicker({ company, selected, onChange }: { company: Partial<LetterheadCompany>; selected: string; onChange: (id: string) => void }) {
  const thumbnails = useMemo(() => LETTERHEAD_TEMPLATES.map(template => ({
    ...template,
    svg: templatePreviewSvg(template.id, company.brand_color || '#D4A72C', company.secondary_color),
  })), [company.brand_color, company.secondary_color]);
  return (
    <div className="grid max-h-[28rem] grid-cols-2 gap-2.5 overflow-y-auto p-1 sm:grid-cols-3 2xl:grid-cols-4">
      {thumbnails.map(template => (
        <button key={template.id} type="button" title={template.description} aria-pressed={selected === template.id} onClick={() => onChange(template.id)}
          className={cn('group relative min-w-0 rounded-xl border px-2 pb-2.5 pt-3 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', selected === template.id ? 'border-primary bg-primary/10' : 'border-border bg-muted/25 hover:border-primary/60 hover:bg-primary/5')}>
          {selected === template.id && <span className="absolute start-2 top-2 z-10 grid size-5 place-items-center rounded-full bg-primary text-primary-foreground"><Check className="size-3" /></span>}
          <div aria-hidden="true" className="relative mx-auto aspect-[210/297] w-full max-w-28 overflow-hidden rounded-sm bg-white ring-1 ring-black/10">
            <div className="absolute inset-0 [&>svg]:h-full [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: template.svg }} />
            <div className="absolute start-[8%] end-[8%] top-[24%] space-y-[5%]">
              <div className="h-1 w-3/5 rounded-sm bg-neutral-300" />
              <div className="h-[3px] w-4/5 rounded-sm bg-neutral-200" />
              <div className="h-1.5 w-full rounded-sm" style={{ backgroundColor: normalizeTemplateColor(company.brand_color) + '26' }} />
              {[100, 94, 98, 68].map(width => <div key={width} className="h-px bg-neutral-200" style={{ width: `${width}%` }} />)}
            </div>
          </div>
          <span className="mt-2 block text-xs font-semibold leading-5">{template.name}</span>
        </button>
      ))}
    </div>
  );
}

function TemplatePreview({ company, selected }: { company: Partial<LetterheadCompany>; selected: string }) {
  const [sample, setSample] = useState(0);
  const html = useMemo(() => {
    const full: LetterheadCompany = {
      ...company, id: company.id || 'preview', name: company.name?.trim() || 'اسم الشركة',
      addresses: company.addresses || [], phones: company.phones || [],
      brand_color: normalizeTemplateColor(company.brand_color), font_family: company.font_family || 'Tajawal',
      reference_prefix: company.reference_prefix || '', show_watermark: company.show_watermark !== false,
      is_default: !!company.is_default, template: selected,
      date_position: normalizeDatePosition(company.date_position),
      date_order: normalizeDateOrder(company.date_order),
    };
    const date = today();
    const letter: Letter = { company_id: full.id, reference_number: `${full.reference_prefix || 'F'}-${date.slice(0, 4)}-014`, letter_date: date, signer_name: full.signer_name || 'اسم الموقّع', signer_title: full.signer_title || 'المدير العام', ...SAMPLE_LETTERS[sample] };
    return renderLetterHtml(full, letter, window.location.origin, { ...LETTER_LAYOUT, mode: 'full' });
  }, [company, selected, sample]);
  const template = LETTERHEAD_TEMPLATES.find(t => t.id === selected);
  return (
    <aside id="letter-template-preview" aria-label="معاينة قالب المراسلة" className="min-w-0 scroll-mt-4 self-start overflow-hidden rounded-2xl border border-border bg-muted/30 lg:sticky lg:top-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-card px-4 py-3">
        <div><h3 className="text-sm font-bold">معاينة المراسلة</h3><p className="mt-1 text-xs text-muted-foreground">{template?.name} · A4</p></div>
        <Button type="button" variant="outline" size="sm" onClick={() => setSample(i => (i + 1) % SAMPLE_LETTERS.length)}>مثال آخر</Button>
      </div>
      <div className="mx-auto max-w-lg p-3"><LetterPreview html={html} /></div>
    </aside>
  );
}

function CompanyEditor({ company, initialTab, onSaved, onCancel }: { company: Partial<LetterheadCompany>; initialTab?: 'assets'; onSaved: (c: LetterheadCompany) => void; onCancel: () => void }) {
  const [c, setC] = useState<Partial<LetterheadCompany>>({ addresses: [], phones: [], brand_color: '#D4A72C', font_family: 'Tajawal', reference_prefix: '', show_watermark: true, show_company_name: true, date_position: 'header', date_order: 'dmy', ...company });
  const [tab, setTab] = useState<string>(initialTab || (company.id ? 'template' : 'company'));
  const [busy, setBusy] = useState(false);
  const [uploads, setUploads] = useState(0);
  const selected = isClassicTemplate(c.template) ? CLASSIC_TEMPLATE : c.template!;
  const loading = busy || uploads > 0;
  const onUploading = (count: number) => setUploads(total => total + count);
  const set = (patch: Partial<LetterheadCompany>) => setC(p => ({ ...p, ...patch }));
  const slug = (c.name || 'company').replace(/\s+/g, '-');
  const save = async () => {
    if (loading) return;
    if (!c.name?.trim()) { setTab('company'); toast.error('اسم الشركة مطلوب'); return; }
    setBusy(true);
    try {
      const saved = await saveCompany({
        ...c, name: c.name.trim(), template: selected,
        brand_color: normalizeTemplateColor(c.brand_color),
        secondary_color: c.secondary_color ? normalizeTemplateColor(c.secondary_color, DEFAULT_SECONDARY) : null,
        addresses: (c.addresses || []).map(value => value.trim()).filter(Boolean),
        phones: (c.phones || []).map(value => value.trim()).filter(Boolean),
        date_position: normalizeDatePosition(c.date_position),
        date_order: normalizeDateOrder(c.date_order),
      });
      if (saved._warning) toast.warning(saved._warning, { duration: 9000 });
      else toast.success('تم حفظ قالب المراسلة وبيانات الشركة');
      onSaved(saved);
    } catch (e: any) { toast.error(e.message); } finally { setBusy(false); }
  };
  const lines = (v: string[] | undefined) => (v || []).join('\n');
  return (
    <section aria-labelledby="company-editor-title" className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card p-4 sm:p-5">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><LayoutTemplate className="size-5" /></span>
          <div className="min-w-0">
            <h1 id="company-editor-title" className="text-lg font-bold sm:text-xl">{company.id ? 'تعديل قالب المراسلة' : 'إضافة شركة'}</h1>
            {company.name && <p className="mt-1 break-words text-sm text-muted-foreground">{company.name}</p>}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="ghost" className="lg:hidden" onClick={() => document.getElementById('letter-template-preview')?.scrollIntoView({ block: 'start' })}>المعاينة</Button>
          <Button type="button" variant="outline" onClick={onCancel} disabled={loading}>إلغاء</Button>
          <Button type="button" onClick={save} disabled={loading}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}حفظ التعديلات</Button>
        </div>
      </header>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <Tabs dir="rtl" value={tab} onValueChange={setTab} className="min-w-0 rounded-2xl border border-border bg-card">
          <TabsList aria-label="إعدادات قالب المراسلة" className="grid h-auto w-full grid-cols-3 gap-1 rounded-none rounded-t-2xl border-b border-border bg-muted/40 p-2">
            <TabsTrigger value="template" className="h-10 gap-1.5 px-1"><LayoutTemplate className="hidden size-4 sm:block" />القالب والتنسيق</TabsTrigger>
            <TabsTrigger value="company" className="h-10 gap-1.5 px-1"><Building2 className="hidden size-4 sm:block" />بيانات الشركة</TabsTrigger>
            <TabsTrigger value="assets" className="h-10 gap-1.5 px-1"><ImageIcon className="hidden size-4 sm:block" />الشعار والتوقيع</TabsTrigger>
          </TabsList>
          <TabsContent value="company" className="mt-0 space-y-4 p-4 sm:p-5">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-sm">اسم الشركة<Input value={c.name || ''} onChange={e => set({ name: e.target.value })} /></label>
              <label className="space-y-1 text-sm">الاسم بالإنجليزية<Input dir="ltr" value={c.name_en || ''} onChange={e => set({ name_en: e.target.value })} /></label>
              <div className="space-y-1 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2"><label htmlFor="letter-company-register">رقم السجل التجاري</label><label className="flex items-center gap-1.5 text-xs text-muted-foreground"><Switch checked={c.show_register !== false} onCheckedChange={v => set({ show_register: v })} />إظهار السجل</label></div>
                <Input id="letter-company-register" dir="ltr" value={c.commercial_register || ''} onChange={e => set({ commercial_register: e.target.value })} />
              </div>
              <div className="space-y-1 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2"><label htmlFor="letter-company-license">رقم الترخيص</label><label className="flex items-center gap-1.5 text-xs text-muted-foreground"><Switch checked={c.show_license !== false} onCheckedChange={v => set({ show_license: v })} />إظهار الترخيص</label></div>
                <Input id="letter-company-license" dir="ltr" value={c.license_number || ''} onChange={e => set({ license_number: e.target.value })} />
              </div>
              <label className="space-y-1 text-sm">بادئة الرقم الإشاري (مثل F)<Input dir="ltr" value={c.reference_prefix || ''} onChange={e => set({ reference_prefix: e.target.value })} /></label>
              <label className="space-y-1 text-sm">البريد الإلكتروني<Input dir="ltr" value={c.email || ''} onChange={e => set({ email: e.target.value })} /></label>
              <label className="space-y-1 text-sm">العناوين (سطر لكل عنوان)<Textarea rows={2} value={lines(c.addresses)} onChange={e => set({ addresses: e.target.value.split('\n') })} /></label>
              <label className="space-y-1 text-sm">الهواتف (سطر لكل رقم)<Textarea dir="ltr" rows={2} value={lines(c.phones)} onChange={e => set({ phones: e.target.value.split('\n') })} /></label>
            </div>
            <label className="flex items-center gap-2 rounded-lg bg-muted/40 p-3 text-sm"><Switch checked={!!c.is_default} onCheckedChange={v => set({ is_default: v })} />الشركة الافتراضية</label>
          </TabsContent>
          <TabsContent value="template" className="mt-0 space-y-4 p-4 sm:p-5">
            <div className="grid gap-3 rounded-xl border border-border bg-muted/20 p-3 sm:grid-cols-2">
              <div className="space-y-1 text-sm">
                <label htmlFor="letter-brand-color">اللون الرسمي</label>
                <div className="flex gap-2">
                  <input type="color" aria-label="اختيار اللون الرسمي" value={normalizeTemplateColor(c.brand_color)} onChange={e => set({ brand_color: e.target.value })} className="h-10 w-10 shrink-0 cursor-pointer rounded border border-border bg-transparent" />
                  <Input id="letter-brand-color" dir="ltr" className="min-w-0" value={c.brand_color || ''} onChange={e => set({ brand_color: e.target.value })} />
                </div>
              </div>
              <div className="space-y-1 text-sm">
                <label htmlFor="letter-secondary-color">اللون الثاني</label>
                <div className="flex gap-2">
                  <input type="color" aria-label="اختيار اللون الثاني" value={normalizeTemplateColor(c.secondary_color, DEFAULT_SECONDARY)} onChange={e => set({ secondary_color: e.target.value })} className="h-10 w-10 shrink-0 cursor-pointer rounded border border-border bg-transparent" />
                  <Input id="letter-secondary-color" dir="ltr" className="min-w-0" value={c.secondary_color || ''} placeholder={DEFAULT_SECONDARY} onChange={e => set({ secondary_color: e.target.value || null })} />
                  {c.secondary_color && <Button type="button" variant="ghost" size="icon" aria-label="استعادة اللون الثاني الافتراضي" onClick={() => set({ secondary_color: null })}><X className="size-4" /></Button>}
                </div>
              </div>
              <label className="space-y-1 text-sm">خط الكتابة
                <Select value={c.font_family || 'Tajawal'} onValueChange={v => set({ font_family: v })}>
                  <SelectTrigger className="h-10"><SelectValue /></SelectTrigger>
                  <SelectContent>{LETTER_FONTS.map(f => <SelectItem key={f} value={f}><span style={{ fontFamily: f }}>{f}</span></SelectItem>)}</SelectContent>
                </Select>
              </label>
              <label className="space-y-1 text-sm">خط الأرقام
                <Select value={c.number_font || '__same'} onValueChange={v => set({ number_font: v === '__same' ? null : v })}>
                  <SelectTrigger className="h-10"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__same">نفس خط الكتابة</SelectItem>
                    {[...new Set([...NUMBER_FONTS, ...LETTER_FONTS])].map(f => <SelectItem key={f} value={f}><span style={{ fontFamily: f }}>{f} — 14/10/2025</span></SelectItem>)}
                  </SelectContent>
                </Select>
              </label>
            </div>
            <div className="space-y-3 rounded-xl border border-border bg-muted/20 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-medium">اسم الشركة أسفل الشعار</div>
                  {isClassicTemplate(selected) && (
                    <p className="mt-0.5 text-xs text-muted-foreground">يظهر هذا الاسم في القوالب (1 – 20)؛ القالب الكلاسيكي يعرض الشعار فقط.</p>
                  )}
                </div>
                <label className="flex cursor-pointer items-center gap-2 text-sm">
                  <Switch checked={c.show_company_name !== false} onCheckedChange={v => set({ show_company_name: v })} />
                  إظهار الاسم
                </label>
              </div>
              {c.show_company_name !== false && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="space-y-1 text-sm">خط اسم الشركة
                    <Select value={c.company_name_font || '__same'} onValueChange={v => set({ company_name_font: v === '__same' ? null : v })}>
                      <SelectTrigger className="h-10"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__same">نفس خط الكتابة</SelectItem>
                        {[...new Set([...LETTER_FONTS, ...NUMBER_FONTS])].map(f => (
                          <SelectItem key={f} value={f}><span style={{ fontFamily: f }}>{f}</span></SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </label>
                  <label className="space-y-1 text-sm">حجم خط اسم الشركة
                    <Select value={c.company_name_size ? String(c.company_name_size) : '__auto'} onValueChange={v => set({ company_name_size: v === '__auto' ? null : Number(v) })}>
                      <SelectTrigger className="h-10"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__auto">تلقائي ({c.logo_url ? '13pt' : '21pt'})</SelectItem>
                        {[10, 11, 12, 13, 14, 15, 16, 18, 20, 22, 24].map(sz => (
                          <SelectItem key={sz} value={String(sz)}><span dir="ltr" className="tabular-nums">{sz}pt</span></SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </label>
                </div>
              )}
            </div>
            <div className="space-y-3 rounded-xl border border-border bg-muted/20 p-3">
              <div>
                <div className="text-sm font-medium">موضع وترتيب التاريخ</div>
                <p className="mt-0.5 text-xs text-muted-foreground">يُطبَّق افتراضياً على مراسلات الشركة ويمكن تعديله من شاشة المراسلة والطباعة.</p>
              </div>
              <div className="grid gap-3">
                <div className="space-y-1.5 text-sm">
                  <span>موضع التاريخ</span>
                  <div role="group" aria-label="موضع التاريخ" className="grid grid-cols-3 gap-1.5">
                    {([
                      ['header', 'أعلى الترويسة'],
                      ['below', 'تحت السجل والإشاري'],
                      ['footer', 'أسفل الرسالة'],
                    ] as const).map(([pos, label]) => {
                      const active = normalizeDatePosition(c.date_position) === pos;
                      return (
                        <Button key={pos} type="button" size="sm" variant={active ? 'default' : 'outline'} aria-pressed={active} onClick={() => set({ date_position: pos })}>{label}</Button>
                      );
                    })}
                  </div>
                </div>
                <div className="space-y-1.5 text-sm">
                  <span>تنسيق التاريخ</span>
                  <div role="group" aria-label="تنسيق التاريخ" className="grid grid-cols-2 gap-1.5">
                    <Button type="button" size="sm" variant={normalizeDateOrder(c.date_order) !== 'ymd' ? 'default' : 'outline'} aria-pressed={normalizeDateOrder(c.date_order) !== 'ymd'} onClick={() => set({ date_order: 'dmy' })}>يوم / شهر / سنة</Button>
                    <Button type="button" size="sm" variant={normalizeDateOrder(c.date_order) === 'ymd' ? 'default' : 'outline'} aria-pressed={normalizeDateOrder(c.date_order) === 'ymd'} onClick={() => set({ date_order: 'ymd' })}>سنة / شهر / يوم</Button>
                  </div>
                </div>
              </div>
            </div>
            <TemplatePicker company={c} selected={selected} onChange={id => set({ template: id })} />
          </TabsContent>
          <TabsContent value="assets" className="mt-0 space-y-4 p-4 sm:p-5">
            <fieldset className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-3">
              <legend className="px-1 text-sm font-medium">موضع الشعار</legend>
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" size="sm" variant={c.logo_side === 'right' ? 'default' : 'outline'} aria-pressed={c.logo_side === 'right'} onClick={() => set({ logo_side: 'right' })}>يمين الورقة</Button>
                <Button type="button" size="sm" variant={c.logo_side !== 'right' ? 'default' : 'outline'} aria-pressed={c.logo_side !== 'right'} onClick={() => set({ logo_side: 'left' })}>يسار الورقة</Button>
              </div>
              <label className="flex cursor-pointer items-center gap-2 text-sm">
                <Switch checked={c.show_company_name !== false} onCheckedChange={v => set({ show_company_name: v })} />
                إظهار اسم الشركة أسفل الشعار
              </label>
            </fieldset>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-sm">اسم الموقِّع<Input value={c.signer_name || ''} onChange={e => set({ signer_name: e.target.value })} /></label>
              <label className="space-y-1 text-sm">صفة الموقِّع<Input value={c.signer_title || ''} onChange={e => set({ signer_title: e.target.value })} /></label>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <ImageSlot label="شعار الشركة" url={c.logo_url} hint="ارفع شعار الشركة لعرضه أعلى الصفحة" folder="letterheads" name={`letterhead-${slug}`} onChange={u => set({ logo_url: u })} onUploading={onUploading} />
              <div className="space-y-1.5">
                <ImageSlot label="العلامة المائية" url={c.watermark_url} hint="يُستخدم شعار الشركة تلقائيًا عند توفره" folder="letterheads" name={`watermark-${slug}`} onChange={u => set({ watermark_url: u })} onUploading={onUploading} />
                <label className="flex items-center gap-2 text-xs text-muted-foreground">الشفافية
                  <input type="range" min={2} max={40} step={1} disabled={c.show_watermark === false} value={Math.round((Number(c.watermark_opacity) || 0.06) * 100)} onChange={e => set({ watermark_opacity: Number(e.target.value) / 100 })} className="min-w-0 flex-1 accent-primary" />
                  <span className="w-8 tabular-nums">{Math.round((Number(c.watermark_opacity) || 0.06) * 100)}%</span>
                </label>
              </div>
              <ImageSlot label="الختم" url={c.stamp_url} hint="صورة PNG بخلفية شفافة" folder="letterheads" name={`stamp-${slug}`} onChange={u => set({ stamp_url: u })} onUploading={onUploading} />
              <ImageSlot label="صورة التوقيع" url={c.signature_url} hint="صورة PNG بخلفية شفافة" folder="letterheads" name={`signature-${slug}`} onChange={u => set({ signature_url: u })} onUploading={onUploading} />
            </div>
            <label className="flex items-center gap-2 rounded-lg bg-muted/40 p-3 text-sm"><Switch checked={c.show_watermark !== false} onCheckedChange={v => set({ show_watermark: v })} />إظهار العلامة المائية</label>
          </TabsContent>
        </Tabs>
        <TemplatePreview company={c} selected={selected} />
      </div>
    </section>
  );
}

export default function Correspondence() {
  const qc = useQueryClient();
  const { confirm } = useSystemDialog();
  const companiesQ = useQuery(letterheadCompaniesQuery);
  const lettersQ = useQuery({ queryKey: ['letters'], queryFn: () => loadLetters(), enabled: companiesQ.isSuccess });
  const companies = companiesQ.data || [];
  const allLetters = lettersQ.data || [];
  // التقارير الدورية لها صفحتها الخاصة
  const nonReports = useMemo(() => allLetters.filter(l => (l.kind || 'letter') !== 'report'), [allLetters]);
  const [showArchived, setShowArchived] = useState(false);
  const letters = useMemo(() => nonReports.filter(l => !l.archived_at), [nonReports]);
  const archivedCount = nonReports.length - letters.length;
  const [companyId, setCompanyId] = useState<string>('');
  const [draft, setDraft] = useState<Letter | null>(null);
  // آخر نسخة محفوظة/مفتوحة للمقارنة: أي اختلاف = تعديلات غير محفوظة
  const [baseline, setBaseline] = useState('');
  const dirty = !!draft && JSON.stringify(draft) !== baseline;
  const backup = useDraftBackup<Letter>('correspondence.draftBackup', draft, dirty);
  const open = (d: Letter | null) => { setBaseline(d ? JSON.stringify(d) : ''); setDraft(d); };
  /** إغلاق المسودة مع التأكيد إن كانت فيها تعديلات غير محفوظة */
  const closeDraft = async () => {
    if (dirty && !(await confirm({ title: 'تعديلات غير محفوظة', message: 'أغلق المراسلة بدون حفظ التعديلات؟', confirmText: 'إغلاق بدون حفظ', cancelText: 'متابعة التعديل', variant: 'destructive' } as any))) return false;
    backup.clear(); open(null); return true;
  };
  const [editingCompany, setEditingCompany] = useState<Partial<LetterheadCompany> | null>(null);
  const [editAssets, setEditAssets] = useState(false);
  const [q, setQ] = useState('');
  const [saving, setSaving] = useState(false);
  const [mode, setMode] = usePersistedState<LetterPrintMode>('correspondence.mode', 'full');
  const [yearOnlyDate, setYearOnlyDate] = usePersistedState<boolean>('correspondence.yearOnlyDate', false);
  const [section, setSection] = usePersistedState<CorrespondenceSectionFilter>('correspondence.section', 'all');
  const [searchParams] = useSearchParams();
  useEffect(() => {
    const param = searchParams.get('section');
    if (param === 'proposals' || param === 'proposal') setSection('proposal');
    else if (param === 'contracts' || param === 'contract') setSection('contract');
    else if (param === 'letters' || param === 'letter') setSection('letter');
  }, [searchParams, setSection]);
  const [noStamp, setNoStamp] = useState(false);
  const [noSignature, setNoSignature] = useState(false);
  const [datePositionOverride, setDatePositionOverride] = useState<LetterDatePosition | null>(null);
  const [dateOrderOverride, setDateOrderOverride] = useState<LetterDateOrder | null>(null);
  const [pages, setPages] = useState(1);
  const [contractPicker, setContractPicker] = useState(false);

  const company = companies.find(c => c.id === (draft?.company_id || companyId)) || null;
  const effectiveDatePosition: LetterDatePosition = datePositionOverride ?? company?.date_position ?? 'header';
  const effectiveDateOrder: LetterDateOrder = dateOrderOverride ?? company?.date_order ?? 'dmy';
  const printMenuOptions = {
    yearOnlyDate,
    onYearOnlyDateChange: setYearOnlyDate,
    dateBelowMeta: effectiveDatePosition === 'below',
    onDateBelowMetaChange: (checked: boolean) => setDatePositionOverride(checked ? 'below' : 'header'),
    dateAtFooter: effectiveDatePosition === 'footer',
    onDateAtFooterChange: (checked: boolean) => setDatePositionOverride(checked ? 'footer' : 'header'),
    reverseDate: effectiveDateOrder === 'ymd',
    onReverseDateChange: (checked: boolean) => setDateOrderOverride(checked ? 'ymd' : 'dmy'),
    noStamp,
    onNoStampChange: setNoStamp,
    noSignature,
    onNoSignatureChange: setNoSignature,
  };
  const scopedLetters = useMemo(
    () => nonReports.filter(l => !!l.archived_at === showArchived && (!companyId || l.company_id === companyId)),
    [nonReports, showArchived, companyId],
  );
  const sectionCounts = useMemo(() => {
    const counts: Record<CorrespondenceSectionFilter, number> = { all: scopedLetters.length, proposal: 0, letter: 0, contract: 0 };
    scopedLetters.forEach(l => { counts[detectLetterCategory(l)]++; });
    return counts;
  }, [scopedLetters]);
  const list = useMemo(() => {
    const s = q.trim();
    return scopedLetters.filter(l =>
      (section === 'all' || detectLetterCategory(l) === section)
      && (!s || [l.reference_number, l.recipient, l.subject, l.body].some(v => String(v || '').includes(s)))
    );
  }, [scopedLetters, section, q]);
  const setArchived = async (l: Letter, archived: boolean) => {
    try { await archiveLetter(l.id!, archived); qc.invalidateQueries({ queryKey: ['letters'] }); toast.success(archived ? `أُرشفت المراسلة ${displayReference(l.reference_number)}` : `استُرجعت المراسلة ${displayReference(l.reference_number)}`); }
    catch (e: any) { toast.error(e.message, { duration: 9000 }); }
  };

  const companyLetters = letters.filter(l => !companyId || l.company_id === companyId);
  const monthLetters = companyLetters.filter(l => l.letter_date?.slice(0, 7) === today().slice(0, 7));
  const proposalLettersCount = companyLetters.filter(l => detectLetterCategory(l) === 'proposal').length;

  const startProposal = async (starter: ProposalStarter) => {
    if (!company) return;
    if (draft && !(await closeDraft())) return;
    setSection('proposal');
    open({ ...emptyLetter(company, allLetters), ...starter.build(company), category: 'proposal' });
  };

  const previewLetter = useMemo<Letter | null>(
    () => (draft ? withLetterPrintOverrides(draft, { noStamp, noSignature }) : null),
    [draft, noStamp, noSignature],
  );
  const html = useMemo(() => (company && previewLetter ? renderLetterHtml(company, previewLetter, window.location.origin, { ...LETTER_LAYOUT, mode, yearOnlyDate, datePosition: effectiveDatePosition, dateOrder: effectiveDateOrder }) : ''), [company, previewLetter, mode, yearOnlyDate, effectiveDatePosition, effectiveDateOrder]);
  const set = (patch: Partial<Letter>) => setDraft(d => (d ? { ...d, ...patch } : d));

  const print = (l: Letter, m: LetterPrintMode = 'full') => {
    const c = companies.find(x => x.id === l.company_id);
    if (!c) return;
    const suffix = m === 'full' ? '' : ` (${PRINT_MODE_LABELS[m]})`;
    const w = preparePrintWindow(`مراسلة ${hasNoReference(l.reference_number) ? l.subject || '' : l.reference_number}`.trim());
    const datePosition: LetterDatePosition = datePositionOverride ?? c.date_position ?? 'header';
    const dateOrder: LetterDateOrder = dateOrderOverride ?? c.date_order ?? 'dmy';
    writePrintWindow(w, renderLetterHtml(c, withLetterPrintOverrides(l, { noStamp, noSignature }), window.location.origin, { ...LETTER_LAYOUT, mode: m, yearOnlyDate, datePosition, dateOrder }), { title: m === 'background' ? `ورق مراسلات ${c.name}` : `مراسلة ${hasNoReference(l.reference_number) ? '' : `${l.reference_number} - `}${l.subject || ''}${suffix}`.replace(/\s+/g, ' ').trim(), showDownloadPdf: true, showShare: true, autoPrint: false });
  };

  const save = async (andPrint: LetterPrintMode | false = false) => {
    if (!draft) return;
    setSaving(true);
    try {
      const saved = await saveLetter(draft);
      open(saved);
      backup.clear();
      qc.invalidateQueries({ queryKey: ['letters'] });
      toast.success(hasNoReference(saved.reference_number) ? 'تم حفظ المراسلة' : `تم حفظ المراسلة ${saved.reference_number}`);
      if (andPrint) print(saved, andPrint);
    } catch (e: any) { toast.error(e.message); } finally { setSaving(false); }
  };

  const err = (companiesQ.error || lettersQ.error) as Error | null;

  if (editingCompany) {
    return (
      <div dir="rtl" className="mx-auto max-w-[1500px] p-4 text-right md:p-6">
        <CompanyEditor company={editingCompany} initialTab={editAssets ? 'assets' : undefined} onCancel={() => { setEditingCompany(null); setEditAssets(false); }}
          onSaved={c => {
            setEditingCompany(null);
            setEditAssets(false);
            qc.setQueryData<LetterheadCompany[]>(['letterhead-companies'], previous => [...(previous || []).filter(item => item.id !== c.id), c]);
            qc.invalidateQueries({ queryKey: ['letterhead-companies'] });
            setCompanyId(c.id);
            setDatePositionOverride(null);
            setDateOrderOverride(null);
            if (draft && draft.company_id !== c.id) open(null);
            setQ('');
          }} />
      </div>
    );
  }

  return (
    <div dir="rtl" className="mx-auto max-w-[1800px] space-y-6 p-4 text-right md:p-6 [&_button]:cursor-pointer [&_button]:transition-all [&_button]:duration-200 [&_[role=combobox]]:cursor-pointer">
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-primary/20 bg-card p-5 shadow-sm md:p-6">
        <div>
          <h1 className="flex items-center gap-3 text-2xl font-bold"><span className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary/15 text-primary"><Mail className="h-6 w-6" /></span>المراسلات الرسمية</h1>
          <p className="mt-3 max-w-xl text-sm leading-6 text-muted-foreground">أنشئ مراسلاتك بهوية شركتك، وراجعها واحفظها واطبعها من مكان واحد.</p>
        </div>
        <div className="flex w-full flex-wrap gap-2 lg:w-auto">
          {company ? <Button variant="outline" onClick={async () => { if (draft && !(await closeDraft())) return; setCompanyId(''); setDatePositionOverride(null); setDateOrderOverride(null); setEditingCompany(null); setQ(''); }}><ArrowRight className="h-4 w-4" />جميع الشركات</Button>
            : <Button variant="outline" onClick={() => setEditingCompany({})}><Building2 className="h-4 w-4" />إضافة شركة</Button>}
          {company && <Button variant="outline" title="إنشاء عقد أو إشعار أو مطالبة من عقد مسجّل في نظام العقود" onClick={async () => { if (!draft || await closeDraft()) setContractPicker(true); }}><FileSignature className="h-4 w-4" />من عقد</Button>}
          {company && (
            <DropdownMenu dir="rtl">
              <DropdownMenuTrigger asChild>
                <Button variant="outline" className="border-primary/40 bg-primary/5 text-foreground hover:bg-primary/15" title="إنشاء عرض فني ومالي أو مقترح تعاون بتنسيق كامل">
                  <Briefcase className="h-4 w-4 text-primary" />عرض / اتفاقية جديدة<ChevronDown className="h-3.5 w-3.5 opacity-70" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-80 text-right">
                <DropdownMenuLabel className="text-xs text-muted-foreground">اختر قالباً للبدء (أو الصق العرض في المحرر)</DropdownMenuLabel>
                <DropdownMenuSeparator />
                {PROPOSAL_STARTERS.map(starter => (
                  <DropdownMenuItem key={starter.id} onSelect={() => void startProposal(starter)} className="flex-col items-start gap-0.5 py-2">
                    <span className="font-semibold">{starter.label}</span>
                    <span className="text-xs leading-5 text-muted-foreground">{starter.hint}</span>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          {company && <Button onClick={async () => { if (!draft || await closeDraft()) open({ ...emptyLetter(company, allLetters), category: section === 'proposal' ? 'proposal' : 'letter' }); }}><FilePlus2 className="h-4 w-4" />مراسلة جديدة</Button>}
        </div>
      </header>
      {company && <ContractLetterDialog open={contractPicker} onOpenChange={setContractPicker} onPick={(c, kind) => {
        setContractPicker(false);
        const category: LetterCategory = kind === 'contract' ? 'contract' : 'letter';
        open({ ...emptyLetter(company, allLetters), ...contractToLetter(c, company, kind), category });
        toast.success(`أُنشئت المسودة من العقد رقم ${c.Contract_Number} — راجعها ثم احفظها`);
      }} />}

      {err && <div className="rounded-xl border border-destructive/40 bg-destructive/5 p-4 text-sm text-destructive">{err.message}</div>}

      {!draft && backup.stored && companies.some(c => c.id === backup.stored!.value.company_id) && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-500/40 bg-amber-500/5 p-3 text-sm">
          <Save className="h-4 w-4 shrink-0 text-amber-700" />
          <span className="min-w-0 flex-1">مسودة غير محفوظة{backup.stored.value.subject ? `: «${backup.stored.value.subject}»` : ''} — {new Date(backup.stored.at).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' })}</span>
          <Button size="sm" onClick={() => { const v = backup.stored!.value; setCompanyId(v.company_id); setDatePositionOverride(null); setDateOrderOverride(null); setBaseline(''); setDraft(v); backup.dismiss(); }}>استعادة</Button>
          <Button size="sm" variant="ghost" onClick={backup.clear}>تجاهل</Button>
        </div>
      )}

      {!company ? (
        <section aria-labelledby="company-picker-title" className="mx-auto max-w-5xl py-6 sm:py-10">
          <div className="mb-8 text-center sm:mb-10">
            <h2 id="company-picker-title" className="text-xl font-bold sm:text-2xl">اختر الشركة للمتابعة</h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">مراسلات كل شركة في مساحة خاصة بها</p>
          </div>
          {companiesQ.isLoading ? <div className="flex flex-wrap justify-center gap-5">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-56 w-full rounded-2xl sm:h-64 sm:w-64" />)}</div>
            : companies.length ? <div className="flex flex-wrap justify-center gap-5 sm:gap-6">
              {companies.map(c => (
                <button key={c.id} type="button" aria-label={`الدخول إلى مراسلات ${c.name}`} onClick={() => { setCompanyId(c.id); setDatePositionOverride(null); setDateOrderOverride(null); setQ(''); setEditingCompany(null); }}
                  className="group flex w-full min-w-0 flex-col overflow-hidden rounded-2xl border border-primary/20 bg-card text-right shadow-sm hover:border-primary/70 hover:shadow-[0_8px_28px_-12px_rgba(184,134,11,0.35)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-4 focus-visible:ring-offset-background motion-safe:hover:-translate-y-1 sm:w-64">
                  <CompanyLogo company={c} />
                  <span className="flex min-h-20 w-full flex-1 items-center gap-3 border-t border-border/60 px-5 py-4 group-hover:bg-primary/5">
                    <span className="min-w-0 flex-1 break-words text-base font-bold leading-7">{c.name}</span>
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border text-muted-foreground transition-colors group-hover:border-primary/30 group-hover:bg-primary/15 group-hover:text-foreground"><ArrowLeft aria-hidden="true" className="h-4 w-4" /></span>
                  </span>
                </button>
              ))}
            </div> : !companiesQ.isError && <div className="rounded-2xl border border-dashed border-primary/30 bg-card p-10 text-center">
              <Building2 className="mx-auto mb-4 h-10 w-10 text-primary" />
              <h3 className="font-bold">أضف شركتك الأولى</h3>
              <p className="mt-2 text-sm text-muted-foreground">أضف اسم الشركة وشعارها لتظهر هنا وتبدأ مراسلاتك.</p>
              <Button className="mt-5" onClick={() => setEditingCompany({})}>إضافة شركة</Button>
            </div>}
        </section>
      ) : <>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-muted/30 p-3">
        <div className="flex min-w-0 items-center gap-2 px-1 text-sm">
          <CompanyLogo company={company} compact />
          <span className="break-words font-semibold">{company.name}</span>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setEditingCompany(company)}><LayoutTemplate className="h-4 w-4" />قالب المراسلة</Button>
          <Button variant="outline" onClick={async () => { if (!draft || await closeDraft()) setEditingCompany({}); }}><Building2 className="h-4 w-4" />شركة جديدة</Button>
          <Button variant="outline" title="طباعة أوراق مراسلات فارغة للكتابة عليها لاحقًا" onClick={() => print(emptyLetter(company), 'background')}><Printer className="h-4 w-4" />ورق مراسلات فارغ</Button>
        </div>
      </div>

      {!draft && <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: 'إجمالي المراسلات', value: companyLetters.length, icon: Archive },
          { label: 'العروض والاتفاقيات', value: proposalLettersCount, icon: Briefcase },
          { label: 'مراسلات هذا الشهر', value: monthLetters.length, icon: CalendarDays },
          { label: 'الشركات المسجلة', value: companies.length, icon: Building2 },
        ].map(({ label, value, icon: Icon }) => (
          <div key={label} className="flex items-center gap-3 rounded-xl border border-border bg-card p-4">
            <Icon className="h-5 w-5 shrink-0 text-primary" />
            <div><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 text-2xl font-bold tabular-nums">{companiesQ.isLoading || lettersQ.isLoading ? '—' : value}</p></div>
          </div>
        ))}
      </div>}


      {draft && company ? (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <section className="min-w-0 space-y-4 rounded-2xl border border-border bg-card p-4 shadow-sm md:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-4">
              <h2 className="flex items-center gap-2 font-bold"><FileText className="h-4 w-4 text-primary" />{draft.id ? (hasNoReference(draft.reference_number) ? 'تعديل المراسلة' : `تعديل المراسلة ${draft.reference_number}`) : 'مراسلة جديدة'}</h2>
              <div className="flex items-center gap-2">
                {dirty && <span className="text-xs text-amber-700 dark:text-amber-400" title="محفوظة مؤقتاً على هذا الجهاز">● غير محفوظة</span>}
                <Button variant="ghost" size="sm" onClick={closeDraft}><X className="h-4 w-4" />إغلاق</Button>
              </div>
            </div>
            <div className="space-y-3 rounded-xl border border-border bg-muted/25 p-3 sm:p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold">بيانات المراسلة</h3>
                <div role="group" aria-label="تصنيف المراسلة" className="inline-flex rounded-lg border border-border bg-background p-0.5 text-xs">
                  {(['letter', 'proposal', 'contract'] as LetterCategory[]).map(cat => {
                    const active = detectLetterCategory(draft) === cat;
                    return (
                      <button key={cat} type="button" aria-pressed={active} onClick={() => set({ category: cat })}
                        className={cn('min-h-8 rounded-md px-2.5 py-1 font-medium transition-colors', active ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground')}>
                        {CATEGORY_LABELS[cat]}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="letter-reference">الرقم الإشاري {!hasNoReference(draft.reference_number) && <span className="text-xs text-muted-foreground">(قابل للتعديل)</span>}</label>
                  <label className="flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground" title="لا يُطبع رقم إشاري ولا عنوانه على المراسلة">
                    <Switch checked={hasNoReference(draft.reference_number)} onCheckedChange={v => set({ reference_number: v ? newNoReference() : nextReference(company.reference_prefix, allLetters.filter(l => l.company_id === company.id && l.id !== draft.id)) })} />
                    بدون رقم إشاري
                  </label>
                </div>
                {hasNoReference(draft.reference_number)
                  ? <div className="flex h-10 items-center justify-center rounded-md border border-dashed border-border bg-muted/40 text-sm text-muted-foreground">لن يظهر رقم إشاري على المراسلة</div>
                  : <div className="flex gap-1">
                    <Input id="letter-reference" dir="ltr" value={draft.reference_number} onChange={e => set({ reference_number: e.target.value })} className="min-w-0 flex-1 text-center font-bold tabular-nums" placeholder={`${company.reference_prefix || ''}1`} />
                    <Button type="button" variant="outline" size="sm" className="h-10 shrink-0" title="الرقم التالي تلقائياً" onClick={() => set({ reference_number: nextReference(company.reference_prefix, allLetters.filter(l => l.company_id === company.id && l.id !== draft.id)) })}>التالي</Button>
                  </div>}
              </div>
              <div className="space-y-1 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="letter-date">التاريخ</label>
                  <div role="group" aria-label="موضع التاريخ في المراسلة" className="inline-flex rounded-lg border border-border bg-background p-0.5 text-[11px]">
                    {([
                      ['header', 'أعلى'],
                      ['below', 'تحت السجل والإشاري'],
                      ['footer', 'أسفل الرسالة'],
                    ] as const).map(([pos, label]) => {
                      const active = effectiveDatePosition === pos;
                      return (
                        <button key={pos} type="button" aria-pressed={active} onClick={() => setDatePositionOverride(pos)}
                          className={cn('cursor-pointer rounded-md px-2 py-0.5 font-medium transition-colors', active ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground')}>
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <Input id="letter-date" type="date" value={draft.letter_date} onChange={e => set({ letter_date: e.target.value })} />
              </div>
              </div>
              <label className="block space-y-1 text-sm">الموجَّه إليه<Input value={draft.recipient || ''} onChange={e => set({ recipient: e.target.value })} placeholder="السيد الأستاذ/ ... المحترم" /></label>
              <label className="block space-y-1 text-sm">الموضوع<Input placeholder="اكتب عنوان المراسلة" value={draft.subject || ''} onChange={e => set({ subject: e.target.value })} /></label>
            </div>
            <div className="space-y-3 text-sm">
              <label className="block space-y-1 text-sm">التحية<Input value={draft.greeting || ''} onChange={e => set({ greeting: e.target.value })} /></label>
              <h3 className="font-bold">نص المراسلة</h3>
              <LetterBodyEditor key={draft.id || 'new'} value={draft.body} onChange={body => set({ body })} font={company.font_family}
                companyNames={[company.name, ...companies.map(c => c.name)]}
                onDefine={(field, text) => { const prev = draft[field]; set({ [field]: text } as Partial<Letter>); return () => set({ [field]: prev } as Partial<Letter>); }}
                onLetter={parts => {
                  const prev = draft;
                  const allowClear = isContractBody(parts.body) || isProposalBody(parts.body, parts.subject) || hasSignaturesBlock(parts.body);
                  set(Object.fromEntries(Object.entries(parts).filter(([k, v]) => k === 'body' || v || (v === '' && allowClear))) as Partial<Letter>);
                  return () => setDraft(prev);
                }} />
              <label className="block space-y-1 text-sm">الختام<Input value={draft.closing || ''} onChange={e => set({ closing: e.target.value })} /></label>
            </div>
            <div className="space-y-3 rounded-xl border border-border bg-muted/25 p-3 sm:p-4">
              <h3 className="text-sm font-bold">التوقيع والختم</h3>
              <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-sm">الموقِّع<Input value={draft.signer_name || ''} onChange={e => set({ signer_name: e.target.value })} /></label>
              <label className="space-y-1 text-sm">الصفة<Input value={draft.signer_title || ''} onChange={e => set({ signer_title: e.target.value })} /></label>
              </div>
              <div className="flex flex-wrap gap-4 text-sm">
              <label className={cn('flex items-center gap-2', !company.stamp_url && 'opacity-50')} title={company.stamp_url ? '' : 'ارفع صورة الختم من بيانات الشركة'}>
                <Switch disabled={!company.stamp_url} checked={draft.with_stamp !== false && !!company.stamp_url} onCheckedChange={v => set({ with_stamp: v })} />مختومة (الختم)
              </label>
              <label className={cn('flex items-center gap-2', !company.signature_url && 'opacity-50')} title={company.signature_url ? '' : 'ارفع صورة التوقيع من بيانات الشركة'}>
                <Switch disabled={!company.signature_url} checked={draft.with_signature !== false && !!company.signature_url} onCheckedChange={v => set({ with_signature: v })} />صورة التوقيع
              </label>
              {(!company.stamp_url || !company.signature_url) && <button type="button" className="text-xs text-primary underline-offset-2 hover:underline" onClick={() => { setEditAssets(true); setEditingCompany(company); }}>رفع الختم أو التوقيع</button>}
              </div>
            </div>
            <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-3">
              <Button variant="outline" disabled={saving} onClick={() => save(false)}>{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}حفظ</Button>
              <PrintMenu label="حفظ وطباعة" onPrint={m => save(m)} {...printMenuOptions} />
            </div>
          </section>
          <section className="min-w-0 space-y-3 self-start rounded-2xl border border-border bg-muted/30 p-3 md:p-4 xl:sticky xl:top-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-semibold text-muted-foreground">معاينة الطباعة <span className="ms-2 text-xs font-normal">A4 — {pages} {pages > 2 ? 'صفحات' : pages === 2 ? 'صفحتان' : 'صفحة'}</span></div>
              <div className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5 text-xs">
                {(Object.keys(PRINT_MODE_LABELS) as LetterPrintMode[]).map(m => (
                  <button key={m} type="button" onClick={() => setMode(m)} aria-pressed={mode === m} className={cn('min-h-10 rounded-md px-3 py-1.5 font-medium transition-colors', mode === m ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground')}>{PRINT_MODE_LABELS[m]}</button>
                ))}
              </div>
            </div>
            <LetterPreview html={html} onFit={f => setPages(f.pages)} />
            <p className="text-xs text-muted-foreground">{MODE_HINT[mode]}</p>
          </section>
        </div>
      ) : (
        <section className="space-y-3">
          <div className="space-y-3 rounded-xl border border-border bg-card p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div role="tablist" aria-label="أقسام المراسلات" className="flex flex-wrap gap-1.5">
                {SECTION_TABS.map(tab => {
                  const active = section === tab.id;
                  const Icon = tab.id === 'proposal' ? Briefcase : tab.id === 'contract' ? FileSignature : tab.id === 'letter' ? FileText : Mail;
                  return (
                    <button key={tab.id} type="button" role="tab" aria-selected={active} title={tab.description} onClick={() => setSection(tab.id)}
                      className={cn('inline-flex min-h-10 items-center gap-2 rounded-lg border px-3 py-1.5 text-sm font-medium transition-all',
                        active ? 'border-primary bg-primary text-primary-foreground shadow-sm' : 'border-border bg-muted/30 text-foreground hover:border-primary/50 hover:bg-primary/5')}>
                      <Icon className="h-4 w-4" />
                      <span>{tab.label}</span>
                      <span className={cn('rounded-full px-2 py-0.5 text-xs tabular-nums', active ? 'bg-primary-foreground/20 text-primary-foreground' : 'bg-background text-muted-foreground')}>
                        {sectionCounts[tab.id]}
                      </span>
                    </button>
                  );
                })}
              </div>
              {section === 'proposal' && company && (
                <Button size="sm" onClick={() => void startProposal(PROPOSAL_STARTERS[0])}><Briefcase className="h-4 w-4" />إنشاء عرض / اتفاقية</Button>
              )}
            </div>
            {section === 'proposal' && (
              <p className="rounded-lg border border-primary/25 bg-primary/5 px-3 py-2 text-xs leading-6 text-foreground/90">
                قسم مخصص للعروض الفنية والمالية ومقترحات التعاون — يدعم عناوين المستند (<code className="rounded bg-background px-1">#</code>)، الأقسام الرئيسية والفرعية (<code className="rounded bg-background px-1">## / ###</code>)، بنود التكاليف والإجماليات، القوائم المرقمة والمتداخلة، واعتماد وتوقيع الطرفين.
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border bg-card p-4">
            <div>
              <h2 className="font-bold">{showArchived ? 'المراسلات المؤرشفة' : SECTION_TABS.find(t => t.id === section)?.label || 'سجل المراسلات'}</h2>
              <p className="mt-1 text-xs text-muted-foreground">{list.length} {section === 'proposal' ? 'عرض / اتفاقية' : section === 'contract' ? 'عقد' : 'مراسلة'}{q.trim() ? ' تطابق البحث' : showArchived ? ' في الأرشيف' : ' محفوظة للشركة المحددة'}</p>
              <button type="button" onClick={() => setShowArchived(v => !v)} className="mt-1.5 inline-flex min-h-8 items-center gap-1 text-xs font-medium text-primary underline-offset-2 hover:underline">
                {showArchived ? <><ArrowRight className="h-3.5 w-3.5" />العودة للمراسلات النشطة</> : <><Archive className="h-3.5 w-3.5" />الأرشيف ({archivedCount})</>}
              </button>
            </div>
          <div className="relative w-full sm:max-w-md">
            <Search className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={q} onChange={e => setQ(e.target.value)} aria-label="البحث في المراسلات" placeholder="ابحث بالرقم أو المستلم أو الموضوع…" className="h-11 pr-9 pl-10" />
            {q && <Button variant="ghost" size="icon" aria-label="مسح البحث" className="absolute left-1 top-1/2 h-9 w-9 -translate-y-1/2" onClick={() => setQ('')}><X className="h-4 w-4" /></Button>}
          </div>
          </div>
          {companiesQ.isLoading || lettersQ.isLoading ? <div className="space-y-2">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-14 w-full" />)}</div>
            : !list.length ? <div className="flex flex-col items-center rounded-2xl border border-dashed border-primary/30 bg-card px-5 py-14 text-center">
              <span className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/10 text-primary">{section === 'proposal' ? <Briefcase className="h-8 w-8" /> : <Mail className="h-8 w-8" />}</span>
              <h3 className="text-lg font-bold">{q.trim() ? 'لا توجد نتائج مطابقة' : section === 'proposal' ? 'لا توجد عروض أو اتفاقيات محفوظة بعد' : company ? 'ابدأ مراسلتك الأولى' : 'أضف شركتك للبدء'}</h3>
              <p className="mt-2 max-w-md text-sm leading-6 text-muted-foreground">{q.trim() ? 'جرّب رقمًا إشاريًا أو اسم مستلم أو موضوعًا آخر.' : section === 'proposal' ? 'أنشئ عرضاً فنياً ومالياً أو اتفاقية تعاون من القوالب الجاهزة، أو الصق نص العرض مباشرة في المحرر.' : company ? 'أنشئ مراسلة بهوية شركتك وراجعها قبل الطباعة.' : 'أدخل بيانات الشركة وشعارها لتجهيز قالب مراسلاتك.'}</p>
              <Button className="mt-5" variant={q.trim() ? 'outline' : 'default'} onClick={() => q.trim() ? setQ('') : section === 'proposal' && company ? void startProposal(PROPOSAL_STARTERS[0]) : company ? open(emptyLetter(company, allLetters)) : setEditingCompany({})}>{q.trim() ? <X className="h-4 w-4" /> : section === 'proposal' ? <Briefcase className="h-4 w-4" /> : <FilePlus2 className="h-4 w-4" />}{q.trim() ? 'مسح البحث' : section === 'proposal' ? 'إنشاء عرض / اتفاقية' : company ? 'إنشاء مراسلة' : 'إضافة شركة'}</Button>
            </div>
            : (
              <div className="overflow-x-auto rounded-xl border border-border bg-card">
                <table className="w-full text-sm">
                  <thead className="hidden bg-muted/50 text-xs text-muted-foreground md:table-header-group">
                    <tr><th className="p-3 text-right">الرقم الإشاري</th><th className="p-3 text-right">التاريخ</th><th className="p-3 text-right">الموجَّه إليه / الموضوع</th><th className="p-3 text-left">الإجراءات</th></tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {list.map(l => {
                      const cat = detectLetterCategory(l);
                      return (
                      <tr key={l.id} className="grid grid-cols-2 p-3 transition-colors hover:bg-primary/5 md:table-row md:p-0">
                        <td className={cn('p-2 md:p-3', hasNoReference(l.reference_number) ? 'text-xs text-muted-foreground' : 'font-bold tabular-nums')} dir={hasNoReference(l.reference_number) ? 'rtl' : 'ltr'} style={{ textAlign: 'right' }}>{displayReference(l.reference_number)}</td>
                        <td className="p-2 text-left tabular-nums md:p-3 md:text-right">{String(l.letter_date).split('-').reverse().join('/')}</td>
                        <td className="col-span-2 p-2 md:p-3">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold">{l.recipient?.trim() || l.subject?.trim() || '—'}</span>
                            <span className={cn('inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium',
                              cat === 'proposal' ? 'bg-primary/15 text-primary' : cat === 'contract' ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400' : 'bg-muted text-muted-foreground')}>
                              {CATEGORY_LABELS[cat]}
                            </span>
                          </div>
                          {l.recipient?.trim() && l.subject && <div className="text-xs text-muted-foreground">{l.subject}</div>}
                        </td>
                        <td className="col-span-2 p-2 md:p-3">
                          <div className="flex flex-wrap items-center justify-end gap-1">
                            {!showArchived && <Button size="sm" variant="outline" className="h-8" onClick={() => open(l)}><Pencil className="h-3.5 w-3.5" />تعديل</Button>}
                            <PrintMenu size="sm" onPrint={m => print(l, m)} {...printMenuOptions} />
                            <Button size="sm" variant="ghost" className="h-10 w-10" aria-label="نسخ كمراسلة جديدة" title="نسخ كمراسلة جديدة" onClick={() => { const c = companies.find(x => x.id === l.company_id); open({ ...l, id: undefined, created_at: undefined, archived_at: undefined, letter_date: today(), category: cat, reference_number: hasNoReference(l.reference_number) ? newNoReference() : nextReference(c?.reference_prefix || '', allLetters.filter(x => x.company_id === l.company_id)) }); }}><Copy className="h-3.5 w-3.5" /></Button>
                            {showArchived
                              ? <Button size="sm" variant="outline" className="h-8" onClick={() => setArchived(l, false)}><ArchiveRestore className="h-3.5 w-3.5" />استرجاع</Button>
                              : <Button size="sm" variant="ghost" aria-label={`أرشفة المراسلة ${displayReference(l.reference_number)}`} title="أرشفة المراسلة (يمكن استرجاعها)" className="h-10 w-10 text-muted-foreground hover:bg-amber-500/10 hover:text-amber-700" onClick={async () => {
                                if (!(await confirm({ title: 'أرشفة المراسلة', message: `نقل المراسلة ${displayReference(l.reference_number)} إلى الأرشيف؟ يمكنك استرجاعها لاحقاً.`, confirmText: 'أرشفة' } as any))) return;
                                setArchived(l, true);
                              }}><Archive className="h-3.5 w-3.5" /></Button>}
                          </div>
                        </td>
                      </tr>
                    );})}
                  </tbody>
                </table>
              </div>
            )}
        </section>
      )}
      </>}
    </div>
  );
}
