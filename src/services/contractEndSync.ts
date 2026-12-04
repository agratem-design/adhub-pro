import { supabase } from '@/integrations/supabase/client';

/**
 * مزامنة نهاية العقد مع إيقاف لوحاته:
 * - إذا أُوقفت كل لوحات العقد (لم يبقَ شيء في billboard_ids) تصبح نهاية العقد = آخر يوم محسوب (اليوم السابق لآخر إيقاف)،
 *   وتُحفظ النهاية الأصلية مرة واحدة في system_settings.
 * - إذا استُؤنفت أو أُلغي إيقاف لوحة، تُعاد النهاية الأصلية.
 * تعمل لأي عقد، سواء أُوقف كلياً أو أُوقفت لوحاته واحدة تلو الأخرى.
 */

const settingKey = (contractNumber: number) => `contract_full_stop_original_end:${contractNumber}`;
const day = (v: unknown) => String(v || '').slice(0, 10);
/** نهاية العقد = آخر يوم محسوب = اليوم السابق لتاريخ الإيقاف (تاريخ الإيقاف أول يوم لا يُحسب) */
export const lastChargedDay = (pauseDate: string) => {
  const d = new Date(`${day(pauseDate)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
};
const hasBoards = (ids: unknown) => String(ids || '').split(',').some(s => Number(s.trim()) > 0);

async function readContract(contractNumber: number) {
  const { data, error } = await supabase.from('Contract')
    .select('"End Date",billboard_ids').eq('Contract_Number', contractNumber).maybeSingle();
  if (error) throw error;
  return data as { 'End Date': string | null; billboard_ids: string | null } | null;
}

async function readOriginalEnd(contractNumber: number): Promise<string | null> {
  const { data, error } = await supabase.from('system_settings')
    .select('setting_value').eq('setting_key', settingKey(contractNumber)).maybeSingle();
  if (error) throw error;
  return (data as { setting_value: string | null } | null)?.setting_value || null;
}

async function writeOriginalEnd(contractNumber: number, value: string | null) {
  const { error } = await supabase.from('system_settings').upsert(
    { setting_key: settingKey(contractNumber), setting_value: value, category: 'contracts', description: 'نهاية العقد قبل إيقاف كل لوحاته' } as never,
    { onConflict: 'setting_key' },
  );
  if (error) throw error;
}

async function setContractEnd(contractNumber: number, endDate: string) {
  const { error } = await supabase.from('Contract').update({ 'End Date': endDate } as never).eq('Contract_Number', contractNumber);
  if (error) throw error;
}

/** بعد إيقاف لوحة: إن أصبحت كل اللوحات موقوفة تُقصَّر نهاية العقد. يُعيد النهاية الجديدة أو null */
export async function shortenContractEndIfFullyPaused(contractNumber: number): Promise<string | null> {
  const contract = await readContract(contractNumber);
  if (!contract || hasBoards(contract.billboard_ids)) return null;
  const { data, error } = await supabase.from('paused_billboards' as never)
    .select('pause_date,lifecycle_state').eq('contract_number', contractNumber);
  if (error) throw error;
  const latestPause = ((data as unknown as { pause_date: string | null; lifecycle_state: string | null }[]) || [])
    .filter(p => p.pause_date && p.lifecycle_state !== 'cancelled' && p.lifecycle_state !== 'resumed')
    .map(p => day(p.pause_date))
    .reduce((max, d) => (d > max ? d : max), '');
  const newEnd = latestPause ? lastChargedDay(latestPause) : '';
  const currentEnd = day(contract['End Date']);
  if (!newEnd || newEnd === currentEnd) return null;
  // النهاية الأصلية تُحفظ مرة واحدة فقط (لا نكتب فوقها بنهاية مقصّرة سابقاً)
  if (!(await readOriginalEnd(contractNumber))) await writeOriginalEnd(contractNumber, currentEnd);
  await setContractEnd(contractNumber, newEnd);
  return newEnd;
}

/** بعد استئناف لوحة أو إلغاء إيقافها: إعادة نهاية العقد الأصلية إن كانت قد قُصّرت */
export async function restoreContractEndAfterResume(contractNumber: number): Promise<string | null> {
  const original = await readOriginalEnd(contractNumber);
  if (!original) return null;
  const contract = await readContract(contractNumber);
  if (!contract || !hasBoards(contract.billboard_ids)) return null;
  await setContractEnd(contractNumber, original);
  // أرشفة لا حذف: نفرغ القيمة ويبقى السجل
  await writeOriginalEnd(contractNumber, null);
  return original;
}

/** نسخة آمنة لا توقف العملية الأصلية إن فشلت المزامنة */
export async function syncContractEndSafely(contractNumber: number, action: 'paused' | 'resumed') {
  try {
    return action === 'paused'
      ? await shortenContractEndIfFullyPaused(contractNumber)
      : await restoreContractEndAfterResume(contractNumber);
  } catch (e) {
    console.warn('تعذر مزامنة نهاية العقد مع الإيقاف:', e);
    return null;
  }
}
