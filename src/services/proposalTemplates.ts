import { SIGNATURES_CLOSE, SIGNATURES_OPEN, SIGNATURES_SEP, type Letter, type LetterCategory, type LetterheadCompany } from '@/services/correspondence';

export type CorrespondenceSectionFilter = 'all' | LetterCategory;

export const SECTION_TABS: { id: CorrespondenceSectionFilter; label: string; description: string }[] = [
  { id: 'all', label: 'الكل', description: 'جميع المراسلات والعروض والعقود المحفوظة' },
  { id: 'proposal', label: 'العروض والاتفاقيات', description: 'العروض الفنية والمالية، مقترحات التعاون، وبنود الاعتماد والتوقيع المشترك' },
  { id: 'letter', label: 'الخطابات الرسمية', description: 'المراسلات الإدارية والخطابات الاعتيادية' },
  { id: 'contract', label: 'العقود', description: 'عقود الإيجار والمستندات التعاقدية' },
];

export const CATEGORY_LABELS: Record<LetterCategory, string> = {
  proposal: 'عرض / اتفاقية',
  letter: 'خطاب رسمي',
  contract: 'عقد',
};

export interface ProposalStarter {
  id: 'cooperation' | 'pricing_table' | 'blank';
  label: string;
  hint: string;
  build: (company: LetterheadCompany) => Partial<Letter>;
}

const twoPartySigs = (companyName: string, otherParty = 'عن الجهة المستفيدة') => [
  SIGNATURES_OPEN,
  `**عن ${companyName}**`,
  'الاسم:',
  'الصفة:',
  'التوقيع:',
  'الختم:',
  SIGNATURES_SEP,
  `**${otherParty}**`,
  'الاسم:',
  'الصفة:',
  'التوقيع:',
  'الختم:',
  SIGNATURES_CLOSE,
].join('\n');

export const PROPOSAL_STARTERS: ProposalStarter[] = [
  {
    id: 'cooperation',
    label: 'عرض فني ومالي + بنود تعاون',
    hint: 'يشمل التكاليف التفصيلية، الملاحظات الفنية، نسب وبنود التعاون، وخانات الاعتماد والتوقيع للطرفين',
    build: company => ({
      category: 'proposal',
      recipient: 'إلى السادة / ………………………… المحترمين',
      subject: 'عرض بشأن ..............................',
      greeting: 'تحية طيبة وبعد،',
      closing: '',
      signer_name: '',
      signer_title: '',
      body: [
        `# عرض مقدّم من ${company.name}`,
        `تتقدم ${company.name} بهذا العرض بشأن ..............................، وذلك وفق البيانات والتكاليف التالية:`,
        '## أولاً: البيانات والتكاليف',
        '**الكمية الإجمالية: (...) وحدة**',
        '**1. البند الأول**',
        '- سعر الوحدة: 0 دينار ليبي.\n- العدد: 1.\n- الإجمالي: **0 دينار ليبي.**',
        '**إجمالي التكاليف: 0 دينار ليبي.**',
        '### ملاحظات فنية:\n- ..............................',
        '## ثانياً: بنود وآلية التعاون',
        [
          `1. تتولى ${company.name} تنفيذ الأعمال المتفق عليها بالمشاركة مع الجهة المستفيدة.`,
          '2. يتم توزيع الإيرادات بين الطرفين وفق النسب التالية:',
          `   - **60% لصالح ${company.name}.**`,
          '   - **40% لصالح الجهة المشاركة.**',
          '3. تكون مدة الاتفاق خمس (5) سنوات، قابلة للتجديد باتفاق الطرفين.',
        ].join('\n'),
        '## ثالثاً: الاعتماد والتوقيع',
        twoPartySigs(company.name),
      ].join('\n\n'),
    }),
  },
  {
    id: 'pricing_table',
    label: 'عرض أسعار تفصيلي بجدول',
    hint: 'يتضمن جدول تسعير ذكي يحسب الإجمالي تلقائياً مع ملاحظات فنية واعتماد الطرفين',
    build: company => ({
      category: 'proposal',
      recipient: 'إلى السادة / ………………………… المحترمين',
      subject: 'عرض أسعار بشأن ..............................',
      greeting: 'تحية طيبة وبعد،',
      closing: '',
      signer_name: '',
      signer_title: '',
      body: [
        `# عرض أسعار مقدّم من ${company.name}`,
        `يسرّ ${company.name} أن تتقدم إليكم بعرض الأسعار التالي:`,
        '## أولاً: جدول البيانات والتكاليف',
        '| م | البيان | العدد | سعر الوحدة | الإجمالي |\n| 1 | البند الأول | 1 | 0 | 0 |\n|  | الإجمالي |  |  | 0 |',
        '### ملاحظات فنية وشروط:\n- الأسعار بالدينار الليبي.\n- يسري هذا العرض لمدة (30) يوماً من تاريخه.',
        '## ثانياً: الاعتماد والتوقيع',
        twoPartySigs(company.name),
      ].join('\n\n'),
    }),
  },
  {
    id: 'blank',
    label: 'عرض / اتفاقية فارغة',
    hint: 'قالب خفيف للكتابة الحرة أو اللصق المباشر من مستند أو من الذكاء الاصطناعي',
    build: company => ({
      category: 'proposal',
      recipient: 'إلى السادة / ………………………… المحترمين',
      subject: '',
      greeting: 'تحية طيبة وبعد،',
      closing: '',
      signer_name: '',
      signer_title: '',
      body: `# عرض مقدّم من ${company.name}\n\n`,
    }),
  },
];

export interface EditorSnippet {
  id: string;
  label: string;
  description: string;
  markup: string;
}

export function buildEditorSnippets(companyName = 'الشركة'): EditorSnippet[] {
  return [
    {
      id: 'cost_item',
      label: 'بند تكلفة تفصيلي',
      description: 'عنوان البند مع سعر الوحدة والعدد والإجمالي',
      markup: '**1. وصف البند**\n- سعر الوحدة: 0 دينار ليبي.\n- العدد: 1.\n- الإجمالي: **0 دينار ليبي.**',
    },
    {
      id: 'total_line',
      label: 'سطر إجمالي التكاليف',
      description: 'شريط إبراز للإجمالي النهائي',
      markup: '**إجمالي التكاليف: 0 دينار ليبي.**',
    },
    {
      id: 'tech_notes',
      label: 'ملاحظات فنية',
      description: 'عنوان فرعي وقائمة ملاحظات',
      markup: '### ملاحظات فنية:\n- ',
    },
    {
      id: 'coop_clauses',
      label: 'بنود وآلية التعاون',
      description: 'بنود مرقمة مع نسب متداخلة',
      markup: `## ثانياً: بنود وآلية التعاون\n\n1. \n2. يتم توزيع الإيرادات وفق النسب التالية:\n   - **60% لصالح ${companyName}.**\n   - **40% لصالح الطرف الثاني.**`,
    },
    {
      id: 'note_box',
      label: 'ملاحظة / تنبيه مميز',
      description: 'صندوق تنبيه جانبي ملون',
      markup: '> ملاحظة هامة: ',
    },
    {
      id: 'dual_sigs',
      label: 'كتلة اعتماد وتوقيع الطرفين',
      description: 'جدول توقيعات وختم لجهتين جنباً إلى جنب',
      markup: `## الاعتماد والتوقيع\n\n${twoPartySigs(companyName)}`,
    },
  ];
}
