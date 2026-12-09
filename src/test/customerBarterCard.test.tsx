// @vitest-environment happy-dom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';

const { printMock } = vi.hoisted(() => ({
  printMock: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('@/lib/customerBarterReport', () => ({
  printCustomerBarterReport: printMock,
}));

import { CustomerBarterCard } from '@/components/customer-account/CustomerBarterCard';

const fmt = (n: number) =>
  (Math.round((Number(n) || 0) * 100) / 100).toLocaleString('en-US', {
    maximumFractionDigits: 2,
  });

describe('CustomerBarterCard', () => {
  it('switches between all periods, specific year, custom range, and triggers print report', async () => {
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    const prevAct = globalThis.IS_REACT_ACT_ENVIRONMENT;
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    const onNavigateTab = vi.fn();

    const sources = {
      payments: [
        {
          id: 'p-2025',
          paid_at: '2025-08-15',
          amount: 1000,
          method: 'مقايضة',
          entry_type: 'receipt',
          notes: 'مقايضة من فاتورة مشتريات PUR-25',
        },
        {
          id: 'p-2026',
          paid_at: '2026-04-10',
          amount: 2500,
          method: 'مقايضة',
          entry_type: 'receipt',
          notes: 'مقايضة من إيجار لوحة: عقد #101',
        },
      ],
      purchaseInvoices: [
        {
          id: 'inv-25',
          invoice_date: '2025-08-01',
          total_amount: 3000,
          used_as_payment: 1000,
        },
      ],
      friendRentals: [
        {
          id: 'fr-26',
          contract_number: 101,
          billboard_id: 12,
          friend_rental_cost: 4000,
          used_as_payment: 2500,
          start_date: '2026-04-01',
        },
      ],
    };

    const clickButton = async (label: string) => {
      const btn = [...host.querySelectorAll('button')].find((b) =>
        b.textContent?.includes(label)
      );
      expect(btn).toBeDefined();
      await act(async () => {
        btn!.click();
      });
    };

    try {
      act(() =>
        root.render(
          <CustomerBarterCard
            sources={sources}
            fmt={fmt}
            customerName="شركة المدار"
            customerPhone="0912345678"
            hasFriendCompany
            onNavigateTab={onNavigateTab}
          />
        )
      );

      expect(host.textContent).toContain('كل الفترات');
      expect(host.textContent).toContain('المستخدم في التسويات');
      expect(host.textContent).toContain('مقارنة التوازن');
      expect(host.textContent).toContain('7,000');
      expect(host.textContent).toContain('متاح 3,500');

      // فتح تفصيل مصدر إجمالي المقايضات والأرصدة المتاحة
      await clickButton('متاح 3,500');
      expect(host.textContent).toContain('تفصيل مصدر إجمالي المقايضات');
      expect(host.textContent).toContain('الأرصدة المتاحة للمقاصة حالياً');
      expect(host.textContent).toContain('#101');
      await clickButton('إخفاء التفصيل');

      await clickButton('سنة 2026');
      expect(host.textContent).toContain('4,000');
      expect(host.textContent).toContain('2,500');

      await clickButton('طباعة تقرير');
      expect(printMock).toHaveBeenCalledTimes(1);
      expect(printMock).toHaveBeenLastCalledWith(
        expect.objectContaining({
          customerName: 'شركة المدار',
          customerPhone: '0912345678',
          periodLabel: 'سنة 2026',
          hasFriendCompany: true,
        })
      );

      await clickButton('سنة 2025');
      expect(host.textContent).toContain('3,000');
      expect(host.textContent).toContain('1,000');

      await clickButton('فترة مخصصة');
      const fromInput = host.querySelector<HTMLInputElement>('#barter-period-from');
      const toInput = host.querySelector<HTMLInputElement>('#barter-period-to');
      expect(fromInput).not.toBeNull();
      expect(toInput).not.toBeNull();

      const setInput = (el: HTMLInputElement, val: string) => {
        act(() => {
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, val);
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
        });
      };
      setInput(fromInput!, '2026-04-01');
      setInput(toInput!, '2026-04-30');
      expect(host.textContent).toContain('من 01/04/2026 إلى 30/04/2026');
      expect(host.textContent).toContain('4,000');

      await clickButton('طباعة تقرير');
      expect(printMock).toHaveBeenLastCalledWith(
        expect.objectContaining({
          periodLabel: 'من 01/04/2026 إلى 30/04/2026',
          report: expect.objectContaining({
            summary: expect.objectContaining({
              combinedTotal: 4000,
              purchaseTotal: 0,
              friendTotal: 4000,
            }),
          }),
        })
      );

      await clickButton('عرض');
      expect(onNavigateTab).toHaveBeenCalledWith('payments');
    } finally {
      act(() => root.unmount());
      host.remove();
      globalThis.IS_REACT_ACT_ENVIRONMENT = prevAct;
    }
  });
});
