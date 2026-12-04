import { supabase } from '@/integrations/supabase/client';
import { syncContractEndSafely } from '@/services/contractEndSync';

/**
 * آثار الإيقاف على بقية حقول العقد.
 * إجراءات قاعدة البيانات (إيقاف/استئناف/تعديل إيقاف) تعدّل Total و Total Rent و Remaining فقط،
 * فنكمل هنا ما يتبع الإجمالي حتى يبقى العقد متسقاً محاسبياً:
 *  1. رسوم التشغيل (fee) تتبع صافي الإيجار (Total Rent) بنفس النسبة، لأنها تُحسب في تعديل العقد كنسبة منه.
 *  2. جدول الدفعات (installments_data) يُعدَّل ليساوي مجموعه الإجمالي الجديد: الخصم من آخر الدفعات أولاً،
 *     والزيادة (عند الاستئناف) تُضاف إلى آخر دفعة.
 *  3. نهاية العقد تُقصَّر عند إيقاف كل لوحاته وتُعاد عند الاستئناف (contractEndSync).
 */

export type PauseAction = 'paused' | 'resumed' | 'edited';

export interface Installment {
  amount: number;
  dueDate?: string;
  description?: string;
  paymentType?: string;
  [key: string]: unknown;
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const num = (v: unknown) => Number(String(v ?? '0').replace(/,/g, '')) || 0;

export function parseInstallments(raw: unknown): Installment[] {
  try {
    const value = typeof raw === 'string' ? JSON.parse(raw || '[]') : raw;
    return Array.isArray(value) ? value.map(i => ({ ...i, amount: num(i?.amount) })) : [];
  } catch {
    return [];
  }
}

/**
 * يجعل مجموع الدفعات = الإجمالي المستهدف.
 * النقص يُخصم من آخر الدفعات (الأبعد استحقاقاً) وتُحذف الدفعة التي تصبح صفراً؛ الزيادة تُضاف لآخر دفعة.
 * يُعيد null إن لم يلزم تغيير.
 */
export function fitInstallmentsToTotal(installments: Installment[], target: number, fallbackDueDate = ''): Installment[] | null {
  const goal = round2(Math.max(0, target));
  const sum = round2(installments.reduce((s, i) => s + num(i.amount), 0));
  const diff = round2(goal - sum);
  if (Math.abs(diff) < 0.01) return null;
  const sorted = installments.map((inst, index) => ({ inst, index }))
    .sort((a, b) => String(a.inst.dueDate || '').localeCompare(String(b.inst.dueDate || '')) || a.index - b.index)
    .map(x => ({ ...x.inst }));
  if (diff > 0) {
    if (!sorted.length) return [{ amount: goal, dueDate: fallbackDueDate, description: 'الدفعة 1', paymentType: 'نهاية العقد' }];
    sorted[sorted.length - 1].amount = round2(num(sorted[sorted.length - 1].amount) + diff);
    return sorted;
  }
  let reduce = -diff;
  for (let i = sorted.length - 1; i >= 0 && reduce > 0; i--) {
    const take = Math.min(num(sorted[i].amount), reduce);
    sorted[i].amount = round2(num(sorted[i].amount) - take);
    reduce = round2(reduce - take);
  }
  return sorted.filter(i => num(i.amount) > 0);
}

export interface OperatingFeeRates { regular: number; partnership: number }

/**
 * رسوم التشغيل بعد تغيّر الإيجار — نفس منطق صفحة تعديل العقد:
 * الرسوم = نسبة التشغيل × صافي إيجار الشركة (بعد خصم تكلفة لوحات الصديق والخدمات) + نسبة الشراكة × إيجار لوحات الشراكة.
 * الإيقاف لا يمس الخدمات ولا تكلفة الصديق، فيتغيّر صافي الإيجار بمقدار تغيّر الإيجار تماماً،
 * وتتغيّر الرسوم بهذا المقدار × نسبته (لا بالتناسب مع الإجمالي، حتى لا تتأثر تكلفة الصديق).
 */
export function operatingFeeAfterRentChange(fee: number, regularDelta: number, partnershipDelta: number, rates: OperatingFeeRates): number {
  return round2(Math.max(0, fee + regularDelta * rates.regular / 100 + partnershipDelta * rates.partnership / 100));
}

/** نسب التشغيل المحفوظة في العقد (الافتراضي 3% كما في تعديل العقد) */
export function operatingFeeRatesOf(contract: Record<string, unknown>): OperatingFeeRates {
  const rate = (v: unknown) => (v === null || v === undefined || v === '' ? 3 : num(v));
  return { regular: rate(contract.operating_fee_rate), partnership: rate(contract.partnership_operating_fee_rate) };
}

/** هل اللوحات لوحات شراكة (رسومها بنسبة الشراكة) */
export async function partnershipBoardIds(billboardIds: Array<number | string>): Promise<Set<string>> {
  const ids = billboardIds.map(Number).filter(n => n > 0);
  if (!ids.length) return new Set();
  const { data, error } = await supabase.from('billboards').select('ID,is_partnership').in('ID', ids);
  if (error) throw error;
  return new Set(((data || []) as { ID: number; is_partnership: boolean | null }[]).filter(b => b.is_partnership).map(b => String(b.ID)));
}

interface ContractMoney { Total: number; rent: number; fee: number; installmentsRaw: unknown; endDate: string; rates: OperatingFeeRates }

async function readMoney(contractNumber: number): Promise<ContractMoney | null> {
  const { data, error } = await supabase.from('Contract')
    .select('"Total","Total Rent",fee,installments_data,"End Date",operating_fee_rate,partnership_operating_fee_rate').eq('Contract_Number', contractNumber).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const row = data as Record<string, unknown>;
  return { Total: num(row.Total), rent: num(row['Total Rent']), fee: num(row.fee), installmentsRaw: row.installments_data, endDate: String(row['End Date'] || '').slice(0, 10), rates: operatingFeeRatesOf(row) };
}

/** يطبّق آثار تغيّر الإجمالي (الرسوم + الدفعات) بعد عملية إيقاف. لا يرمي خطأ: العملية الأصلية تمت بالفعل */
async function applyTotalChange(contractNumber: number, before: ContractMoney, billboardId?: number | null) {
  const after = await readMoney(contractNumber);
  if (!after) return;
  const updates: Record<string, unknown> = {};
  // تغيّر صافي الإيجار، وإن لم يُسجَّل صافي الإيجار فتغيّر الإجمالي (الإيقاف لا يغيّر الخدمات)
  const delta = before.rent > 0 || after.rent > 0 ? after.rent - before.rent : after.Total - before.Total;
  if (Math.abs(delta) >= 0.01) {
    const isPartnership = billboardId ? (await partnershipBoardIds([billboardId])).has(String(billboardId)) : false;
    const fee = operatingFeeAfterRentChange(before.fee, isPartnership ? 0 : delta, isPartnership ? delta : 0, before.rates);
    if (Math.abs(fee - before.fee) >= 0.01) updates.fee = String(fee);
  }
  // مطابقة الدفعات مع الإجمالي الحالي (تصلح أيضاً أي عدم تطابق سابق)
  const fitted = fitInstallmentsToTotal(parseInstallments(after.installmentsRaw), after.Total, after.endDate);
  if (fitted) updates.installments_data = typeof after.installmentsRaw === 'string' || after.installmentsRaw == null ? JSON.stringify(fitted) : fitted;
  if (!Object.keys(updates).length) return;
  const { error } = await supabase.from('Contract').update(updates as never).eq('Contract_Number', contractNumber);
  if (error) throw error;
}

/**
 * تشغيل عملية إيقاف/استئناف/تعديل مع آثارها على العقد.
 * يُقرأ الإجمالي والرسوم قبل العملية، ثم تُطبَّق الآثار بعد نجاحها.
 */
export interface PauseTarget { contractNumber: number | null; billboardId?: number | null }

export async function runWithPauseEffects<T>(target: PauseTarget | null, action: PauseAction, operation: () => Promise<T>): Promise<T> {
  const contractNumber = target?.contractNumber;
  const before = contractNumber ? await readMoney(contractNumber).catch(() => null) : null;
  const result = await operation();
  if (contractNumber && before) {
    try { await applyTotalChange(contractNumber, before, target?.billboardId); }
    catch (e) { console.warn('تعذر تحديث رسوم التشغيل/الدفعات بعد الإيقاف:', e); }
  }
  if (contractNumber && action !== 'edited') await syncContractEndSafely(contractNumber, action === 'paused' ? 'paused' : 'resumed');
  return result;
}

/** العقد واللوحة لسجل إيقاف (للاستئناف والتعديل حيث يُعرف السجل فقط) */
export async function pauseTargetOf(pauseId: string): Promise<PauseTarget | null> {
  const { data } = await supabase.from('paused_billboards' as never).select('contract_number,billboard_id').eq('id', pauseId).maybeSingle();
  const row = data as { contract_number?: number; billboard_id?: number } | null;
  const contractNumber = Number(row?.contract_number || 0);
  return contractNumber > 0 ? { contractNumber, billboardId: Number(row?.billboard_id || 0) || null } : null;
}
