-- تحسين دقة ملاحق العقود:
-- 1) استبعاد الحقول الداخلية والمكررة وتطبيع أسعار اللوحات ومدة السنة في مقارنة التعديلات
-- 2) دمج التعديلات المتتالية السريعة خلال 3 دقائق ضمن ملحق واحد (وتحديث transaction_id و created_at)
-- 3) تنظيف وأرشفة الملاحق الوسطية المكررة للعقد #1191 (سيراميك وزيوت) وترقيمها بشكل نظيف (#1 و #2)

CREATE OR REPLACE FUNCTION public.normalize_billboard_prices_for_amendment(p_prices jsonb)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT CASE
    WHEN jsonb_typeof(p_prices) <> 'array' THEN p_prices
    ELSE COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'billboardId', COALESCE(elem->>'billboardId', ''),
          'finalPrice', CASE
            WHEN COALESCE(elem->>'finalPrice', '') ~ '^-?\d+(\.\d+)?$' THEN (elem->>'finalPrice')::numeric
            WHEN COALESCE(elem->>'totalBillboardPrice', '') ~ '^-?\d+(\.\d+)?$' THEN (elem->>'totalBillboardPrice')::numeric
            WHEN COALESCE(elem->>'contractPrice', '') ~ '^-?\d+(\.\d+)?$' THEN (elem->>'contractPrice')::numeric
            ELSE 0
          END,
          'startDate', COALESCE(elem->>'startDate', ''),
          'endDate', COALESCE(elem->>'endDate', ''),
          'printCost', CASE
            WHEN COALESCE(elem->>'printCost', '') ~ '^-?\d+(\.\d+)?$' THEN (elem->>'printCost')::numeric
            ELSE 0
          END,
          'installationCost', CASE
            WHEN COALESCE(elem->>'installationCost', '') ~ '^-?\d+(\.\d+)?$' THEN (elem->>'installationCost')::numeric
            ELSE 0
          END
        )
        ORDER BY COALESCE(elem->>'billboardId', '')
      )
      FROM jsonb_array_elements(p_prices) elem
    ), '[]'::jsonb)
  END
$$;

CREATE OR REPLACE FUNCTION public.contract_version_business_data(p_record jsonb)
RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
  result jsonb;
  key text;
BEGIN
  result := p_record - ARRAY[
    'id', 'edit_revision', 'created_at', 'updated_at', 'Total Paid', 'Remaining',
    'billboards_data', 'saved_billboards_data', 'pricing_snapshot',
    'design_data', 'friend_rental_data', 'base_rent', 'fee',
    'Payment 1', 'Payment 2', 'Payment 3',
    'operating_fee_rate', 'partnership_operating_fee_rate'
  ];

  SELECT COALESCE(jsonb_object_agg(e.key, e.value), '{}'::jsonb)
    INTO result
    FROM jsonb_each(result) e
   WHERE left(e.key, 1) <> '_';

  FOREACH key IN ARRAY ARRAY['billboard_prices', 'installments_data', 'single_face_billboards', 'partnership_operating_data'] LOOP
    IF jsonb_typeof(result->key) = 'string' THEN
      BEGIN
        result := jsonb_set(result, ARRAY[key], (result->>key)::jsonb);
      EXCEPTION WHEN invalid_text_representation THEN
        NULL;
      END;
    END IF;
  END LOOP;

  IF result ? 'Duration' AND (result->>'Duration') IN ('12 شهر', '12 شهراً', '12 شهرا') THEN
    result := jsonb_set(result, ARRAY['Duration'], to_jsonb('سنة كاملة'::text));
  END IF;

  IF jsonb_typeof(result->'billboard_prices') = 'array' THEN
    result := jsonb_set(result, ARRAY['billboard_prices'], public.normalize_billboard_prices_for_amendment(result->'billboard_prices'));
  END IF;

  IF jsonb_typeof(result->'installments_data') = 'array' THEN
    result := jsonb_set(
      result,
      ARRAY['installments_data'],
      COALESCE((
        SELECT jsonb_agg(elem - ARRAY['distributionPlan'])
        FROM jsonb_array_elements(result->'installments_data') elem
      ), '[]'::jsonb)
    );
  END IF;

  RETURN result;
END $$;

CREATE OR REPLACE FUNCTION public.capture_contract_amendment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  old_data jsonb;
  new_data jsonb;
  ids text[];
  latest integer;
  existing public.contract_amendments%ROWTYPE;
  before_doc jsonb;
  after_doc jsonb;
  diff jsonb;
  before_total numeric;
BEGIN
  old_data := public.contract_version_business_data(to_jsonb(OLD));
  new_data := public.contract_version_business_data(to_jsonb(NEW));
  IF old_data = new_data THEN
    RETURN NEW;
  END IF;

  SELECT max(amendment_number) INTO latest
    FROM public.contract_amendments
   WHERE contract_number = NEW."Contract_Number";

  IF latest IS NULL THEN
    ids := array_remove(regexp_split_to_array(COALESCE(OLD.billboard_ids, ''), '\s*,\s*'), '');
    IF cardinality(ids) = 0 OR EXISTS(
      SELECT 1 FROM unnest(ids) id
       WHERE NOT public.contract_board_is_installed(OLD."Contract_Number"::bigint, id::bigint)
    ) THEN
      RETURN NEW;
    END IF;
    before_doc := public.snapshot_contract_document(to_jsonb(OLD));
    INSERT INTO public.contract_amendments(
      contract_number, amendment_number, transaction_id, created_by, snapshot, previous_snapshot, total_before, total_after
    ) VALUES (
      OLD."Contract_Number", 0, txid_current(), auth.uid(), before_doc, before_doc, COALESCE(OLD."Total", 0), COALESCE(OLD."Total", 0)
    );
    latest := 0;
  END IF;

  -- دمج التعديلات المتتالية في نفس المعاملة أو خلال 3 دقائق لتفادي تراكم ملاحق وسيطة بلا فائدة
  SELECT * INTO existing
    FROM public.contract_amendments
   WHERE contract_number = NEW."Contract_Number"
     AND amendment_number > 0
     AND (transaction_id = txid_current() OR created_at >= (now() - INTERVAL '3 minutes'))
   ORDER BY amendment_number DESC
   LIMIT 1;

  before_doc := COALESCE(existing.previous_snapshot, before_doc, public.snapshot_contract_document(to_jsonb(OLD)));
  old_data := public.contract_version_business_data(before_doc);

  IF old_data = new_data THEN
    IF existing.id IS NOT NULL THEN
      DELETE FROM public.contract_amendments WHERE id = existing.id;
    END IF;
    RETURN NEW;
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object('field', k, 'before', old_data->k, 'after', new_data->k) ORDER BY k), '[]'::jsonb)
    INTO diff
    FROM (SELECT jsonb_object_keys(old_data || new_data) k) keys
   WHERE old_data->k IS DISTINCT FROM new_data->k;

  IF jsonb_array_length(diff) = 0 THEN
    IF existing.id IS NOT NULL THEN
      DELETE FROM public.contract_amendments WHERE id = existing.id;
    END IF;
    RETURN NEW;
  END IF;

  after_doc := public.snapshot_contract_document(to_jsonb(NEW));
  before_total := COALESCE(
    CASE WHEN COALESCE(before_doc->>'Total', '') ~ '^-?\d+(\.\d+)?$' THEN (before_doc->>'Total')::numeric ELSE NULL END,
    OLD."Total",
    0
  );

  IF existing.id IS NULL THEN
    INSERT INTO public.contract_amendments(
      contract_number, amendment_number, transaction_id, created_by, snapshot, previous_snapshot, changes, total_before, total_after
    ) VALUES (
      NEW."Contract_Number", latest + 1, txid_current(), auth.uid(), after_doc, before_doc, diff, before_total, COALESCE(NEW."Total", 0)
    );
  ELSE
    UPDATE public.contract_amendments
       SET transaction_id = txid_current(),
           created_at = now(),
           snapshot = after_doc,
           changes = diff,
           total_before = before_total,
           total_after = COALESCE(NEW."Total", 0)
     WHERE id = existing.id;
  END IF;

  RETURN NEW;
END $$;

CREATE TABLE IF NOT EXISTS public.contract_amendments_archive
  (LIKE public.contract_amendments INCLUDING DEFAULTS);

-- إصلاح تاريخ الملاحق للعقد #1191 (سيراميك وزيوت):
-- #1..#4 كانت نقرات متتالية خلال دقيقتين لتبديل لوحة واحدة موقوفة (#21 -> #1236) -> تُدمج في ملحق #1
-- #5 هو التعديل الفعلي الأحدث بتاريخ 2026-11-15 -> يُرقّم #2 بفروق واضحة ونظيفة
DO $$
DECLARE
  a0 public.contract_amendments%ROWTYPE;
  a1 public.contract_amendments%ROWTYPE;
  a4 public.contract_amendments%ROWTYPE;
  a5 public.contract_amendments%ROWTYPE;
  base_prices jsonb;
  fixed_prices_4 jsonb;
  fixed_snapshot_4 jsonb;
  diff_1 jsonb;
  diff_2 jsonb;
  old_d jsonb;
  new_d jsonb;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.contract_amendments WHERE contract_number = 1191 AND amendment_number = 5
  ) THEN
    RETURN;
  END IF;

  SELECT * INTO a0 FROM public.contract_amendments WHERE contract_number = 1191 AND amendment_number = 0;
  SELECT * INTO a1 FROM public.contract_amendments WHERE contract_number = 1191 AND amendment_number = 1;
  SELECT * INTO a4 FROM public.contract_amendments WHERE contract_number = 1191 AND amendment_number = 4;
  SELECT * INTO a5 FROM public.contract_amendments WHERE contract_number = 1191 AND amendment_number = 5;

  IF a0.id IS NULL OR a1.id IS NULL OR a4.id IS NULL OR a5.id IS NULL THEN
    RETURN;
  END IF;

  INSERT INTO public.contract_amendments_archive
  SELECT * FROM public.contract_amendments
   WHERE contract_number = 1191 AND amendment_number IN (2, 3, 4);

  base_prices := CASE
    WHEN jsonb_typeof(a0.snapshot->'billboard_prices') = 'string' THEN (a0.snapshot->>'billboard_prices')::jsonb
    ELSE COALESCE(a0.snapshot->'billboard_prices', '[]'::jsonb)
  END;

  fixed_prices_4 := COALESCE((
    SELECT jsonb_agg(elem ORDER BY elem->>'billboardId')
    FROM (
      SELECT elem FROM jsonb_array_elements(base_prices) elem WHERE elem->>'billboardId' IN ('58', '89')
      UNION ALL
      SELECT elem FROM jsonb_array_elements(
        CASE
          WHEN jsonb_typeof(a4.snapshot->'billboard_prices') = 'string' THEN (a4.snapshot->>'billboard_prices')::jsonb
          ELSE COALESCE(a4.snapshot->'billboard_prices', '[]'::jsonb)
        END
      ) elem WHERE elem->>'billboardId' = '1236'
    ) combined
  ), '[]'::jsonb);

  fixed_snapshot_4 := jsonb_set(a4.snapshot, ARRAY['billboard_prices'], fixed_prices_4);

  old_d := public.contract_version_business_data(a0.snapshot);
  new_d := public.contract_version_business_data(fixed_snapshot_4);
  SELECT COALESCE(jsonb_agg(jsonb_build_object('field', k, 'before', old_d->k, 'after', new_d->k) ORDER BY k), '[]'::jsonb)
    INTO diff_1
    FROM (SELECT jsonb_object_keys(old_d || new_d) k) keys
   WHERE old_d->k IS DISTINCT FROM new_d->k;

  UPDATE public.contract_amendments
     SET created_at = a4.created_at,
         snapshot = fixed_snapshot_4,
         previous_snapshot = a0.snapshot,
         changes = diff_1,
         total_before = COALESCE(a0.total_before, 148500),
         total_after = COALESCE(a4.total_after, 148500)
   WHERE id = a1.id;

  DELETE FROM public.contract_amendments
   WHERE contract_number = 1191 AND amendment_number IN (2, 3, 4);

  UPDATE public.installation_tasks
     SET amendment_number = 1
   WHERE contract_id = 1191 AND amendment_number IN (2, 3, 4);

  UPDATE public.removal_tasks
     SET amendment_number = 1
   WHERE contract_id = 1191 AND amendment_number IN (2, 3, 4);

  old_d := public.contract_version_business_data(fixed_snapshot_4);
  new_d := public.contract_version_business_data(a5.snapshot);
  SELECT COALESCE(jsonb_agg(jsonb_build_object('field', k, 'before', old_d->k, 'after', new_d->k) ORDER BY k), '[]'::jsonb)
    INTO diff_2
    FROM (SELECT jsonb_object_keys(old_d || new_d) k) keys
   WHERE old_d->k IS DISTINCT FROM new_d->k;

  UPDATE public.contract_amendments
     SET amendment_number = 2,
         previous_snapshot = fixed_snapshot_4,
         changes = diff_2,
         total_before = COALESCE(a4.total_after, 148500)
   WHERE id = a5.id;
END $$;
