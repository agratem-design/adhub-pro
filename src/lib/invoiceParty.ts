import { supabase } from '@/integrations/supabase/client';

/** بيانات الزبون/المورد للطباعة (الشركة والهاتف) من بطاقة الزبون */
export async function fetchInvoiceParty(id?: string | null): Promise<{ company: string; phone: string } | null> {
  if (!id) return null;
  try {
    const { data } = await (supabase as any).from('customers').select('company, phone').eq('id', id).maybeSingle();
    if (!data) return null;
    return { company: (data.company || '').trim(), phone: (data.phone || '').trim() };
  } catch {
    return null;
  }
}
