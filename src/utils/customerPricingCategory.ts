import { supabase } from '@/integrations/supabase/client';

export type CustomerCategorySource = 'contract' | 'offer' | 'customer';
export interface CustomerCategoryResult { category: string; source: CustomerCategorySource; }

export const CUSTOMER_CATEGORY_SOURCE_LABEL: Record<CustomerCategorySource, string> = {
  contract: 'آخر عقد للزبون',
  offer: 'آخر عرض للزبون',
  customer: 'بطاقة الزبون',
};

/**
 * الفئة السعرية التي تُطبَّق تلقائياً عند اختيار زبون في العقد أو العرض.
 * - prefer = 'contract' (العقود): آخر عقد ← فئة بطاقة الزبون ← آخر عرض.
 * - prefer = 'latest' (الافتراضي، العروض): الأحدث بين آخر عقد وآخر عرض ← فئة بطاقة الزبون.
 * إن لم يوجد شيء تُعاد null ويبقى للمستدعي تطبيق الفئة الافتراضية.
 */
export async function fetchCustomerPricingCategoryDetailed(
  customerId?: string | null,
  customerName?: string | null,
  options: { prefer?: 'contract' | 'latest' } = {},
): Promise<CustomerCategoryResult | null> {
  const name = (customerName || '').replace(/[,()"']/g, ' ').trim();
  if (!customerId && !name) return null;

  const lastContract = async () => {
    const base = () => supabase.from('Contract')
      .select('customer_category, "Contract Date", Contract_Number')
      .not('customer_category', 'is', null)
      .order('Contract_Number', { ascending: false })
      .limit(1);
    let row: any = null;
    if (customerId) row = (await base().eq('customer_id', customerId).maybeSingle()).data;
    if (!row && name) row = (await base().ilike('Customer Name', name).maybeSingle()).data;
    const category = String(row?.customer_category || '').trim();
    return category ? { category, date: String(row['Contract Date'] || '') } : null;
  };

  const lastOffer = async () => {
    const base = () => supabase.from('offers')
      .select('pricing_category, created_at')
      .not('pricing_category', 'is', null)
      .order('created_at', { ascending: false })
      .limit(1);
    let row: any = null;
    if (customerId) row = (await base().eq('customer_id', customerId).maybeSingle()).data;
    if (!row && name) row = (await base().ilike('customer_name', name).maybeSingle()).data;
    const category = String(row?.pricing_category || '').trim();
    return category ? { category, date: String(row.created_at || '').slice(0, 10) } : null;
  };

  const cardCategory = async () => {
    if (!customerId) return null;
    const { data } = await supabase.from('customers').select('pricing_category').eq('id', customerId).maybeSingle();
    const category = String(data?.pricing_category || '').trim();
    return category || null;
  };

  const [contract, offer, card] = await Promise.all([lastContract(), lastOffer(), cardCategory()]);

  if (options.prefer === 'contract') {
    if (contract) return { category: contract.category, source: 'contract' };
    if (card) return { category: card, source: 'customer' };
    if (offer) return { category: offer.category, source: 'offer' };
    return null;
  }

  const latest = contract && offer ? (offer.date > contract.date ? 'offer' : 'contract') : contract ? 'contract' : offer ? 'offer' : null;
  if (latest === 'contract') return { category: contract!.category, source: 'contract' };
  if (latest === 'offer') return { category: offer!.category, source: 'offer' };
  if (card) return { category: card, source: 'customer' };
  return null;
}

export async function fetchCustomerPricingCategory(
  customerId?: string | null,
  customerName?: string | null,
  options: { prefer?: 'contract' | 'latest' } = {},
): Promise<string | null> {
  return (await fetchCustomerPricingCategoryDetailed(customerId, customerName, options))?.category ?? null;
}
