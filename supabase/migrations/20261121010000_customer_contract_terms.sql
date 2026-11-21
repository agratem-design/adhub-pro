ALTER TABLE public.customers
  ADD COLUMN IF NOT EXISTS contract_term_overrides jsonb NOT NULL DEFAULT '[]'::jsonb
  CHECK (jsonb_typeof(contract_term_overrides) = 'array');
