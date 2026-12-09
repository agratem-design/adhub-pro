-- ═══════════════════════════════════════════════════════════════════
-- التراجع عن fix_bahloul_2026-11-06_revert_payment2_to_cash.sql
-- يعيد دفعة 06/11/2026 (12,000 د.ل — عقد #1210 = 8,750 + #1200 = 3,250) إلى
-- طريقتها وملاحظاتها قبل التصحيح، من جدول النسخة الاحتياطية.
-- تنبيه: قبل التصحيح كانت «مقايضة» بلا مصدر مرتبط (لا فاتورة مشتريات ولا عقد صديق)،
-- فبعد التراجع سيرتفع إجمالي المقايضة إلى 216,000 دون مصدر يغطي الـ 12,000.
-- الأفضل ربطها بمصدرها الصحيح (عقد شركة صديقة / فاتورة مشتريات) من نافذة التوزيع.
-- ═══════════════════════════════════════════════════════════════════

-- (1) معاينة: الحالية مقابل النسخة الاحتياطية
select cp.id, cp.contract_number, cp.amount,
       cp.method as method_now, b.method as method_before,
       cp.notes  as notes_now,  b.notes  as notes_before
from customer_payments cp
join customer_payments_backup_20261208_bahloul_p2 b on b.id = cp.id
order by cp.contract_number;

-- (2) التراجع (صفّان بالضبط)
do $$
declare n int;
begin
  select count(*) into n from customer_payments_backup_20261208_bahloul_p2;
  if n <> 2 then
    raise exception 'المتوقع صفّان، وُجد % — لم يُعدَّل شيء', n;
  end if;
  update customer_payments cp
  set method = b.method, notes = b.notes
  from customer_payments_backup_20261208_bahloul_p2 b
  where cp.id = b.id;
end $$;

-- (3) تحقق
select id, contract_number, amount, method, notes
from customer_payments
where id in (select id from customer_payments_backup_20261208_bahloul_p2)
order by contract_number;
