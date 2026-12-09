-- ═══════════════════════════════════════════════════════════════════
-- إرجاع الدفعة رقم 2 لمحمد علي البهلول (06/11/2026 — 12,000 د.ل) إلى «نقدي»
-- الموزّعة على عقد #1210 (8,750) + #1200 (3,250).
-- السبب: لا يرتبط بها أي عقد صديق؛ عقد #1243 صُرّف بالدفعة 1 وعقد #1328 بالدفعة 3،
-- وقد حُوّلت خطأً إلى «مقايضة» ضمن تصحيح سابق، فصارت «مقايضة بدون مصدر» بقيمة 12,000.
-- بعد التنفيذ: إجمالي المقايضات = 204,000 (65,000 مشتريات + 139,000 صديقة) ومتعادل.
-- نفّذ الأقسام بالترتيب في Supabase SQL Editor.
-- ═══════════════════════════════════════════════════════════════════

-- (1) معاينة: يجب أن تُرجع صفّين فقط (1210 = 8750، 1200 = 3250) بنفس distributed_payment_id
with target as (
  select distributed_payment_id
  from customer_payments
  where customer_name like '%البهلول%'
    and (paid_at at time zone 'Africa/Tripoli')::date = date '2026-11-06'
    and distributed_payment_id is not null
  group by distributed_payment_id
  having round(sum(amount)::numeric, 2) = 12000
     and bool_and(contract_number in (1200, 1210))
     and count(*) = 2
     and count(distinct contract_number) = 2
)
select cp.id, cp.distributed_payment_id, cp.contract_number, cp.amount, cp.method, cp.notes, cp.paid_at, cp.created_at
from customer_payments cp
join target t using (distributed_payment_id)
order by cp.contract_number;

-- (2) نسخة احتياطية (أرشفة بدل الحذف)
create table if not exists customer_payments_backup_20261208_bahloul_p2 as
select cp.*
from customer_payments cp
where cp.distributed_payment_id in (
  select distributed_payment_id
  from customer_payments
  where customer_name like '%البهلول%'
    and (paid_at at time zone 'Africa/Tripoli')::date = date '2026-11-06'
    and distributed_payment_id is not null
  group by distributed_payment_id
  having round(sum(amount)::numeric, 2) = 12000
     and bool_and(contract_number in (1200, 1210))
     and count(*) = 2
     and count(distinct contract_number) = 2
);

-- (3) التصحيح: يُنفَّذ فقط إذا كانت النسخة الاحتياطية تحوي صفّين بالضبط
do $$
declare n int;
begin
  select count(*) into n from customer_payments_backup_20261208_bahloul_p2;
  if n <> 2 then
    raise exception 'المتوقع صفّان، وُجد % — لم يُعدَّل شيء', n;
  end if;

  update customer_payments cp
  set method = 'نقدي',
      -- إزالة أي ملاحظة «مقايضة» أُضيفت آلياً حتى لا تُصنَّف الدفعة مقايضة مرة أخرى
      notes = nullif(trim(regexp_replace(coalesce(cp.notes, ''), '\s*[-—]?\s*مقايضة[^—]*', '', 'g')), '')
  from customer_payments_backup_20261208_bahloul_p2 b
  where cp.id = b.id;
end $$;

-- (4) تحقق
select id, contract_number, amount, method, notes
from customer_payments
where id in (select id from customer_payments_backup_20261208_bahloul_p2)
order by contract_number;

-- للتراجع عند الحاجة:
-- update customer_payments cp set method = b.method, notes = b.notes
-- from customer_payments_backup_20261208_bahloul_p2 b where cp.id = b.id;
