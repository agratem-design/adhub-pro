-- ═══════════════════════════════════════════════════════════════════
-- مقايضة من إيجار لوحات شركة صديقة: تاريخ الدفعة = تاريخ بداية الإيجار
-- يشمل كل الزبائن المرتبطين بشركة صديقة. لا يغيّر أي مبلغ.
-- الربط:
--   1) الملاحظة تذكر «عقد #N»  ← أقدم start_date لإيجارات العقد N لشركة الزبون الصديقة
--   2) الملاحظة تذكر اسم لوحة (مثل MSMS-839) ← آخر إيجار لتلك اللوحة بدأ قبل تاريخ الدفعة
-- الدفعة الموزعة: كل أسطرها تأخذ نفس التاريخ.
-- نفّذ الأقسام بالترتيب، وراجع المعاينة قبل التنفيذ.
-- لتقييده بزبون واحد: أضف  and c.name like '%البهلول%'  في جملة cust بالقسم (1).
-- ═══════════════════════════════════════════════════════════════════

-- (1) جدول الخطة (أرشيف دائم بالتاريخ القديم والجديد لكل سطر)
create table if not exists barter_date_fix_20261209 as
with cust as (
  select c.id, c.name, c.linked_friend_company_id as fc
  from customers c
  where c.linked_friend_company_id is not null
),
pay as (
  select cp.id, cp.distributed_payment_id, cp.paid_at, cp.amount, cp.notes, cust.name as customer_name, cust.fc
  from customer_payments cp
  join cust on cust.id = cp.customer_id
  where cp.notes like '%مقايضة من إيجار%'
    and coalesce(nullif(trim(cp.method), ''), 'مقايضة') = 'مقايضة'
),
matched as (
  select p.*,
         substring(p.notes from 'عقد\s*#?(\d+)')::bigint as friend_contract,
         coalesce(
           (select min(fr.start_date) from friend_billboard_rentals fr
             where fr.friend_company_id = p.fc
               and fr.contract_number = substring(p.notes from 'عقد\s*#?(\d+)')::bigint),
           (select max(fr.start_date) from friend_billboard_rentals fr
              join billboards b on b."ID" = fr.billboard_id
             where fr.friend_company_id = p.fc
               and b."Billboard_Name" is not null
               and position(b."Billboard_Name" in p.notes) > 0
               and fr.start_date <= (p.paid_at at time zone 'Africa/Tripoli')::date)
         ) as rental_start
  from pay p
),
grouped as (
  -- كل أسطر الدفعة الموزعة تأخذ أقدم تاريخ إيجار في المجموعة
  select m.*,
         min(m.rental_start) over (partition by coalesce(m.distributed_payment_id, m.id::text)) as new_day
  from matched m
)
select g.id, g.distributed_payment_id, g.customer_name, g.friend_contract, g.amount, g.notes,
       g.paid_at as old_paid_at,
       (g.paid_at at time zone 'Africa/Tripoli')::date as old_day,
       g.new_day,
       (g.new_day::timestamp + time '12:00') at time zone 'Africa/Tripoli' as new_paid_at
from grouped g
where g.new_day is not null
  and g.new_day <> (g.paid_at at time zone 'Africa/Tripoli')::date;

-- (2) معاينة: ما سيتغيّر (راجع خصوصاً الدفعات التي تنتقل إلى سنة أخرى)
select customer_name, friend_contract, distributed_payment_id, amount, old_day, new_day,
       case when extract(year from old_day) <> extract(year from new_day) then 'تنتقل سنة' else '' end as year_change
from barter_date_fix_20261209
order by customer_name, old_day, distributed_payment_id;

-- دفعات مقايضة إيجار خارج الخطة: إما تاريخها صحيح أصلاً، أو لم يُعثر لها على إيجار (راجع الثانية يدوياً)
select cp.customer_name, (cp.paid_at at time zone 'Africa/Tripoli')::date as day, cp.amount, cp.notes
from customer_payments cp
where cp.notes like '%مقايضة من إيجار%'
  and coalesce(nullif(trim(cp.method), ''), 'مقايضة') = 'مقايضة'
  and cp.id not in (select id from barter_date_fix_20261209)
order by cp.customer_name, cp.paid_at;

-- (3) التنفيذ — بعد مراجعة المعاينة فقط
update customer_payments cp
set paid_at = f.new_paid_at
from barter_date_fix_20261209 f
where cp.id = f.id
  and cp.paid_at = f.old_paid_at;   -- لا يلمس سطراً تغيّر بعد إعداد الخطة

-- (4) تحقق: يجب 0
select count(*) as not_applied
from customer_payments cp
join barter_date_fix_20261209 f on f.id = cp.id
where cp.paid_at <> f.new_paid_at;

-- للتراجع:
-- update customer_payments cp set paid_at = f.old_paid_at
-- from barter_date_fix_20261209 f where cp.id = f.id;
