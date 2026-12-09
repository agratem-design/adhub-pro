-- إضافة خيارات: تكلفة الإيجار مجانية، ونظام تسعير التركيب (ثابت حسب المقاس أو بالمتر)
ALTER TABLE public."Contract"
  ADD COLUMN IF NOT EXISTS free_rental boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS install_pricing_mode text DEFAULT 'fixed',
  ADD COLUMN IF NOT EXISTS install_price_per_meter numeric DEFAULT 0;
