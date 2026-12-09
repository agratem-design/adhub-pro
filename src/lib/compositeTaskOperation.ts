export type OperationTaskLike = {
  id?: string | null;
  contract_id?: number | string | null;
  contract_ids?: number[] | null;
  contractIds?: number[] | null;
  _contractIds?: number[] | null;
  task_type?: string | null;
  _taskType?: string | null;
  installation_task_id?: string | null;
  reinstallationNumber?: number | null;
  _reinstallationNumber?: number | null;
  created_at?: string | null;
  operation_id?: string | null;
  task_name?: string | null;
};

/** مهمة البديل الناتجة عن تبديل لوحة مركبة: اسمها يبدأ بـ«ملحق عقد» ويحمل سبب التبديل */
const SWAP_ADDENDUM_PREFIX = 'ملحق عقد';
const SWAP_REASON_SEPARATOR = ' — تبديل لوحة: ';

export const getSwapAddendumReason = (task: OperationTaskLike): string | null => {
  const name = task.task_name || '';
  if (!name.startsWith(SWAP_ADDENDUM_PREFIX)) return null;
  const idx = name.indexOf(SWAP_REASON_SEPARATOR);
  return idx === -1 ? null : name.slice(idx + SWAP_REASON_SEPARATOR.length).trim() || null;
};

export type InstallationCostItemLike = {
  customer_installation_cost?: number | null;
  customer_original_install_cost?: number | null;
  customer_reinstall_cost?: number | null;
};

export type CompositeTaskType = 'new_installation' | 'reinstallation';

export const summarizeInstallationOperation = (tasks: Array<{
  status?: string; customer_total?: number; _totalPaid?: number;
}>) => {
  const active = tasks.filter(task => task.status !== 'cancelled');
  const status = active.length === 0 ? 'cancelled'
    : active.every(task => task.status === 'completed') ? 'completed'
      : active.some(task => task.status === 'in_progress' || task.status === 'completed') ? 'in_progress'
        : 'pending';
  return {
    status,
    total: tasks.reduce((sum, task) => sum + (Number(task.customer_total) || 0), 0),
    paid: tasks.reduce((sum, task) => sum + (Number(task._totalPaid) || 0), 0),
  };
};

export type SharedOperationCosts = {
  customerPrint: number;
  companyPrint: number;
  customerCutout: number;
  companyCutout: number;
  discount: number;
};

const EMPTY_SHARED_OPERATION_COSTS: SharedOperationCosts = {
  customerPrint: 0,
  companyPrint: 0,
  customerCutout: 0,
  companyCutout: 0,
  discount: 0,
};

/**
 * Installation tasks store the initial operation as `installation`, while
 * comprehensive tasks use `new_installation`. Keep that vocabulary difference
 * from turning a normal installation into a reinstallation in the UI.
 */
export const normalizeCompositeTaskType = (
  value: string | null | undefined,
): CompositeTaskType => value === 'reinstallation' ? 'reinstallation' : 'new_installation';

const normalizeContractKey = (value: unknown): string => {
  if (value === null || value === undefined || String(value).trim() === '') return 'unlinked';
  return String(value).trim();
};

/**
 * فحص حاسم وشامل إذا كانت المهمة تغطي أكثر من عقد مختلف
 */
export const isMultiContractOperation = (task: OperationTaskLike): boolean => {
  return getOperationContractIds(task).length > 1;
};

const getOperationContractIds = (task: OperationTaskLike): number[] => {
  const allIds = [
    ...(Array.isArray((task as any).contractIds) ? (task as any).contractIds : []),
    ...(Array.isArray((task as any).contract_ids) ? (task as any).contract_ids : []),
    ...(Array.isArray((task as any)._contractIds) ? (task as any)._contractIds : []),
  ];
  return [...new Set(allIds.map(Number).filter(Boolean))].sort((a, b) => a - b);
};

export const isReinstallationOperation = (task: OperationTaskLike): boolean =>
  task.task_type === 'reinstallation' || task._taskType === 'reinstallation';

export const getTaskReinstallationNumber = (task: OperationTaskLike): number | null => {
  const raw = task.reinstallationNumber ?? task._reinstallationNumber;
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? value : null;
};

/**
 * مفتاح تجميع المهام في البطاقات:
 * أوامر العمل لعدة عقود تكون بطاقة مستقلة بذاتها ولاتنضوي تحت بطاقة عقد واحد محدد.
 */
export const getTaskContractGroupKey = (task: OperationTaskLike): string => {
  if (task.operation_id) return `operation-${task.operation_id}`;
  if (isMultiContractOperation(task)) {
    const contractIdentity = getOperationContractIds(task).join('-');
    const sequence = getTaskReinstallationNumber(task);
    if (sequence !== null) return `multi-contract-${contractIdentity}-reinstallation-${sequence}`;
    return `multi-contract-${task.id || task.installation_task_id || 'isolated'}`;
  }
  return `contract-${normalizeContractKey(task.contract_id)}`;
};

/**
 * Financial and operational grouping boundary.
 * Reinstallation operations never fall back to a weekly/date bucket because
 * invoices must not combine unrelated operations that happened in the same week.
 */
export const getCompositeTaskOperationKey = (task: OperationTaskLike): string => {
  if (task.operation_id) return `operation:${task.operation_id}`;
  if (isMultiContractOperation(task)) {
    const contractIdentity = getOperationContractIds(task).join('-');
    const stableTaskId = task.installation_task_id || task.id || 'isolated';
    const sequence = getTaskReinstallationNumber(task);
    return sequence !== null
      ? `multi-contract:${contractIdentity}:reinstallation:${sequence}`
      : `multi-contract:reinstallation:${stableTaskId}`;
  }

  const contractKey = normalizeContractKey(task.contract_id);
  if (!isReinstallationOperation(task)) return `${contractKey}:installation:initial`;

  const sequence = getTaskReinstallationNumber(task);
  if (sequence !== null) return `${contractKey}:reinstallation:${sequence}`;

  const stableTaskId = task.installation_task_id || task.id || 'unknown';
  return `${contractKey}:reinstallation:task:${stableTaskId}`;
};

/** عنوان بطاقة الملحق إن كانت المهمة مهمة بديل، وإلا null */
export const getAddendumOperationLabel = (taskName?: string | null): string | null => {
  if (!taskName?.startsWith(SWAP_ADDENDUM_PREFIX)) return null;
  const idx = taskName.indexOf(SWAP_REASON_SEPARATOR);
  const reason = idx === -1 ? '' : taskName.slice(idx + SWAP_REASON_SEPARATOR.length).trim();
  return reason ? `ملحق العقد · تركيب أول — ${reason}` : 'ملحق العقد · تركيب أول';
};

export const getOperationLabel = (task: OperationTaskLike): string => {
  const addendumLabel = getAddendumOperationLabel(task.task_name);
  if (addendumLabel) return addendumLabel;
  const isMulti = isMultiContractOperation(task);
  if (!isReinstallationOperation(task)) {
    return isMulti ? 'أمر تركيب مجمّع لعدة عقود' : 'التركيب الأول';
  }
  const sequence = getTaskReinstallationNumber(task);
  if (isMulti) {
    return sequence !== null ? `إعادة تركيب مجمعة (${sequence})` : 'إعادة تركيب 1';
  }
  return sequence !== null ? `إعادة تركيب ${sequence}` : 'إعادة تركيب 1';
};

export const sortTasksNewestFirst = <T extends OperationTaskLike>(tasks: T[]): T[] =>
  [...tasks].sort((a, b) => {
    const aTime = a.created_at ? new Date(a.created_at).getTime() : 0;
    const bTime = b.created_at ? new Date(b.created_at).getTime() : 0;
    return bTime - aTime;
  });

export const selectLatestOperationTasks = <T extends OperationTaskLike>(tasks: T[]): T[] => {
  const ordered = sortTasksNewestFirst(tasks);
  const latest = ordered[0];
  if (!latest) return [];
  const operationKey = getCompositeTaskOperationKey(latest);
  return ordered.filter(task => getCompositeTaskOperationKey(task) === operationKey);
};

/**
 * Printing, cutout and operation-level discounts are shared values. Persist
 * them on one composite task only so summing team rows cannot duplicate them.
 */
export const getSharedOperationCostsForTask = (
  taskId: string | null | undefined,
  primaryTaskId: string | null | undefined,
  costs: SharedOperationCosts,
): SharedOperationCosts => taskId === primaryTaskId ? costs : { ...EMPTY_SHARED_OPERATION_COSTS };

/**
 * Returns the billable installation cost for the current operation only.
 * Historical/original installation cost is intentionally excluded from an
 * independent reinstallation operation to prevent charging it twice.
 */
export const getCurrentOperationInstallationCost = (
  item: InstallationCostItemLike,
  taskType?: string | null,
): number => {
  if (taskType === 'reinstallation') {
    return Number(item.customer_reinstall_cost) || Number(item.customer_installation_cost) || 0;
  }
  return Number(item.customer_installation_cost) || 0;
};
