import { describe, expect, it } from 'vitest';
import { invoiceIssuerCompanyNameVisible } from '@/lib/invoiceIssuerBranding';

describe('invoice correspondence company name', () => {
  it('respects an explicitly hidden name even without a logo', () => {
    expect(invoiceIssuerCompanyNameVisible({ show_company_name: false, template: 'r01', logo_url: '/logo.svg' })).toBe(false);
    expect(invoiceIssuerCompanyNameVisible({ show_company_name: false, template: 'r01', logo_url: '' })).toBe(false);
  });
  it('matches the classic correspondence layout which shows only the logo', () => {
    expect(invoiceIssuerCompanyNameVisible({ show_company_name: true, template: 'classic', logo_url: '/logo.svg' })).toBe(false);
  });
  it('shows an enabled name in supported templates and when no logo exists', () => {
    expect(invoiceIssuerCompanyNameVisible({ show_company_name: true, template: 'r01', logo_url: '/logo.svg' })).toBe(true);
    expect(invoiceIssuerCompanyNameVisible({ show_company_name: true, template: 'classic', logo_url: '' })).toBe(true);
  });
});
