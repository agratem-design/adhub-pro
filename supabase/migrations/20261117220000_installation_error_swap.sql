-- تصحيح خطأ تركيب: استبدال لوحة رُكّبت بالخطأ بلوحة أخرى بنفس المقاس
-- دون أي أثر في العقد: لا إيقاف، لا ملحق، لا تغيير في السعر أو الإجمالي أو التواريخ.
-- اللوحة البديلة تأخذ مكان الأصلية (نفس الموضع والسعر)، وبنود التركيب/الطباعة/القص
-- تنتقل إليها، ويُعاد بند التركيب إلى «قيد الانتظار» لتركيبها فعلياً.

-- 1) حارس عام لمشغلات العقد التي تُنشئ ملاحق أو مهام تلقائياً.
--    يُحقن في نص الدالة الحية (دون استبدال منطقها) ويُفعّل فقط داخل معاملة التصحيح.
DO $$
DECLARE
  fn record;
  def text;
  guard constant text := E'\n  IF current_setting(''app.skip_contract_side_effects'', true) = ''on'' THEN RETURN COALESCE(NEW, OLD); END IF;\n';
BEGIN
  FOR fn IN
    SELECT DISTINCT p.oid
      FROM pg_trigger t
      JOIN pg_proc p ON p.oid = t.tgfoid
      JOIN pg_language l ON l.oid = p.prolang
     WHERE t.tgrelid = 'public."Contract"'::regclass
       AND NOT t.tgisinternal
       AND l.lanname = 'plpgsql'
  LOOP
    def := pg_get_functiondef(fn.oid);
    CONTINUE WHEN def LIKE '%app.skip_contract_side_effects%';
    -- فقط المشغلات التي تنشئ ملاحق أو سجل تعديلات العقد أو مهام تشغيلية
    CONTINUE WHEN def !~ '(contract_amendments|contract_history|installation_tasks|removal_tasks|print_tasks|cutout_tasks|contract_addendum)';
    def := regexp_replace(def, E'(\\n\\s*BEGIN\\M)', E'\\1' || replace(guard, '\', '\\'), '');
    EXECUTE def;
  END LOOP;
END $$;

-- 2) دالة التصحيح الذرية
CREATE OR REPLACE FUNCTION public.swap_billboard_installation_error(
  p_contract_number bigint,
  p_original_billboard_id bigint,
  p_replacement_billboard_id bigint,
  p_request_id text DEFAULT NULL,
  p_reason text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  c public."Contract"%ROWTYPE;
  b public.billboards%ROWTYPE;
  r public.billboards%ROWTYPE;
  ids text[];
  idx int;
  prices jsonb;
  data jsonb;
  preserved numeric := 0;
  prev jsonb;
  result jsonb;
  note text;
  moved_items int := 0;
  reason text := NULLIF(btrim(COALESCE(p_reason, '')), '');
  rid text := COALESCE(NULLIF(btrim(COALESCE(p_request_id, '')), ''), gen_random_uuid()::text);
BEGIN
  IF auth.uid() IS NULL AND current_user NOT IN ('postgres', 'service_role') THEN
    RAISE EXCEPTION 'PERMISSION_DENIED' USING ERRCODE = 'P0001';
  END IF;
  IF p_contract_number IS NULL OR p_original_billboard_id IS NULL OR p_replacement_billboard_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'code', 'INVALID_INPUT', 'message', 'بيانات التبديل غير مكتملة');
  END IF;
  IF p_original_billboard_id = p_replacement_billboard_id THEN
    RETURN jsonb_build_object('success', false, 'code', 'SAME_BILLBOARD', 'message', 'لا يمكن استبدال اللوحة بنفسها');
  END IF;

  SELECT * INTO c FROM public."Contract" WHERE "Contract_Number" = p_contract_number FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'code', 'CONTRACT_NOT_FOUND', 'message', 'العقد غير موجود');
  END IF;

  -- إعادة المحاولة بنفس المعرّف تُرجع النتيجة نفسها دون تكرار
  SELECT details->'result' INTO prev FROM public.activity_log
   WHERE action = 'installation_error_swap' AND contract_number = p_contract_number
     AND details->>'requestId' = rid LIMIT 1;
  IF prev IS NOT NULL THEN
    RETURN prev || jsonb_build_object('already_processed', true);
  END IF;

  PERFORM 1 FROM public.billboards WHERE "ID" IN (p_original_billboard_id, p_replacement_billboard_id) ORDER BY "ID" FOR UPDATE;
  SELECT * INTO b FROM public.billboards WHERE "ID" = p_original_billboard_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'code', 'OLD_BILLBOARD_NOT_FOUND', 'message', 'اللوحة الحالية غير موجودة');
  END IF;
  SELECT * INTO r FROM public.billboards WHERE "ID" = p_replacement_billboard_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'code', 'NEW_BILLBOARD_NOT_FOUND', 'message', 'اللوحة البديلة غير موجودة');
  END IF;

  ids := array_remove(regexp_split_to_array(COALESCE(c.billboard_ids, ''), '\s*,\s*'), '');
  idx := array_position(ids, p_original_billboard_id::text);
  IF idx IS NULL THEN
    RETURN jsonb_build_object('success', false, 'code', 'OLD_BILLBOARD_NOT_IN_CONTRACT', 'message', 'اللوحة الحالية غير مدرجة في هذا العقد');
  END IF;
  IF p_replacement_billboard_id::text = ANY(ids) THEN
    RETURN jsonb_build_object('success', false, 'code', 'NEW_BILLBOARD_ALREADY_IN_CONTRACT', 'message', 'اللوحة البديلة موجودة بالفعل داخل هذا العقد');
  END IF;
  IF r."Contract_Number" IS NOT NULL OR r.is_visible_in_available = false OR r."Status" IN ('صيانة', 'إزالة') THEN
    RETURN jsonb_build_object('success', false, 'code', 'CANDIDATE_NOT_AVAILABLE', 'message', 'اللوحة البديلة غير متاحة حالياً');
  END IF;
  IF b.size_id IS NULL OR b.size_id IS DISTINCT FROM r.size_id THEN
    RETURN jsonb_build_object('success', false, 'code', 'SIZE_MISMATCH', 'message', 'يجب اختيار لوحة بديلة بنفس المقاس');
  END IF;

  -- استبدال الهوية في نفس الموضع مع إبقاء كل الأرقام والتواريخ كما هي
  ids[idx] := p_replacement_billboard_id::text;

  BEGIN prices := NULLIF(btrim(COALESCE(c.billboard_prices, '')), '')::jsonb;
  EXCEPTION WHEN others THEN prices := NULL; END;
  IF jsonb_typeof(prices) = 'array' THEN
    SELECT COALESCE(max(COALESCE(NULLIF(p->>'finalPrice','')::numeric, NULLIF(p->>'contractPrice','')::numeric, 0)), 0)
      INTO preserved
      FROM jsonb_array_elements(prices) p
     WHERE COALESCE(p->>'billboardId', p->>'billboard_id', p->>'id', p->>'ID') = p_original_billboard_id::text;
    SELECT jsonb_agg(
             CASE WHEN COALESCE(p->>'billboardId', p->>'billboard_id', p->>'id', p->>'ID') = p_original_billboard_id::text THEN
               p || jsonb_build_object('billboardId', p_replacement_billboard_id::text)
                 || CASE WHEN p ? 'billboard_id' THEN jsonb_build_object('billboard_id', p_replacement_billboard_id::text) ELSE '{}'::jsonb END
                 || CASE WHEN p ? 'id' THEN jsonb_build_object('id', p_replacement_billboard_id::text) ELSE '{}'::jsonb END
                 || CASE WHEN p ? 'ID' THEN jsonb_build_object('ID', p_replacement_billboard_id) ELSE '{}'::jsonb END
                 || CASE WHEN p ? 'billboardName' THEN jsonb_build_object('billboardName', r."Billboard_Name") ELSE '{}'::jsonb END
             ELSE p END ORDER BY o)
      INTO prices
      FROM jsonb_array_elements(prices) WITH ORDINALITY AS e(p, o);
  END IF;

  BEGIN data := NULLIF(btrim(COALESCE(c.billboards_data, '')), '')::jsonb;
  EXCEPTION WHEN others THEN data := NULL; END;
  IF jsonb_typeof(data) = 'array' THEN
    SELECT jsonb_agg(
             CASE WHEN COALESCE(d->>'ID', d->>'id') = p_original_billboard_id::text THEN
               d || jsonb_build_object(
                 'id', p_replacement_billboard_id::text, 'ID', p_replacement_billboard_id,
                 'name', r."Billboard_Name", 'Billboard_Name', r."Billboard_Name",
                 'location', COALESCE(r."Nearest_Landmark", ''), 'Nearest_Landmark', COALESCE(r."Nearest_Landmark", ''),
                 'city', COALESCE(r."City", ''), 'City', COALESCE(r."City", ''),
                 'size', COALESCE(r."Size", ''), 'Size', COALESCE(r."Size", ''),
                 'level', COALESCE(r."Level", ''), 'Level', COALESCE(r."Level", ''),
                 'image', COALESCE(r."Image_URL", ''), 'Image_URL', COALESCE(r."Image_URL", ''))
             ELSE d END ORDER BY o)
      INTO data
      FROM jsonb_array_elements(data) WITH ORDINALITY AS e(d, o);
  END IF;

  -- لا ملحق ولا مهام تلقائية لهذا التحديث فقط
  PERFORM set_config('app.skip_contract_side_effects', 'on', true);

  UPDATE public."Contract"
     SET billboard_ids = array_to_string(ids, ','),
         billboard_prices = CASE WHEN prices IS NOT NULL THEN prices::text ELSE billboard_prices END,
         billboards_data = CASE WHEN data IS NOT NULL THEN data::text ELSE billboards_data END
   WHERE "Contract_Number" = p_contract_number;

  PERFORM set_config('app.skip_contract_side_effects', 'off', true);

  -- البديلة تأخذ فترة الإيجار نفسها للأصلية، والأصلية تعود متاحة
  UPDATE public.billboards
     SET "Contract_Number" = p_contract_number,
         "Customer_Name" = COALESCE(b."Customer_Name", c."Customer Name"),
         "Ad_Type" = COALESCE(b."Ad_Type", c."Ad Type"),
         "Rent_Start_Date" = COALESCE(b."Rent_Start_Date", c."Contract Date"),
         "Rent_End_Date" = COALESCE(b."Rent_End_Date", c."End Date"),
         "Status" = 'مؤجر'
   WHERE "ID" = p_replacement_billboard_id;

  UPDATE public.billboards
     SET "Contract_Number" = NULL, "Customer_Name" = NULL, "Ad_Type" = NULL,
         "Rent_Start_Date" = NULL, "Rent_End_Date" = NULL, "Status" = 'متاح'
   WHERE "ID" = p_original_billboard_id;

  -- بنود التركيب: تنتقل للبديلة وتعود «قيد الانتظار» (التركيب الخاطئ لا يُحتسب على الزبون)
  note := ' [تصحيح خطأ تركيب: كانت على ' || COALESCE(b."Billboard_Name", '#' || p_original_billboard_id) || COALESCE(' — ' || reason, '') || ']';
  UPDATE public.installation_task_items i
     SET billboard_id = p_replacement_billboard_id,
         status = 'pending',
         installation_date = NULL,
         completed_at = NULL,
         installed_image_url = NULL,
         installed_image_face_a_url = NULL,
         installed_image_face_b_url = NULL,
         fallback_path_installed_a = NULL,
         fallback_path_installed_b = NULL,
         notes = COALESCE(i.notes, '') || note
    FROM public.installation_tasks t
   WHERE t.id = i.task_id
     AND t.contract_id = p_contract_number
     AND i.billboard_id = p_original_billboard_id;
  GET DIAGNOSTICS moved_items = ROW_COUNT;

  UPDATE public.installation_tasks t
     SET status = 'in_progress'
   WHERE t.contract_id = p_contract_number
     AND t.status = 'completed'
     AND EXISTS (SELECT 1 FROM public.installation_task_items i
                  WHERE i.task_id = t.id AND i.billboard_id = p_replacement_billboard_id AND i.status = 'pending');

  -- الطباعة والقص بنفس المقاس: تنتقل كما هي
  UPDATE public.print_task_items SET billboard_id = p_replacement_billboard_id
   WHERE billboard_id = p_original_billboard_id
     AND task_id IN (SELECT id FROM public.print_tasks WHERE contract_id = p_contract_number);
  UPDATE public.cutout_task_items SET billboard_id = p_replacement_billboard_id
   WHERE billboard_id = p_original_billboard_id
     AND task_id IN (SELECT id FROM public.cutout_tasks WHERE contract_id = p_contract_number);

  -- إن كانت الأصلية نفسها بديلة لإيقاف سابق، يتحول المؤشر للبديلة الجديدة
  UPDATE public.paused_billboard_replacements
     SET replacement_billboard_id = p_replacement_billboard_id,
         replacement_billboard_name = r."Billboard_Name"
   WHERE contract_number = p_contract_number
     AND replacement_billboard_id = p_original_billboard_id;

  -- إيجارات لوحات الأصدقاء
  UPDATE public.friend_billboard_rentals
     SET billboard_id = p_replacement_billboard_id
   WHERE contract_number = p_contract_number
     AND billboard_id = p_original_billboard_id
     AND COALESCE(used_as_payment, 0) = 0
     AND NOT EXISTS (SELECT 1 FROM public.friend_billboard_rentals x
                      WHERE x.contract_number = p_contract_number AND x.billboard_id = p_replacement_billboard_id);

  result := jsonb_build_object(
    'success', true,
    'mode', 'installation_error',
    'contract_number', p_contract_number,
    'original_billboard_id', p_original_billboard_id,
    'replacement_billboard_id', p_replacement_billboard_id,
    'preserved_contract_price', preserved,
    'contract_total_before', c."Total",
    'contract_total_after', c."Total",
    'moved_installation_items', moved_items,
    'new_billboard_ids', to_jsonb(ids),
    'updated_billboard_prices', prices);

  -- سجل تشغيلي فقط (ليس ملحق عقد)
  INSERT INTO public.activity_log(action, entity_type, entity_id, contract_number, description, details, user_id)
  VALUES ('installation_error_swap', 'contract', p_contract_number::text, p_contract_number,
          'تصحيح خطأ تركيب: اللوحة #' || p_original_billboard_id || ' ← #' || p_replacement_billboard_id,
          jsonb_build_object('requestId', rid, 'reason', reason, 'result', result), auth.uid());

  RETURN result;
END $$;

REVOKE ALL ON FUNCTION public.swap_billboard_installation_error(bigint, bigint, bigint, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.swap_billboard_installation_error(bigint, bigint, bigint, text, text) TO authenticated, service_role;
