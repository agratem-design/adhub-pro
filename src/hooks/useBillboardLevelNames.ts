import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

export interface BillboardLevelInfo {
  level_code: string;
  level_name: string;
  sort_order: number;
}

/** مستويات اللوحات مرتبة حسب sort_order مع أسمائها (لقوائم الاختيار). */
export function useBillboardLevelInfo() {
  return useQuery({
    queryKey: ['billboard-levels-info'],
    staleTime: 5 * 60 * 1000,
    queryFn: async (): Promise<BillboardLevelInfo[]> => {
      const { data, error } = await supabase
        .from('billboard_levels')
        .select('level_code, level_name, sort_order')
        .order('sort_order', { ascending: true });
      if (error) throw error;
      return (data || []) as BillboardLevelInfo[];
    },
  });
}

/** يرتب أكواد المستويات حسب sort_order (غير المعروفة في النهاية) ويعيد اسم كل مستوى. */
export function orderLevelCodes(codes: string[], info: BillboardLevelInfo[] | undefined) {
  const order = new Map((info || []).map(l => [l.level_code, l.sort_order]));
  const names = new Map((info || []).map(l => [l.level_code, l.level_name]));
  const list = Array.from(new Set(codes.filter(c => c && String(c).trim())));
  list.sort((a, b) => (order.get(a) ?? 9999) - (order.get(b) ?? 9999) || a.localeCompare(b));
  return list.map(code => ({ code, name: names.get(code) || '' }));
}
