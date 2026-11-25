ALTER TABLE public.purchase_invoices
  ADD COLUMN IF NOT EXISTS image_url text;

ALTER TABLE public.sales_invoices
  ADD COLUMN IF NOT EXISTS image_url text;
