-- ═══════════════════════════════════════════════════════════════════
-- تشخيص (قراءة فقط) لعدم الاتساق بعد «تراجع عن الاستخدام كدفعة»
-- نفّذ كل استعلام وأرسل النتيجة.
-- ═══════════════════════════════════════════════════════════════════

-- (1) عمليات التراجع المؤرشفة: كم دفعة في الأرشيف، وكم منها ما زال موجوداً (يجب 0)
select s.setting_key,
       s.created_at,
       jsonb_array_length((s.setting_value::jsonb)->'payments') as archived_rows,
       (select count(*) from customer_payments cp
         where cp.id::text in (select x->>'id' from jsonb_array_elements((s.setting_value::jsonb)->'payments') x)) as still_existing,
       (select round(sum((x->>'amount')::numeric), 2) from jsonb_array_elements((s.setting_value::jsonb)->'payments') x) as archived_amount
from system_settings s
where s.setting_key like 'friend_rental_release:%'
order by s.created_at;

-- (2) عقود الشركة الصديقة للبهلول: التكلفة، المستخدم المسجّل، ومجموع دفعات المقايضة التي تذكر العقد
with r as (
  select fr.contract_number,
         round(sum(fr.friend_rental_cost)::numeric, 2) as cost,
         round(sum(coalesce(fr.used_as_payment, 0))::numeric, 2) as used_db
  from friend_billboard_rentals fr
  where fr.contract_number in (1328, 1293, 1291, 1243, 1228, 1211, 1185, 1130)
  group by fr.contract_number
)
select r.*,
       (select round(coalesce(sum(cp.amount), 0)::numeric, 2)
          from customer_payments cp
         where cp.customer_name like '%البهلول%'
           and cp.notes like '%مقايضة%'
           and cp.notes ~ ('عقد\s*#?' || r.contract_number || '([^0-9]|$)')) as barter_payments_mentioning
from r
order by r.contract_number desc;

-- (3) كل دفعات المقايضة الحالية للبهلول (لمطابقتها بالعقود)
select cp.paid_at::date, cp.distributed_payment_id, cp.contract_number, cp.amount, cp.method, cp.notes
from customer_payments cp
where cp.customer_name like '%البهلول%'
  and (cp.method = 'مقايضة' or cp.notes like '%مقايضة%')
order by cp.paid_at, cp.distributed_payment_id, cp.contract_number;
