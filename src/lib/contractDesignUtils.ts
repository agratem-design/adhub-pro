import { supabase } from '@/integrations/supabase/client';

export const contractDesignCache = new Map<number, string[]>();

/**
 * جلب جميع تصاميم العقد مع الفولباك الكامل المطابق تماماً لـ ContractCard
 * يضمن نفس ترتيب الأولويات، والترتيب التصاعدي لتصاميم المهمة، ودعم الكاش.
 */
// ⚡ منع تكرار نفس الطلب لنفس العقد أثناء تنفيذه (عدة بطاقات تطلب نفس العقد معاً)
const contractDesignInFlight = new Map<number, Promise<string[]>>();

export function fetchContractDesignUrls(
  contractNumber: number,
  contractObj?: any
): Promise<string[]> {
  if (!contractNumber || !Number.isFinite(contractNumber)) return Promise.resolve([]);
  const cached = contractDesignCache.get(contractNumber);
  if (cached && cached.length > 0) return Promise.resolve(cached);
  const pending = contractDesignInFlight.get(contractNumber);
  if (pending) return pending;
  const promise = fetchContractDesignUrlsUncached(contractNumber, contractObj)
    .finally(() => contractDesignInFlight.delete(contractNumber));
  contractDesignInFlight.set(contractNumber, promise);
  return promise;
}

async function fetchContractDesignUrlsUncached(
  contractNumber: number,
  contractObj?: any
): Promise<string[]> {
  if (!contractNumber || !Number.isFinite(contractNumber)) return [];

  // 0. فحص الذاكرة المؤقتة (Cache)
  if (contractDesignCache.has(contractNumber)) {
    const cached = contractDesignCache.get(contractNumber) || [];
    if (cached.length > 0) return cached;
  }

  const allImages: string[] = [];
  const addImage = (url: unknown) => {
    if (typeof url === 'string') {
      const trimmed = url.trim();
      if (
        trimmed &&
        (trimmed.startsWith('http') || trimmed.startsWith('/') || trimmed.startsWith('data:')) &&
        !allImages.includes(trimmed)
      ) {
        allImages.push(trimmed);
      }
    }
  };

  try {
    // 1. استخراج التصاميم المضمنة مباشرة في العقد (design_data)
    let rawInlineDesigns = contractObj?.design_data;
    if (rawInlineDesigns === undefined) {
      const { data: contractRow } = await supabase
        .from('Contract')
        .select('design_data, billboard_ids')
        .eq('Contract_Number', contractNumber)
        .maybeSingle();

      if (contractRow) {
        rawInlineDesigns = contractRow.design_data;
        if (!contractObj) contractObj = contractRow;
        else if (!(contractObj as any).billboard_ids && contractRow.billboard_ids) {
          (contractObj as any).billboard_ids = contractRow.billboard_ids;
        }
      }
    }

    if (rawInlineDesigns) {
      try {
        let parsed = typeof rawInlineDesigns === 'string'
          ? JSON.parse(rawInlineDesigns)
          : rawInlineDesigns;
        // التعامل مع JSON مشفر مرتين (double-stringified)
        if (typeof parsed === 'string') {
          try {
            parsed = JSON.parse(parsed);
          } catch {}
        }
        if (Array.isArray(parsed)) {
          parsed.forEach((design: any) => {
            addImage(design?.designFaceA || design?.faceA || design?.design_face_a || design?.design_face_a_url || design?.designFaceAUrl);
            addImage(design?.designFaceB || design?.faceB || design?.design_face_b || design?.design_face_b_url || design?.designFaceBUrl);
          });
        } else if (parsed && typeof parsed === 'object') {
          addImage(parsed?.designFaceA || parsed?.faceA || parsed?.design_face_a || parsed?.design_face_a_url || parsed?.designFaceAUrl);
          addImage(parsed?.designFaceB || parsed?.faceB || parsed?.design_face_b || parsed?.design_face_b_url || parsed?.designFaceBUrl);
        }
      } catch {
        // Ignore parse errors
      }
    }

    if (allImages.length > 0) {
      contractDesignCache.set(contractNumber, allImages);
      return allImages;
    }

    // 2. أوامر التركيب المرتبطة بهذا العقد (مباشرة أو مدمجة - الأحدث أولوية قصوى)
    const [directTasksRes, combinedTasksRes] = await Promise.all([
      supabase
        .from('installation_tasks')
        .select('id, reinstallation_number, task_type, created_at')
        .eq('contract_id', contractNumber),
      supabase
        .from('installation_tasks')
        .select('id, reinstallation_number, task_type, created_at')
        .contains('contract_ids', [String(contractNumber)]),
    ]);

    const candidateTasksMap = new Map<string, any>();
    (directTasksRes.data || []).forEach(t => candidateTasksMap.set(t.id, t));
    (combinedTasksRes.data || []).forEach(t => candidateTasksMap.set(t.id, t));

    const sortedTasks = Array.from(candidateTasksMap.values()).sort((a, b) => {
      const aRe = a.reinstallation_number ?? -1;
      const bRe = b.reinstallation_number ?? -1;
      if (bRe !== aRe) return bRe - aRe;
      const aDate = a.created_at ? new Date(a.created_at).getTime() : 0;
      const bDate = b.created_at ? new Date(b.created_at).getTime() : 0;
      return bDate - aDate;
    });

    if (sortedTasks.length > 0) {
      const contractBbIds = (contractObj as any)?.billboard_ids
        ? String((contractObj as any).billboard_ids).split(',').map(s => s.trim()).filter(Boolean)
        : [];

      for (const task of sortedTasks) {
        // أ) جلب التصاميم من عناصر المهمة installation_task_items المرتبطة بلوحات هذا العقد أولاً
        let itemsQuery = supabase
          .from('installation_task_items')
          .select('billboard_id, design_face_a, design_face_b')
          .eq('task_id', task.id)
          .or('design_face_a.not.is.null,design_face_b.not.is.null');

        if (contractBbIds.length > 0) {
          itemsQuery = itemsQuery.in('billboard_id', contractBbIds);
        }

        const { data: taskItems } = await itemsQuery;

        (taskItems || []).forEach(item => {
          addImage(item.design_face_a);
          addImage(item.design_face_b);
        });

        // ب) جلب التصاميم من جدول task_designs التابع للمهمة إن لم توجد تصاميم بالعناصر
        if (allImages.length === 0) {
          const { data: taskDesigns } = await supabase
            .from('task_designs')
            .select('design_face_a_url, design_face_b_url, cutout_image_url')
            .eq('task_id', task.id)
            .order('created_at', { ascending: false });

          (taskDesigns || []).forEach(td => {
            addImage(td.design_face_a_url);
            addImage(td.design_face_b_url);
            addImage(td.cutout_image_url);
          });
        }

        if (allImages.length > 0) break;
      }
    }

    // 4. أوامر العمل (composite_tasks)
    if (allImages.length === 0) {
      const { data: compositeTasks } = await supabase
        .from('composite_tasks')
        .select('installation_task_id')
        .eq('contract_id', contractNumber)
        .not('installation_task_id', 'is', null);

      if (compositeTasks && compositeTasks.length > 0) {
        const itIds = compositeTasks
          .map(c => c.installation_task_id)
          .filter((id): id is string => Boolean(id));

        if (itIds.length > 0) {
          const { data: compDesigns } = await supabase
            .from('task_designs')
            .select('design_face_a_url, design_face_b_url')
            .in('task_id', itIds)
            .order('created_at', { ascending: true });

          (compDesigns || []).forEach(td => {
            addImage(td.design_face_a_url);
            addImage(td.design_face_b_url);
          });

          if (allImages.length === 0) {
            const { data: compItems } = await supabase
              .from('installation_task_items')
              .select('design_face_a, design_face_b')
              .in('task_id', itIds)
              .or('design_face_a.not.is.null,design_face_b.not.is.null');

            (compItems || []).forEach(item => {
              addImage(item.design_face_a);
              addImage(item.design_face_b);
            });
          }
        }
      }
    }

    // 5. حالة فولباك من اللوحات المرتبطة بالعقد (فقط تصاميم اللوحات وليس صور الهياكل)
    if (allImages.length === 0) {
      const bbIds = (contractObj as any)?.billboard_ids
        ? String((contractObj as any).billboard_ids)
            .split(',')
            .map(s => Number(s.trim()))
            .filter(n => Number.isFinite(n) && n > 0)
        : [];

      // تصميم سابق على نفس اللوحات لعقود نفس الزبون فقط (تجديد)؛
      // بدون هذا القيد يظهر تصميم زبون آخر رُكّب لاحقاً على اللوحات بعد انتهاء العقد.
      let customerId = (contractObj as any)?.customer_id ?? null;
      if (!customerId && bbIds.length > 0) {
        const { data: own } = await supabase.from('Contract').select('customer_id').eq('Contract_Number', contractNumber).maybeSingle();
        customerId = (own as any)?.customer_id ?? null;
      }
      let sameCustomerTaskIds: string[] = [];
      if (customerId && bbIds.length > 0) {
        const { data: custContracts } = await supabase.from('Contract').select('Contract_Number').eq('customer_id', customerId);
        const nums = (custContracts || []).map((c: any) => Number(c.Contract_Number)).filter(Boolean);
        if (nums.length > 0) {
          const { data: custTasks } = await supabase.from('installation_tasks').select('id').in('contract_id', nums);
          sameCustomerTaskIds = (custTasks || []).map((t: any) => t.id).filter(Boolean);
        }
      }

      if (bbIds.length > 0 && sameCustomerTaskIds.length > 0) {
        const { data: latestPreviousItem } = await supabase
          .from('installation_task_items')
          .select('design_face_a, design_face_b')
          .in('billboard_id', bbIds)
          .in('task_id', sameCustomerTaskIds)
          .or('design_face_a.not.is.null,design_face_b.not.is.null')
          .order('created_at', { ascending: false })
          .limit(1);

        if (latestPreviousItem && latestPreviousItem.length > 0) {
          addImage(latestPreviousItem[0].design_face_a);
          addImage(latestPreviousItem[0].design_face_b);
        }
      }

      if (allImages.length === 0) {
        const { data: billboards } = await supabase
          .from('billboards')
          .select('design_face_a, design_face_b')
          .eq('Contract_Number', contractNumber);

        (billboards || []).forEach(b => {
          addImage(b.design_face_a);
          addImage(b.design_face_b);
        });
      }
    }

    contractDesignCache.set(contractNumber, allImages);
  } catch (err) {
    console.error('Error fetching contract design URLs:', contractNumber, err);
  }

  return allImages;
}
