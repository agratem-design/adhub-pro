-- مزامنة "Total Paid" و"Remaining" وpayment_status في العقد مع سندات القبض الفعلية.
--
-- المشكلة: save_payment_distribution يحدّث "Total Paid" فقط ولا يحدّث "Remaining"،
-- فيبقى المتبقي على قيمته عند إنشاء العقد (150 عقداً من 314 عند الفحص في 2026-12-02).
-- و13 عقداً قديماً "Total Paid" فيها أقل من مجموع سنداتها الفعلية.
--
-- القاعدة المعتمدة في كل الدوال الحالية (الإيقاف/الاسترداد/الإضافات): Remaining = max(0, Total − Total Paid).
-- هذا الملف يفرضها تلقائياً ثم يصحح البيانات الحالية.
--
-- أثر جانبي معروف: تحديث صف العقد يرفع edit_revision (trigger contract_edit_revision)،
-- فأي نافذة تعديل مفتوحة لعقد مُصحَّح ستطلب إعادة الفتح مرة واحدة.

-- 1) قبل أي إدخال/تحديث للعقد: احسب المتبقي وحالة الدفع من الإجمالي والمدفوع
CREATE OR REPLACE FUNCTION public.contract_derive_remaining()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE paid numeric; total numeric;
BEGIN
  paid  := COALESCE(NULLIF(trim(NEW."Total Paid"::text), '')::numeric, 0);
  total := COALESCE(NEW."Total", 0);
  NEW."Remaining" := greatest(0, total - paid)::text;
  NEW.payment_status := CASE
    WHEN paid >= total THEN 'paid'
    WHEN paid > 0 THEN 'partial'
    ELSE 'unpaid'
  END;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS contract_derive_remaining ON public."Contract";
CREATE TRIGGER contract_derive_remaining
  BEFORE INSERT OR UPDATE OF "Total", "Total Paid", "Remaining", payment_status ON public."Contract"
  FOR EACH ROW EXECUTE FUNCTION public.contract_derive_remaining();

-- 2) عند أي تغيير في السندات: أعد حساب "Total Paid" للعقد (والقديم إن تغير رقم العقد)
CREATE OR REPLACE FUNCTION public.recompute_contract_paid(p_contract bigint)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE paid numeric;
BEGIN
  IF p_contract IS NULL THEN RETURN; END IF;
  SELECT COALESCE(sum(amount), 0) INTO paid
    FROM public.customer_payments
   WHERE contract_number = p_contract
     AND entry_type IN ('payment', 'receipt', 'account_payment');
  UPDATE public."Contract"
     SET "Total Paid" = paid::text
   WHERE "Contract_Number" = p_contract
     AND COALESCE(NULLIF(trim("Total Paid"::text), '')::numeric, 0) IS DISTINCT FROM paid;
END $$;
REVOKE ALL ON FUNCTION public.recompute_contract_paid(bigint) FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.customer_payments_sync_contract()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    PERFORM public.recompute_contract_paid(OLD.contract_number);
  END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') AND (TG_OP = 'INSERT' OR NEW.contract_number IS DISTINCT FROM OLD.contract_number
      OR NEW.amount IS DISTINCT FROM OLD.amount OR NEW.entry_type IS DISTINCT FROM OLD.entry_type) THEN
    PERFORM public.recompute_contract_paid(NEW.contract_number);
  END IF;
  RETURN NULL;
END $$;

DROP TRIGGER IF EXISTS customer_payments_sync_contract ON public.customer_payments;
CREATE TRIGGER customer_payments_sync_contract
  AFTER INSERT OR UPDATE OR DELETE ON public.customer_payments
  FOR EACH ROW EXECUTE FUNCTION public.customer_payments_sync_contract();

-- 3) تصحيح البيانات الحالية
-- 3أ) "Total Paid" المختلف عن السندات (13 عقداً عند الفحص)
UPDATE public."Contract" c
   SET "Total Paid" = s.paid::text
  FROM (
    SELECT c2."Contract_Number" AS cn, COALESCE(sum(p.amount), 0) AS paid
      FROM public."Contract" c2
      LEFT JOIN public.customer_payments p
        ON p.contract_number = c2."Contract_Number"
       AND p.entry_type IN ('payment', 'receipt', 'account_payment')
     GROUP BY c2."Contract_Number"
  ) s
 WHERE c."Contract_Number" = s.cn
   AND COALESCE(NULLIF(trim(c."Total Paid"::text), '')::numeric, 0) IS DISTINCT FROM s.paid;

-- 3ب) المتبقي/حالة الدفع غير المطابقة (يحسبها الـ trigger أعلاه)
UPDATE public."Contract"
   SET "Remaining" = "Remaining"
 WHERE COALESCE(NULLIF(trim("Remaining"::text), '')::numeric, 0)
         IS DISTINCT FROM greatest(0, COALESCE("Total", 0) - COALESCE(NULLIF(trim("Total Paid"::text), '')::numeric, 0))
    OR payment_status IS DISTINCT FROM CASE
         WHEN COALESCE(NULLIF(trim("Total Paid"::text), '')::numeric, 0) >= COALESCE("Total", 0) THEN 'paid'
         WHEN COALESCE(NULLIF(trim("Total Paid"::text), '')::numeric, 0) > 0 THEN 'partial'
         ELSE 'unpaid' END;
