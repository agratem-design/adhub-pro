type CostField = 'printCost' | 'installationCost' | 'totalCost';
interface MeterItem {
  area: number;
  printCost: number;
  installationCost: number;
  totalCost: number;
  installationCalculationType?: 'piece' | 'meter';
  isReprintDeduction?: boolean;
}

export function invoiceItemMeterRate(item: MeterItem, field: CostField): number | null {
  if (item.isReprintDeduction || (field === 'installationCost' && item.installationCalculationType === 'piece')) return null;
  return item.area > 0 && item[field] > 0 ? item[field] / item.area : null;
}

/** A total has a unit rate only when all charged rows share the same rate. */
export function commonInvoiceMeterRate(items: MeterItem[], field: CostField): number | null {
  const charged = items.filter(item => !item.isReprintDeduction && item[field] > 0);
  const rates = charged.map(item => invoiceItemMeterRate(item, field));
  if (!rates.length || rates.some(rate => rate === null)) return null;
  const rounded = rates.map(rate => Math.round(rate! * 100));
  return rounded.every(rate => rate === rounded[0]) ? rounded[0] / 100 : null;
}
