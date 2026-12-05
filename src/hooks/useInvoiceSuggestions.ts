/**
 * اقتراحات الإدخالات السابقة لفواتير المبيعات والمشتريات:
 * أسماء الأصناف (مع آخر وحدة وسعر)، الوحدات، ومسميات الفواتير.
 */
import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';

export const DEFAULT_INVOICE_UNITS = ['قطعة', 'متر', 'متر مربع', 'كيلو', 'لفة', 'رول', 'علبة', 'كرتون', 'لتر', 'طن', 'حبة', 'عدد'];

export interface PreviousItemInfo {
  unit?: string;
  unit_price?: number;
}

export interface InvoiceSuggestions {
  itemNames: string[];
  units: string[];
  invoiceNames: string[];
  /** آخر وحدة/سعر لكل صنف (المفتاح: الاسم بعد التنظيف) */
  itemInfo: Record<string, PreviousItemInfo>;
}

const EMPTY: InvoiceSuggestions = { itemNames: [], units: DEFAULT_INVOICE_UNITS, invoiceNames: [], itemInfo: {} };

export const normalizeItemKey = (s: string) => s.trim().replace(/\s+/g, ' ');

let cache: { at: number; data: InvoiceSuggestions } | null = null;

async function loadSuggestions(): Promise<InvoiceSuggestions> {
  const db = supabase as any;
  const [salesRes, purchItemsRes, purchRes] = await Promise.all([
    db.from('sales_invoices').select('invoice_name, items, created_at').order('created_at', { ascending: true }).limit(1000),
    db.from('purchase_invoice_items').select('item_name, unit, unit_price, created_at').order('created_at', { ascending: true }).limit(3000),
    db.from('purchase_invoices').select('invoice_name, created_at').order('created_at', { ascending: true }).limit(1000),
  ]);

  // الأحدث يكتب فوق الأقدم في itemInfo
  const rows: { name: string; unit?: string; price?: number; at: string }[] = [];
  for (const inv of salesRes.data || []) {
    let items: any[] = [];
    try { items = typeof inv.items === 'string' ? JSON.parse(inv.items) : (inv.items || []); } catch { items = []; }
    for (const it of Array.isArray(items) ? items : []) {
      const name = it?.item_name || it?.description;
      if (name) rows.push({ name, unit: it.unit, price: Number(it.unit_price) || undefined, at: inv.created_at || '' });
    }
  }
  for (const it of purchItemsRes.data || []) {
    if (it.item_name) rows.push({ name: it.item_name, unit: it.unit, price: Number(it.unit_price) || undefined, at: it.created_at || '' });
  }
  rows.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));

  const itemInfo: Record<string, PreviousItemInfo> = {};
  const unitSet = new Set<string>(DEFAULT_INVOICE_UNITS);
  for (const r of rows) {
    const key = normalizeItemKey(String(r.name));
    if (!key) continue;
    const prev = itemInfo[key] || {};
    itemInfo[key] = { unit: r.unit || prev.unit, unit_price: r.price ?? prev.unit_price };
    if (r.unit && String(r.unit).trim()) unitSet.add(String(r.unit).trim());
  }

  const nameSet = new Set<string>();
  for (const r of [...(salesRes.data || []), ...(purchRes.data || [])]) {
    const n = r?.invoice_name && String(r.invoice_name).trim();
    if (n) nameSet.add(n);
  }

  return {
    itemNames: Object.keys(itemInfo).reverse(), // الأحدث أولاً تقريباً
    units: [...unitSet],
    invoiceNames: [...nameSet].reverse(),
    itemInfo,
  };
}

export function useInvoiceSuggestions(open: boolean): InvoiceSuggestions {
  const [data, setData] = useState<InvoiceSuggestions>(cache?.data || EMPTY);
  useEffect(() => {
    if (!open) return;
    // اعرض المخزّن فوراً ثم أعد التحميل لتظهر آخر الإدخالات المحفوظة
    if (cache) setData(cache.data);
    let alive = true;
    loadSuggestions()
      .then((d) => { cache = { at: Date.now(), data: d }; if (alive) setData(d); })
      .catch((e) => console.warn('invoice suggestions load failed', e));
    return () => { alive = false; };
  }, [open]);
  return data;
}

/** يُستدعى بعد حفظ فاتورة لتحديث الاقتراحات في المرة القادمة */
export function invalidateInvoiceSuggestions() { cache = null; }
