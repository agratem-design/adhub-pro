import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { readCustomerContractTerms, type StandardContractTerm } from '@/lib/customerContractTerms';

export const customerContractTermsKey = ['customer-contract-terms'] as const;

export function useStandardContractTerms(enabled: boolean) {
  return useQuery({
    queryKey: ['contract-terms', 'active'],
    enabled,
    staleTime: 0,
    queryFn: async (): Promise<StandardContractTerm[]> => {
      const { data, error } = await supabase.from('contract_terms')
        .select('id, term_title, term_content, term_order, is_active, font_size')
        .eq('is_active', true)
        .order('term_order', { ascending: true });
      if (error) throw error;
      return (data || []).map(term => ({ ...term, term_order: term.term_order ?? 0, is_active: true, font_size: term.font_size || 42 }));
    },
  });
}

export function useCustomerContractTerms(customerId: string | undefined, name: string, enabled: boolean) {
  return useQuery({
    queryKey: [...customerContractTermsKey, customerId || '', customerId ? '' : name],
    enabled,
    staleTime: 0,
    queryFn: async () => {
      if (!customerId && !name) return [];
      const query = supabase.from('customers').select('contract_term_overrides');
      const { data, error } = customerId
        ? await query.eq('id', customerId).maybeSingle()
        : await query.eq('name', name).limit(2);
      if (error) {
        // Allow older installations to keep printing standard terms until the migration is applied.
        if ((error.code === '42703' || error.code === 'PGRST204') && error.message.includes('contract_term_overrides')) return [];
        throw error;
      }
      const customer = Array.isArray(data) ? (data.length === 1 ? data[0] : undefined) : data;
      return readCustomerContractTerms(customer?.contract_term_overrides);
    },
  });
}
