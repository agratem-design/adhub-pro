-- ═══════════════════════════════════════════════════════════════════
-- البهلول — تصحيح تاريخ دفعتي المقايضة اللتين أُعيد ربطهما يوم 09/12 فسُجّلتا 08/12:
--   fe7a76a7-… (عقد صديق #1243: 1210 = 8,750 + 1200 = 3,250)  ← دفعة 06/11/2026
--   559140ed-… (عقد صديق #1328: 1288 = 6,750 + 1332 = 5,250)  ← دفعة 26/11/2026
-- لا يغيّر أي مبلغ. نفّذ الأقسام بالترتيب.
-- ═══════════════════════════════════════════════════════════════════

-- (1) معاينة: يجب 4 أسطر
select id, distributed_payment_id, contract_number, amount, method, paid_at
from customer_payments
where distributed_payment_id in ('fe7a76a7-96f4-4acc-b538-ce919daf7079', '559140ed-b8af-4a01-b510-87f3cf706e4f')
order by distributed_payment_id, contract_number;

-- (2) نسخة احتياطية
create table if not exists customer_payments_backup_20261209_bahloul_dates as
select * from customer_payments
where distributed_payment_id in ('fe7a76a7-96f4-4acc-b538-ce919daf7079', '559140ed-b8af-4a01-b510-87f3cf706e4f');

-- (3) التصحيح (منتصف النهار بتوقيت طرابلس حتى لا ينزاح اليوم)
do $$
declare n int;
begin
  select count(*) into n from customer_payments_backup_20261209_bahloul_dates;
  if n <> 4 then raise exception 'المتوقع 4 أسطر، وُجد % — لم يُعدَّل شيء', n; end if;

  update customer_payments set paid_at = timestamptz '2026-11-06 12:00:00+02'
  where distributed_payment_id = 'fe7a76a7-96f4-4acc-b538-ce919daf7079';

  update customer_payments set paid_at = timestamptz '2026-11-26 12:00:00+02'
  where distributed_payment_id = '559140ed-b8af-4a01-b510-87f3cf706e4f';
end $$;

-- (4) تحقق
select distributed_payment_id, contract_number, amount, (paid_at at time zone 'Africa/Tripoli')::date as day
from customer_payments
where id in (select id from customer_payments_backup_20261209_bahloul_dates)
order by distributed_payment_id, contract_number;

-- للتراجع:
-- update customer_payments cp set paid_at = b.paid_at
-- from customer_payments_backup_20261209_bahloul_dates b where cp.id = b.id;
