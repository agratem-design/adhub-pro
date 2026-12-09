import { describe, expect, it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { generateAccountStatementHTML } from '@/lib/accountStatementGenerator';
import { resolveInvoiceStyles } from '@/lib/unifiedInvoiceBase';
import { withRepeatedPrintHeader } from '@/lib/repeatedPrintHeader';
import type { CanonicalLedgerEntry, CanonicalCustomerLedgerResult } from '@/lib/canonicalCustomerLedger';

const base = (o: Partial<CanonicalLedgerEntry>): CanonicalLedgerEntry => ({
  id: 'x', date: '2025-01-01', type: 'contract', category: 'charge', sourceTable: 't', sourceId: '1',
  reference: '—', description: '—', debitEffect: 0, cashPaymentEffect: 0, nonCashAdjustmentEffect: 0,
  balanceEffect: 0, runningBalance: 0, displayCharge: 0, displayReduction: 0, isInformationalOnly: false, ...o,
});

function buildLedger(): CanonicalCustomerLedgerResult {
  const entries: CanonicalLedgerEntry[] = [];
  let bal = 0;
  const charge = (date: string, n: number, amt: number) => {
    bal += amt;
    entries.push(base({ id: `c${n}`, date, description: `عقد إيجار لوحات طرقية #${n} — حملة`, debitEffect: amt, displayCharge: amt, balanceEffect: amt, runningBalance: bal }));
  };
  const pay = (date: string, id: string, amt: number, payment: Record<string, unknown>, subtitle?: string) => {
    bal -= amt;
    entries.push(base({ id, date, type: 'cash_payment', category: 'cash_payment', description: 'دفعة من العميل', subtitle,
      cashPaymentEffect: amt, displayReduction: amt, balanceEffect: -amt, runningBalance: bal,
      metadata: { payment: { amount: amt, entry_type: 'receipt', ...payment } } }));
  };
  for (let i = 0; i < 30; i++) charge(`2025-${String((i % 12) + 1).padStart(2, '0')}-10`, 1000 + i, 10000);
  pay('2025-12-28', 'p1', 17000, { method: 'مقايضة', notes: 'مقايضة من فاتورة مشتريات PUR-7' });
  pay('2025-12-28', 'p2', 100000, { method: 'تحويل بنكي' }, '(سداد: عقد #1001)');
  for (let i = 0; i < 25; i++) charge(`2026-${String((i % 12) + 1).padStart(2, '0')}-05`, 1200 + i, 4000);
  // دفعة موزعة: بند مقايضة من إيجار صديقة
  const kids = [
    base({ id: 'k1', type: 'cash_payment', category: 'cash_payment', cashPaymentEffect: 8000, displayReduction: 8000, metadata: { payment: { amount: 8000, entry_type: 'receipt', method: 'مقايضة', notes: 'مقايضة من إيجار لوحة: عقد #1243' } } }),
    base({ id: 'k2', type: 'cash_payment', category: 'cash_payment', cashPaymentEffect: 4000, displayReduction: 4000, metadata: { payment: { amount: 4000, entry_type: 'receipt', method: 'مقايضة', notes: 'مقايضة من إيجار لوحة: عقد #1243' } } }),
  ];
  bal -= 12000;
  entries.push(base({ id: 'dg', date: '2026-11-06', type: 'cash_payment', category: 'cash_payment', description: 'دفعة من العميل',
    subtitle: '(موزعة على: عقد #1200، عقد #1210)', cashPaymentEffect: 8000, displayReduction: 12000, balanceEffect: -12000, runningBalance: bal,
    isDistributedPaymentGroupHeader: true, distributedChildren: kids }));
  pay('2026-11-06', 'p3', 12000, { method: 'نقدي' }, '(موزعة على: عقد #1210، عقد #1200)');
  const charges = entries.reduce((s, e) => s + e.displayCharge, 0);
  const paid = entries.reduce((s, e) => s + e.displayReduction, 0);
  return {
    allEntries: entries, displayedEntries: entries, openingBalance: 0, endingBalance: bal,
    totals: { totalCustomerCharges: charges, cashPayments: paid, generalDiscounts: 0, purchaseOffsets: 0, friendCompanyOffsets: 0,
      otherNonCashCredits: 0, totalNonCashAdjustments: 0, finalBalance: bal, repaymentPercentage: 80,
      informationalContractDiscounts: 0, informationalStopAdjustments: 0,
      debtBreakdown: { contracts: charges, salesInvoices: 0, printedInvoices: 0, compositeTasks: 0, otherDebts: 0 } },
  } as unknown as CanonicalCustomerLedgerResult;
}

describe('كشف الحساب: الوضوح', () => {
  it('يعرض طريقة كل دفعة ومجاميع السنوات وتفصيل المدفوع', async () => {
    const t = await resolveInvoiceStyles('account_statement', { titleAr: 'كشف حساب', titleEn: 'CUSTOMER STATEMENT' }, {});
    const html = await generateAccountStatementHTML({
      customerData: { id: 'c', name: 'عميل تجريبي', company: 'شركة تجريبية', phone: '091-0000000' },
      ledgerResult: buildLedger(), mode: 'simple', currency: { code: 'LYD', symbol: 'د.ل', writtenName: 'دينار ليبي' },
    }, t);
    expect(html).toContain('من بداية التعامل حتى الآن');
    expect(html).not.toContain('إلى <span class="num">حتى الآن');
    expect(html).toContain('مقايضة — فاتورة مشتريات PUR-7');
    expect(html).toContain('مقايضة — إيجار لوحات (عقد #1243)');
    expect(html).toContain('تحويل بنكي');
    expect(html).toContain('مجموع سنة <span class="num">2025</span>');
    expect(html).toContain('مجموع سنة <span class="num">2026</span>');
    expect(html).toContain('(على الحساب — غير مخصصة لعقد)');
    expect(html).toContain('إجمالي المدفوع');
    expect(html).not.toContain('إجمالي المدفوع نقداً');
    const out = process.env.STATEMENT_OUT;
    if (out) writeFileSync(out, withRepeatedPrintHeader(html), 'utf-8');
  });
});
