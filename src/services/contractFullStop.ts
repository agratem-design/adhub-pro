import { supabase } from '@/integrations/supabase/client';
import { parsePriceSnapshot, priceId } from '@/utils/contractEditMoney';
import { calculateRemainingBillboardValue, roundPauseRefundUp } from '@/utils/contractBillboardCalculations';
import { executeQuickPause } from '@/services/contractBillboardSwapService';
import { isContractBoardInstalled } from '@/services/contractEditService';
import { fitInstallmentsToTotal, operatingFeeAfterRentChange, operatingFeeRatesOf, parseInstallments, partnershipBoardIds } from '@/services/contractPauseEffects';
import { lastChargedDay } from '@/services/contractEndSync';

/**
 * الإيقاف الكلي للعقد = إيقاف كل لوحاته النشطة في تاريخ واحد.
 * المعاينة تستخدم نفس معادلة نافذة إيقاف اللوحة (QuickPauseBillboardDialog)، والتنفيذ يمر عبر
 * نفس الإجراء الذري pause_contract_billboard_atomic لكل لوحة، فالمبلغ المعروض = المبلغ المخصوم.
 */

export interface StopBoardRow {
  billboardId: number;
  name: string;
  /** أقرب نقطة دالة · المنطقة · البلدية (للكشف المطبوع بدل كود اللوحة) */
  location: string;
  size: string;
  start: string;
  end: string;
  /** تاريخ الإيقاف الفعلي للوحة (يُقصّ إلى بداية فترتها إن كان قبلها) */
  pauseDate: string;
  fullPrice: number;
  servicesCost: number;
  /** تُعامل كمركّبة في الحساب (الخدمات لا تُسترد) */
  installed: boolean;
  /** حالة التركيب الفعلية من مهام التركيب */
  actualInstalled: boolean;
  totalDays: number;
  elapsedDays: number;
  remainingDays: number;
  refund: number;
  consumed: number;
  /** سبب عدم إمكانية إيقافها (سعر غير محفوظ، انتهت فترتها...) */
  blocked?: string;
}

export interface StopContractPreview {
  contractNumber: number;
  customerName: string;
  adType: string;
  startDate: string;
  endDate: string;
  durationLabel: string;
  currency: string;
  currencySymbol: string;
  revision: number;
  total: number;
  paid: number;
  remaining: number;
  boards: StopBoardRow[];
  refundSum: number;
  /** إجمالي العقد بعد الإيقاف */
  newTotal: number;
  /** المتبقي على الزبون بعد الإيقاف */
  newRemaining: number;
  /** رصيد زائد للزبون إن كان المدفوع أكبر من الإجمالي الجديد */
  credit: number;
  /** الأيام المستهلكة والمتبقية عند تاريخ الإيقاف (رقم واحد، أو مدى إن اختلفت فترات اللوحات) */
  elapsedLabel: string;
  remainingLabel: string;
  /** حالة العقد عند تاريخ الإيقاف */
  status: 'active' | 'not_started' | 'ended' | 'no_boards';
}

const SYMBOLS: Record<string, string> = { LYD: 'د.ل', USD: '$', EUR: '€', GBP: '£', SAR: 'ر.س', AED: 'د.إ' };
const num = (v: unknown) => Number(String(v ?? '0').replace(/,/g, '')) || 0;
const day = (v: unknown) => String(v || '').slice(0, 10);

export async function loadCustomerContracts(customerId: string | null, customerName: string): Promise<any[]> {
  const queries = [];
  if (customerId) queries.push(supabase.from('Contract').select('*').eq('customer_id', customerId));
  if (customerName) queries.push(supabase.from('Contract').select('*').eq('Customer Name', customerName));
  const results = await Promise.all(queries);
  const map = new Map<number, any>();
  for (const r of results) {
    if (r.error) throw r.error;
    for (const c of r.data || []) map.set(Number(c.Contract_Number), c);
  }
  return Array.from(map.values()).sort((a, b) => Number(b.Contract_Number) - Number(a.Contract_Number));
}

export async function loadContract(contractNumber: number): Promise<any | null> {
  const { data, error } = await supabase.from('Contract').select('*').eq('Contract_Number', contractNumber).maybeSingle();
  if (error) throw error;
  return data;
}

const boardIds = (contract: any) => String(contract?.billboard_ids || '').split(',').map(s => Number(s.trim())).filter(n => Number.isFinite(n) && n > 0);

/** بيانات اللوحات وحالة التركيب لعدة عقود دفعة واحدة */
export async function loadBoardsContext(contracts: any[]) {
  const ids = Array.from(new Set(contracts.flatMap(boardIds)));
  const boards = new Map<number, any>();
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await supabase.from('billboards')
      .select('"ID","Billboard_Name","Size","Rent_Start_Date","Rent_End_Date","Contract_Number","Nearest_Landmark","District","Municipality"')
      .in('ID', ids.slice(i, i + 200));
    if (error) throw error;
    for (const b of data || []) boards.set(Number(b.ID), b);
  }
  // حالة التركيب تهم العقود السارية فقط (المنتهية لا يُخصم منها شيء)، فلا نستدعي الإجراء لغيرها
  const today = new Date().toISOString().slice(0, 10);
  const installed = new Map<string, boolean>();
  await Promise.all(contracts.filter(c => day(c['End Date']) >= today).flatMap(c => boardIds(c).map(async id => {
    const value = await isContractBoardInstalled(Number(c.Contract_Number), id).catch(() => true);
    installed.set(`${c.Contract_Number}:${id}`, value);
  })));
  return { boards, installed };
}

export function previewContractStop(
  contract: any,
  stopDate: string,
  ctx: { boards: Map<number, any>; installed: Map<string, boolean> },
  durationLabel = '',
  /** افتراضياً كل اللوحات تُعامل كمركّبة (التركيب/الطباعة لا تُسترد)، إلا إذا فُعّل اعتبار حالة التركيب الفعلية */
  refundUninstalledServices = false,
): StopContractPreview {
  const contractNumber = Number(contract.Contract_Number);
  const prices = parsePriceSnapshot(contract.billboard_prices);
  const printEnabled = ['true', '1'].includes(String(contract.print_cost_enabled));
  const installEnabled = !['false', '0'].includes(String(contract.installation_enabled));
  const months = Number(contract.duration_months || 0);
  const termDays = contract.use_30_day_month !== false && contract.pricing_mode === 'months' && months > 0 ? months * 30 : undefined;
  const contractStart = day(contract['Contract Date']);
  const contractEnd = day(contract['End Date']);

  const rows: StopBoardRow[] = boardIds(contract).map(id => {
    const board = ctx.boards.get(id) || {};
    const price = prices.find(p => priceId(p) === String(id));
    const start = day(price?.startDate || board.Rent_Start_Date || contractStart);
    const end = day(price?.endDate || board.Rent_End_Date || contractEnd);
    const base = {
      billboardId: id, name: String(board.Billboard_Name || `#${id}`),
      location: [board.Nearest_Landmark, board.District, board.Municipality].map(v => String(v || '').trim()).filter(Boolean).join(' · '),
      size: String(board.Size || ''), start, end,
      pauseDate: stopDate, fullPrice: 0, servicesCost: 0, installed: true, actualInstalled: true, totalDays: 0, elapsedDays: 0, remainingDays: 0, refund: 0, consumed: 0,
    };
    if (!price) return { ...base, blocked: 'سعر اللوحة غير محفوظ في العقد' };
    // نفس شرط الإجراء الذري: اللوحة يجب أن تكون مسجّلة على هذا العقد
    if (Number(board.Contract_Number) !== contractNumber) return { ...base, blocked: board.Contract_Number ? `اللوحة مسجّلة على العقد #${board.Contract_Number}` : 'اللوحة غير مسجّلة على العقد' };
    const fullPrice = num(price.finalPrice ?? price.priceAfterDiscount ?? price.contractPrice);
    const printCost = printEnabled ? num(price.printCost) : 0;
    const installCost = installEnabled ? num(price.installationCost) : 0;
    if (stopDate > end) return { ...base, fullPrice, consumed: fullPrice, blocked: 'انتهت فترة اللوحة قبل تاريخ الإيقاف' };
    const pauseDate = stopDate < start ? start : stopDate;
    const actualInstalled = ctx.installed.get(`${contractNumber}:${id}`) ?? true;
    const installed = refundUninstalledServices ? actualInstalled : true;
    const calc = calculateRemainingBillboardValue({ startDate: start, endDate: end, effectiveDate: pauseDate, contractedPrice: fullPrice, printCost, installCost, totalDaysOverride: termDays });
    const servicesCost = Math.min(fullPrice, printCost + installCost);
    const refund = roundPauseRefundUp(Math.max(0, fullPrice - servicesCost), calc.remainingDays, calc.totalDays, installed ? 0 : servicesCost);
    return { ...base, pauseDate, fullPrice, servicesCost, installed, actualInstalled, totalDays: calc.totalDays, elapsedDays: calc.elapsedDays, remainingDays: calc.remainingDays, refund, consumed: Math.max(0, fullPrice - refund) };
  });

  const total = num(contract.Total);
  const paid = num(contract['Total Paid']);
  const refundSum = rows.reduce((s, r) => s + (r.blocked ? 0 : r.refund), 0);
  const newTotal = Math.max(0, total - refundSum);
  const currency = String(contract.contract_currency || 'LYD');
  const stoppable = rows.filter(r => !r.blocked);
  const span = (values: number[]) => {
    if (!values.length) return '—';
    const min = Math.min(...values), max = Math.max(...values);
    return min === max ? String(min) : `${min}–${max}`;
  };
  const status: StopContractPreview['status'] = rows.length === 0 ? 'no_boards'
    : contractEnd && stopDate > contractEnd && stoppable.length === 0 ? 'ended'
    : contractStart && stopDate < contractStart ? 'not_started' : 'active';

  return {
    contractNumber, customerName: String(contract['Customer Name'] || ''), adType: String(contract['Ad Type'] || ''),
    startDate: contractStart, endDate: contractEnd, durationLabel, currency, currencySymbol: SYMBOLS[currency] || currency,
    revision: Number(contract.edit_revision || 0), total, paid, remaining: Math.max(0, total - paid),
    elapsedLabel: span(stoppable.map(r => r.elapsedDays)), remainingLabel: span(stoppable.map(r => r.remainingDays)),
    boards: rows, refundSum, newTotal, newRemaining: Math.max(0, newTotal - paid), credit: Math.max(0, paid - newTotal), status,
  };
}

/** اللوحات التي سيوقفها التنفيذ فعلاً */
export const stoppableBoards = (preview: StopContractPreview) => preview.boards.filter(r => !r.blocked && r.remainingDays > 0);

/**
 * نسخة العقد كما ستكون بعد الإيقاف، لطباعتها بقالب العقد نفسه (ContractPDFDialog):
 * اللوحات الموقوفة تظهر بشارة «موقوفة» وسعرها المستهلك، والإجمالي مخفّض بمبلغ الإيقاف.
 * لا يُحفظ منها شيء.
 */
export async function buildStoppedContractDocument(preview: StopContractPreview, stopDate: string) {
  const { getContractWithBillboards } = await import('@/services/contractService');
  const base = await getContractWithBillboards(String(preview.contractNumber));
  const stopped = stoppableBoards(preview);
  const stoppedIds = new Set(stopped.map(r => String(r.billboardId)));
  const remainingIds = boardIds(base).filter(id => !stoppedIds.has(String(id)));
  const rent = Math.max(0, num(base['Total Rent']) - preview.refundSum);
  // رسوم التشغيل بمنطق تعديل العقد: تنقص بمبلغ الإيقاف × النسبة (نسبة الشراكة للوحات الشراكة)
  const partnership = await partnershipBoardIds(stopped.map(r => r.billboardId));
  const partnershipRefund = stopped.filter(r => partnership.has(String(r.billboardId))).reduce((s, r) => s + r.refund, 0);
  const fee = operatingFeeAfterRentChange(num(base.fee), -(preview.refundSum - partnershipRefund), -partnershipRefund, operatingFeeRatesOf(base));
  const allStopped = remainingIds.length === 0 && stopped.length > 0;
  const endDate = allStopped ? lastChargedDay(latestPauseDate(stopped.map(r => r.pauseDate))) : base['End Date'];
  return {
    ...base,
    billboard_ids: remainingIds.join(','),
    billboards: (base.billboards || []).filter((b: any) => !stoppedIds.has(String(b.ID ?? b.id))),
    Total: preview.newTotal, total_cost: preview.newTotal,
    'Total Rent': rent, rent_cost: rent,
    Remaining: preview.newRemaining,
    // نفس آثار التنفيذ: رسوم التشغيل بمنطق تعديل العقد، والدفعات تُخفَّض من آخرها لتساوي الإجمالي الجديد
    fee: String(fee),
    installments_data: JSON.stringify(fitInstallmentsToTotal(parseInstallments(base.installments_data), preview.newTotal, endDate) ?? parseInstallments(base.installments_data)),
    'End Date': endDate, end_date: endDate,
    _stop_simulation: true,
    _simulated_paused: stopped.map(r => ({
      id: `simulated-${r.billboardId}`,
      billboard_id: r.billboardId, billboard_name: r.name,
      pause_date: r.pauseDate || stopDate,
      consumed_amount: r.consumed, refund_amount: r.refund, manual_refund: r.refund,
      full_price: r.fullPrice, net_after_discount: r.fullPrice,
      lifecycle_state: 'active',
      price_snapshot: { retainExecutedServices: true },
    })),
  };
}

const latestPauseDate = (dates: string[]) => dates.reduce((max, d) => (d > max ? d : max), '');

export interface StopExecutionResult { contractNumber: number; stopped: number; failed: { billboardId: number; name: string; error: string }[]; refund: number; }

/** تنفيذ الإيقاف الكلي: لوحة تلو الأخرى عبر الإجراء الذري نفسه، ويُعاد قراءة نسخة العقد قبل كل لوحة */
export async function executeContractStop(preview: StopContractPreview, notes: string, onProgress?: (done: number, total: number) => void): Promise<StopExecutionResult> {
  const rows = stoppableBoards(preview);
  const result: StopExecutionResult = { contractNumber: preview.contractNumber, stopped: 0, failed: [], refund: 0 };
  for (const [i, row] of rows.entries()) {
    const { data } = await supabase.from('Contract').select('edit_revision').eq('Contract_Number', preview.contractNumber).maybeSingle();
    const res = await executeQuickPause({
      contractNumber: preview.contractNumber,
      billboardId: row.billboardId,
      pauseDate: row.pauseDate,
      expectedRevision: data ? Number((data as any).edit_revision || 0) : undefined,
      // الإجراء يسترد خدمات اللوحة غير المركّبة تلقائياً؛ إن عوملت كمركّبة نمرر مبلغ المعاينة نفسه حتى يطابق التنفيذ ما عُرض
      refund: row.installed && !row.actualInstalled ? row.refund : null,
      notes: `[FULL_CONTRACT_STOP] إيقاف كلي للعقد بتاريخ ${row.pauseDate}${notes.trim() ? ` — ${notes.trim()}` : ''}`,
    });
    if (res.success) { result.stopped += 1; result.refund += Number(res.pauseRefund || 0); }
    else result.failed.push({ billboardId: row.billboardId, name: row.name, error: res.error || 'تعذر الإيقاف' });
    onProgress?.(i + 1, rows.length);
  }
  return result;
}
