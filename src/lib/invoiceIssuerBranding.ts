import type { LetterheadCompany } from '@/services/correspondence';
import { isClassicTemplate } from '@/services/letterheadTemplates';

/** Match the effective name visibility used by correspondence letterheads. */
export function invoiceIssuerCompanyNameVisible(company: Pick<LetterheadCompany, 'show_company_name' | 'logo_url' | 'template'>): boolean {
  return company.show_company_name !== false && (!company.logo_url || !isClassicTemplate(company.template));
}
