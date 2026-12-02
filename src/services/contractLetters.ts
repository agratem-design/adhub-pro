import { supabase } from '@/integrations/supabase/client';
import { SIGNATURES_CLOSE, SIGNATURES_OPEN, SIGNATURES_SEP, type Letter, type LetterheadCompany } from '@/services/correspondence';

/** ربط المراسلات بنظام العقود: اختيار عقد من جدول Contract وتوليد مستند مراسلة منه */

export interface ContractForLetter {
  Contract_Number: number;
  'Customer Name': string | null;
  Company: string | null;
  Phone: string | null;
  'Ad Type': string | null;
  'Contract Date': string | null;
  'End Date': string | null;
  Total: number | null;
  'Total Rent': number | null;
  'Total Paid': string | null;
  Discount: number | null;
  billboards_data: string | null;
  installments_data: string | null;
  installation_enabled: boolean | null;
  include_print_in_billboard_price: boolean | null;
  print_cost_enabled: string | null;
}

export type ContractLetterKind = 'contract' | 'expiry' | 'payment';
export const CONTRACT_LETTER_KINDS: { id: ContractLetterKind; label: string; hint: string }[] = [
  { id: 'contract', label: 'نص العقد', hint: 'عقد إيجار كامل: الأطراف، اللوحات، المدة، القيمة، الدفعات، والتوقيعات' },
  { id: 'expiry', label: 'إشعار انتهاء العقد', hint: 'خطاب للزبون بقرب انتهاء مدة العقد وطلب التجديد' },
  { id: 'payment', label: 'مطالبة بالدفعات', hint: 'خطاب بالمبلغ المتبقي وجدول الدفعات المستحقة' },
];

const FIELDS = 'Contract_Number, "Customer Name", Company, Phone, "Ad Type", "Contract Date", "End Date", Total, "Total Rent", "Total Paid", Discount, billboards_data, installments_data, installation_enabled, include_print_in_billboard_price, print_cost_enabled';

/** بحث في العقود برقم العقد أو اسم الزبون أو نوع الإعلان (آخر العقود أولاً) */
export async function searchContractsForLetters(q: string): Promise<ContractForLetter[]> {
  const s = q.trim().replace(/[%,()]/g, ' ').trim();
  let query = (supabase as any).from('Contract').select(FIELDS).order('Contract_Number', { ascending: false }).limit(30);
  if (s) query = /^\d+$/.test(s) ? query.eq('Contract_Number', Number(s)) : query.or(`"Customer Name".ilike.%${s}%,"Ad Type".ilike.%${s}%,Company.ilike.%${s}%`);
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return (data || []) as ContractForLetter[];
}

const money = (n: unknown) => `${Math.round(Number(n) || 0).toLocaleString('en-US')} د.ل`;
const dmy = (d: string | null | undefined) => (d ? String(d).slice(0, 10).split('-').reverse().join('/') : '……………');
const cellText = (v: unknown) => String(v ?? '').replace(/\|/g, '/').replace(/\s+/g, ' ').trim();
const parseJson = <T,>(raw: string | null | undefined): T[] => { try { const v = JSON.parse(raw || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };

interface BoardRow { name?: string; location?: string; city?: string; size?: string; contractPrice?: number; price?: number }
interface InstallmentRow { amount?: number; description?: string; dueDate?: string; paymentType?: string }

export const contractDays = (c: Pick<ContractForLetter, 'Contract Date' | 'End Date'>) => {
  const a = Date.parse(String(c['Contract Date'] || '')), b = Date.parse(String(c['End Date'] || ''));
  return Number.isFinite(a) && Number.isFinite(b) ? Math.max(0, Math.round((b - a) / 86400000)) : null;
};
const contractTotal = (c: ContractForLetter) => Number(c.Total ?? c['Total Rent'] ?? 0) || 0;
const remaining = (c: ContractForLetter) => Math.max(0, contractTotal(c) - (Number(c['Total Paid']) || 0));
const customer = (c: ContractForLetter) => c['Customer Name']?.trim() || c.Company?.trim() || '……………';

function boardsTable(c: ContractForLetter) {
  const boards = parseJson<BoardRow>(c.billboards_data);
  if (!boards.length) return '';
  const rows = boards.map((b, i) => `| ${i + 1} | ${cellText(b.name) || '—'} | ${cellText([b.location, b.city].filter(Boolean).join(' - ')) || '—'} | ${cellText(b.size) || '—'} | ${money(b.contractPrice ?? b.price)} |`);
  return ['| م | اللوحة | الموقع | المقاس | القيمة |', '|---|---|---|---|---:|', ...rows, `| | **الإجمالي** | | | **${money(boards.reduce((s, b) => s + (Number(b.contractPrice ?? b.price) || 0), 0))}** |`].join('\n');
}

function installmentsTable(c: ContractForLetter) {
  const items = parseJson<InstallmentRow>(c.installments_data).filter(i => Number(i.amount) > 0);
  if (!items.length) return '';
  return ['| الدفعة | الاستحقاق | تاريخ الاستحقاق | المبلغ |', '|---|---|---|---:|',
    ...items.map((i, k) => `| ${cellText(i.description) || `الدفعة ${k + 1}`} | ${cellText(i.paymentType) || '—'} | ${dmy(i.dueDate)} | ${money(i.amount)} |`)].join('\n');
}

/** نص «عقد رقم (N)» الذي يربط المراسلة بالعقد (يُبحث به في سجل المراسلات) */
export const contractTag = (n: number | string) => `عقد رقم (${n})`;

export function contractToLetter(c: ContractForLetter, company: LetterheadCompany, kind: ContractLetterKind): Partial<Letter> {
  const n = c.Contract_Number;
  const days = contractDays(c);
  const ad = c['Ad Type']?.trim();
  if (kind === 'expiry') {
    return {
      recipient: `السادة / ${customer(c)} المحترمين`, greeting: 'تحية طيبة، وبعد،',
      subject: `إشعار انتهاء مدة ${contractTag(n)}`,
      body: `نحيطكم علماً بأن مدة ${contractTag(n)}${ad ? ` الخاص بالإعلان عن **${ad}**` : ''} والمبرم بتاريخ ${dmy(c['Contract Date'])} ستنتهي بتاريخ **${dmy(c['End Date'])}**.\n\nونرجو التكرم بإفادتنا برغبتكم في التجديد قبل هذا التاريخ لضمان استمرار حجز المواقع الإعلانية التالية:\n\n${boardsTable(c)}\n\nوفي حال عدم التجديد ستُتاح المواقع للحجز اعتباراً من اليوم التالي لانتهاء العقد.`.replace(/\n{3,}/g, '\n\n'),
      closing: 'شاكرين لكم حسن تعاونكم.',
    };
  }
  if (kind === 'payment') {
    const inst = installmentsTable(c);
    return {
      recipient: `السادة / ${customer(c)} المحترمين`, greeting: 'تحية طيبة، وبعد،',
      subject: `مطالبة بسداد المستحقات — ${contractTag(n)}`,
      body: [`بالإشارة إلى ${contractTag(n)}${ad ? ` الخاص بالإعلان عن **${ad}**` : ''}، نود إحاطتكم بموقف الحساب كما يلي:`,
        `| البيان | المبلغ |\n|---|---:|\n| قيمة العقد | ${money(contractTotal(c))} |\n| المدفوع | ${money(c['Total Paid'])} |\n| **المتبقي** | **${money(remaining(c))}** |`,
        inst ? `## جدول الدفعات\n${inst}` : '',
        'نرجو التكرم بسداد المبلغ المتبقي في أقرب وقت، ولأي استفسار يسعدنا التواصل معكم.'].filter(Boolean).join('\n\n'),
      closing: 'وتفضلوا بقبول فائق الاحترام والتقدير.',
    };
  }
  const printIncluded = !!c.include_print_in_billboard_price || c.print_cost_enabled === 'true';
  const installIncluded = c.installation_enabled !== false;
  const inst = installmentsTable(c);
  const boards = boardsTable(c);
  const title = `عقد إيجار مساحات إعلانية رقم (${n})`;
  const body = [
    `# ${title}`,
    `إنه في يوم ${dmy(c['Contract Date'])}، تم الاتفاق والتراضي بين كل من:`,
    `**الطرف الأول:** ${company.name}، ويشار إليها في هذا العقد بـ (المؤجر).\n\n**الطرف الثاني:** ${customer(c)}${c.Phone ? `، هاتف ${c.Phone}` : ''}، ويشار إليه في هذا العقد بـ (المستأجر).`,
    'وبعد أن أقر الطرفان بأهليتهما القانونية للتعاقد، فقد اتفقا على ما يلي:',
    `## البند الأول: موضوع العقد\nيقوم الطرف الأول بتأجير الطرف الثاني المساحات الإعلانية المبينة أدناه${ad ? `، وذلك لغرض الإعلان عن **${ad}**` : ''}.`,
    boards,
    `## البند الثاني: مدة الإيجار والقيمة المالية\n- مدة الإيجار: ${days != null ? `**${days} يوماً**، ` : ''}من ${dmy(c['Contract Date'])} إلى ${dmy(c['End Date'])}.\n- القيمة الإجمالية للعقد: **${money(contractTotal(c))}**${Number(c.Discount) > 0 ? ` بعد خصم ${money(c.Discount)}` : ''}.`,
    inst ? `## البند الثالث: طريقة السداد\nتُسدَّد قيمة العقد على الدفعات التالية:\n\n${inst}` : '',
    `## البند ${inst ? 'الرابع' : 'الثالث'}: الطباعة والتركيب\n${printIncluded && installIncluded ? 'تشمل قيمة العقد تكاليف طباعة المواد الإعلانية وتركيبها لأول مرة.'
      : `${printIncluded ? 'تشمل قيمة العقد تكاليف الطباعة' : 'لا تشمل قيمة العقد تكاليف الطباعة'}، و${installIncluded ? 'تشمل التركيب لأول مرة' : 'لا تشمل التركيب'}؛ وما لا يشمله العقد يُحتسب بفاتورة مستقلة وفقاً للأسعار المتعارف عليها.`}`,
    `## البند ${inst ? 'الخامس' : 'الرابع'}: التزامات الطرف الثاني\n1. الالتزام بسداد قيمة الإيجار في مواعيدها المتفق عليها.\n2. تسليم التصميم الإعلاني للطرف الأول وفق المواصفات والمواعيد المحددة.\n3. الالتزام بالمدة المحددة للإيجار، وفي حال الرغبة في تمديدها يتم الاتفاق مع الطرف الأول مسبقاً على المدة والقيمة الإضافية.`,
    `## البند ${inst ? 'السادس' : 'الخامس'}: أحكام عامة\nيُعد هذا العقد ملزماً للطرفين من تاريخ توقيعه، ولا يجوز تعديل أي بند من بنوده إلا بموافقة الطرفين.\n\nوقد حرر هذا العقد من نسختين أصليتين، تسلم كل طرف نسخة للعمل بموجبها.`,
    [SIGNATURES_OPEN, '**الطرف الأول – المؤجر**', company.name, `الاسم: ${company.signer_name || ''}`.trim(), 'التوقيع والختم:', SIGNATURES_SEP, '**الطرف الثاني – المستأجر**', customer(c), 'الاسم:', 'التوقيع:', SIGNATURES_CLOSE].join('\n'),
  ].filter(Boolean).join('\n\n');
  return { subject: title, recipient: '', greeting: '', closing: '', signer_name: '', signer_title: '', body };
}
