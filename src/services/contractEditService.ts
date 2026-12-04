import { supabase } from '@/integrations/supabase/client';
import { runWithPauseEffects } from '@/services/contractPauseEffects';

type RpcError = { message?: string; code?: string };
type RpcResult = { data: unknown; error: RpcError | null };
type RpcClient = { rpc: (name: string, args: Record<string, unknown>) => Promise<RpcResult> };
const rpcClient = supabase as unknown as RpcClient;
export type PauseAtomicResult = { success: boolean; pauseRefund: number; newBillboardIds: string[]; pauseId?: string };

/** No client-side fallback: a partial financial save is never a successful save. */
export async function saveContractEditAtomic(contractNumber: string, updates: Record<string, unknown>, revision: number, taskTypes: Record<string, boolean> = {}) {
  const { data, error } = await rpcClient.rpc('save_contract_edit_atomic', {
    p_contract_number: Number(contractNumber), p_updates: updates,
    p_expected_revision: revision, p_task_types: taskTypes,
  });
  if (error) {
    if (error.message?.includes('CONTRACT_VERSION_CONFLICT')) throw new Error('تغيّر العقد منذ فتح الصفحة. أعد تحميله قبل الحفظ.');
    if (error.code === 'PGRST202') throw new Error('يلزم تطبيق تحديث قاعدة البيانات الخاص بحفظ العقود قبل استخدام الحفظ الجديد.');
    if (error.message?.includes('INSTALLED_BILLBOARD_REQUIRES_PAUSE')) throw new Error('اللوحة مركبة؛ استخدم الإيقاف لحفظ تكاليف التركيب والطباعة على الزبون.');
    if (error.message?.includes('INVALID_INSTALLMENTS')) throw new Error('بيانات الدفعات غير صالحة.');
    if (error.message?.includes('INSTALLMENTS_MISMATCH')) throw new Error('مجموع الدفعات لا يساوي إجمالي العقد.');
    if (error.message?.includes('INVALID_TOTAL')) throw new Error('إجمالي العقد غير صالح.');
    throw new Error(error.message || error.code || 'فشل حفظ التعديلات');
  }
  const custName = (updates['Customer Name'] ?? updates.customer_name) as string | undefined;
  const custId = (updates.customer_id ?? updates.customerId) as string | undefined;
  if (custName !== undefined || custId !== undefined) {
    const compUpdates: { customer_name?: string; customer_id?: string } = {};
    if (custName !== undefined) compUpdates.customer_name = custName;
    if (custId !== undefined) compUpdates.customer_id = custId;
    try {
      await supabase.from('composite_tasks').update(compUpdates).eq('contract_id', Number(contractNumber));
    } catch (e) {
      console.warn('Failed to sync composite_tasks customer after atomic edit:', e);
    }
  }

  return data;
}

export async function executePauseAtomic(contractNumber: number, billboardId: number, pauseDate: string, notes = '', refund: number | null = null, expectedRevision?: number): Promise<PauseAtomicResult> {
  // الإجراء يعدّل الإجمالي؛ الرسوم والدفعات ونهاية العقد تتبعه (contractPauseEffects)
  const data = await runWithPauseEffects({ contractNumber, billboardId }, 'paused', async () => {
    const { data, error } = await rpcClient.rpc('pause_contract_billboard_atomic', {
      p_contract_number: contractNumber, p_billboard_id: billboardId,
      p_pause_date: pauseDate, p_notes: notes, p_manual_refund: refund, p_expected_revision: expectedRevision ?? null,
    });
    if (error) throw error;
    return data;
  });
  window.dispatchEvent(new CustomEvent('paused-billboards-changed', { detail: { contractNumber, billboardId, action: 'paused' } }));
  return data as PauseAtomicResult;
}

export async function isContractBoardInstalled(contractNumber: number, billboardId: number): Promise<boolean> {
  const { data, error } = await rpcClient.rpc('contract_board_is_installed', { p_contract: contractNumber, p_board: billboardId });
  if (error) throw error;
  return data === true;
}
