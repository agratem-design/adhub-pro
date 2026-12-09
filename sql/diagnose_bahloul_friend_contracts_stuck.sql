-- قراءة فقط: كل عقود الشركة الصديقة المرتبطة بالبهلول — هل يوجد عقد «عالق»؟
-- عالق = used_db لا يساوي مجموع دفعات المقايضة الحالية التي تذكر العقد.

with cust as (
  select id, linked_friend_company_id
  from customers
  where name like '%البهلول%' and linked_friend_company_id is not null
),
r as (
  select fr.contract_number,
         count(*) as boards,
         round(sum(coalesce(fr.friend_rental_cost, fr.customer_rental_price, 0))::numeric, 2) as cost,
         round(sum(coalesce(fr.used_as_payment, 0))::numeric, 2) as used_db,
         min(fr.start_date) as start_date
  from friend_billboard_rentals fr
  join cust on fr.friend_company_id = cust.linked_friend_company_id
  group by fr.contract_number
),
p as (
  select cp.amount, cp.notes, cp.paid_at
  from customer_payments cp
  join cust on cp.customer_id = cust.id
  where cp.notes like '%مقايضة من إيجار%'
)
select r.contract_number, r.boards, r.start_date, r.cost, r.used_db,
       (select round(coalesce(sum(p.amount), 0)::numeric, 2) from p
         where p.notes ~ ('عقد\s*#?' || r.contract_number || '([^0-9]|$)')) as payments_by_contract,
       (select string_agg(distinct split_part(s.setting_key, ':', 3), ' , ')
          from system_settings s
         where s.setting_key like 'friend_rental_release:' || r.contract_number || ':%') as released_at,
       case
         when r.used_db > 0.01 and r.used_db - (select coalesce(sum(p.amount), 0) from p
                  where p.notes ~ ('عقد\s*#?' || r.contract_number || '([^0-9]|$)')) > 0.01 then 'مستخدم بلا دفعة كافية'
         when r.used_db < 0.01 and (select coalesce(sum(p.amount), 0) from p
                  where p.notes ~ ('عقد\s*#?' || r.contract_number || '([^0-9]|$)')) > 0.01 then 'دفعة بلا استخدام مسجّل'
         when r.cost - r.used_db > 0.01 then 'متاح جزئياً/كلياً'
         else 'متسق'
       end as status
from r
order by r.contract_number desc;

-- دفعات المقايضة من إيجار التي لا تذكر رقم عقد (تطابق باسم لوحة مثل MSMS-839)
select (cp.paid_at at time zone 'Africa/Tripoli')::date as day, cp.distributed_payment_id, cp.contract_number, cp.amount, cp.notes
from customer_payments cp
where cp.customer_name like '%البهلول%'
  and cp.notes like '%مقايضة من إيجار%'
  and cp.notes !~ 'عقد\s*#?\d+'
order by cp.paid_at;
