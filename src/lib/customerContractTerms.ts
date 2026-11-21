export interface CustomerContractTerm {
  id: string;
  baseTermId: string | null;
  title: string;
  content: string;
}

export interface StandardContractTerm {
  id: string;
  term_title: string;
  term_content: string;
  term_order: number;
  is_active: boolean;
  font_size: number;
}

type TermText = Pick<CustomerContractTerm, 'title' | 'content'>;

function plainContractText(text: string) {
  return text
    .replace(/(\*{2,3}|__)(?=\S)([^\n]+?)(?<=\S)\1/g, '$2')
    .replace(/(^|[\s(])\*(?=\S)([^*\n]+?)(?<=\S)\*(?=$|[\s،,.;:!?؟)])/gm, '$1$2')
    .replace(/^([ \t]*)\*[ \t]+/gm, '$1• ')
    .trim();
}

export function formatContractTermsText(terms: TermText[]) {
  return terms.map(term => {
    const title = term.title.trim().replace(/\s*\n\s*/g, ' ');
    const content = term.content.trim().replace(/^(\s*)(?=\\*#{1,6}\s)/gm, '$1\\');
    return `## ${title}\n${content}`;
  }).join('\n\n');
}

export function parseContractTermsText(text: string): TermText[] {
  const terms: TermText[] = [];
  let current: TermText | undefined;
  const markdown = /^#{1,6}\s+(.+)$/;
  const clause = /^(المقدمة|(?:البند|المادة)\s+[^:：]+?)(?:\s*[:：]\s*(.*))?$/;
  const numbered = /^([0-9٠-٩۰-۹]+)[.)\-–ـ]\s+(.+)$/;
  const lines = text.replace(/\r\n?/g, '\n').trim()
    .replace(/^```(?:markdown|md|text)?[ \t]*\n([\s\S]*?)\n```$/i, '$1').split('\n');
  const hasMarkdownHeadings = lines.some(line => markdown.test(line.trim()));
  const normalizeHeading = (line: string) =>
    line.replace(/^\*\*(.+?)\*\*\s*[:：]?\s*(.*)$/, (_, title: string, content: string) =>
      `${title.trim().replace(/[:：]$/, '')}: ${content}`);
  for (const line of lines) {
    const heading = line.trim();
    if (/^(?:-{3,}|\*{3,}|_{3,})$/.test(heading)) continue;
    const markdownMatch = heading.match(markdown);
    const clauseMatch = !hasMarkdownHeadings && normalizeHeading(heading).match(clause);
    const numberMatch = !hasMarkdownHeadings && !clauseMatch ? heading.match(numbered) : null;
    const titleMatch = markdownMatch || clauseMatch || numberMatch?.[2].match(/^([^:：]+?)(?:\s*[:：]\s*(.*))?$/);
    if (titleMatch) {
      const [, title, content = ''] = titleMatch;
      current = { title: plainContractText(title).replace(/[:：]$/, '').trimEnd(), content };
      terms.push(current);
    } else if (current) {
      current.content += '\n' + (hasMarkdownHeadings ? line.replace(/^(\s*)\\(?=\\*#{1,6}\s)/, '$1') : line);
    } else if (heading) {
      return [];
    }
  }
  return terms.map(term => ({ ...term, content: plainContractText(term.content) }));
}

export function mergePastedContractTerms(
  pasted: TermText[], base: StandardContractTerm[], custom: CustomerContractTerm[], newId: () => string,
): CustomerContractTerm[] {
  const titleKey = (title: string) => title.trim().replace(/[:：]$/, '').replace(/\s+/g, ' ');
  const effective = [
    ...base.map(term => custom.find(item => item.baseTermId === term.id) ?? {
      id: term.id, baseTermId: term.id, title: term.term_title, content: term.term_content,
    }),
    ...custom.filter(term => !term.baseTermId),
  ];
  const merged = new Map(custom.map(term => [term.id, term]));
  const used = new Set<string>();
  for (const term of pasted) {
    const title = titleKey(term.title);
    const matches = effective.filter(item => !used.has(item.id) && (
      titleKey(item.title) === title || base.some(original => original.id === item.baseTermId && titleKey(original.term_title) === title)
    ));
    const matched = matches.find(item => titleKey(item.title) === title && item.content.trim() === term.content)
      ?? (matches.length === 1 ? matches[0] : undefined);
    if (matched) used.add(matched.id);
    if (matched && matched.title.trim() === term.title && matched.content.trim() === term.content) continue;
    const id = matched?.id ?? newId();
    merged.set(id, { id, baseTermId: matched?.baseTermId ?? null, ...term });
  }
  return merged.size === custom.length && custom.every(term => merged.get(term.id) === term) ? custom : [...merged.values()];
}

export function readCustomerContractTerms(value: unknown): CustomerContractTerm[] {
  if (!Array.isArray(value)) return [];
  return value.filter(term => term && typeof term.id === 'string'
    && (term.baseTermId === null || typeof term.baseTermId === 'string')
    && typeof term.title === 'string' && typeof term.content === 'string');
}

export function applyCustomerContractTerms(base: StandardContractTerm[], custom: CustomerContractTerm[]): StandardContractTerm[] {
  if (!custom.length) return base;
  const overrides = new Map(custom.filter(term => term.baseTermId !== null).map(term => [term.baseTermId, term]));
  const lastOrder = Math.max(0, ...base.map(term => term.term_order ?? 0));
  return [
    ...base.map(term => {
      const override = overrides.get(term.id);
      return override ? { ...term, term_title: override.title, term_content: override.content } : term;
    }),
    ...custom.filter(term => term.baseTermId === null).map((term, index) => ({
      id: term.id, term_title: term.title, term_content: term.content,
      term_order: lastOrder + index + 1, is_active: true, font_size: 42,
    })),
  ];
}
