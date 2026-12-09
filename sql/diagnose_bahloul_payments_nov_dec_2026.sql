-- قراءة فقط: كل دفعات البهلول من 01/11/2026 (نقدي وتحويل ومقايضة) + الأرشيف المحذوف للمقارنة

-- (A) الدفعات الحالية
select (cp.paid_at at time zone 'Africa/Tripoli')::date as day, cp.created_at, cp.distributed_payment_id,
       cp.contract_number, cp.amount, cp.method, cp.entry_type, cp.notes
from customer_payments cp
where cp.customer_name like '%البهلول%'
  and cp.paid_at >= '2026-10-31'
order by cp.paid_at, cp.distributed_payment_id, cp.contract_number;

-- (B) الأسطر التي حذفها زر التراجع (من الأرشيف)
select split_part(s.setting_key, ':', 2) as friend_contract,
       x->>'paid_at' as paid_at, x->>'distributed_payment_id' as dist_id,
       x->>'contract_number' as contract_number, x->>'amount' as amount,
       x->>'method' as method, x->>'notes' as notes
from system_settings s,
     jsonb_array_elements((s.setting_value::jsonb)->'payments') x
where s.setting_key like 'friend_rental_release:%'
order by s.created_at;
