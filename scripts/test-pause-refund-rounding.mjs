// Isolated PostgreSQL test for pause refund rounding (no network).
// Runtime: npm install --prefix .tmp-contract-db --no-save --package-lock=false @electric-sql/pglite
import { PGlite } from '../.tmp-contract-db/node_modules/@electric-sql/pglite/dist/index.js';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const db = new PGlite();
await db.exec(`
  CREATE SCHEMA auth; CREATE ROLE authenticated;
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$SELECT '11111111-1111-1111-1111-111111111111'::uuid$$;
  CREATE TABLE public."Contract"("Contract_Number" bigint PRIMARY KEY,"Contract Date" text,"End Date" text,billboard_ids text,billboard_prices text,
    billboards_count int,"Total" numeric,"Total Rent" numeric,"Remaining" text,"Total Paid" text,edit_revision bigint DEFAULT 0,
    print_cost_enabled text,installation_enabled boolean);
  CREATE TABLE public.billboards("ID" bigint PRIMARY KEY,"Billboard_Name" text,"Contract_Number" bigint,"Customer_Name" text,"Ad_Type" text,
    "Rent_Start_Date" text,"Rent_End_Date" text,"Status" text,is_visible_in_available boolean);
  CREATE TABLE public.paused_billboards(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),contract_number bigint,billboard_id bigint,billboard_name text,
    pause_date date,original_price numeric,net_rent numeric,full_price numeric,consumed_amount numeric,refund_amount numeric,manual_refund numeric,
    original_start_date date,original_end_date date,deducted_from_contract boolean,notes text,price_snapshot jsonb,price_before_discount numeric,
    net_after_discount numeric,lifecycle_state text DEFAULT 'paused');
  CREATE TABLE public.paused_billboard_replacements(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),paused_billboard_id uuid);
  CREATE TABLE public.installation_tasks(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),contract_id bigint,status text);
  CREATE TABLE public.installation_task_items(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),task_id uuid,billboard_id bigint,status text,
    installation_date text,completed_at text,replacement_status text,replacement_reason text,replacement_cost_bearer text);
  CREATE TABLE public.activity_log(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),action text,entity_type text,entity_id text,contract_number bigint,description text,details jsonb,user_id uuid);
  CREATE FUNCTION public.contract_board_is_installed(p_contract bigint,p_board bigint) RETURNS boolean LANGUAGE sql AS $$
    SELECT EXISTS(SELECT 1 FROM public.installation_task_items i JOIN public.installation_tasks t ON t.id=i.task_id
      WHERE t.contract_id=p_contract AND i.billboard_id=p_board AND i.status='completed')$$;
`);
await db.exec(fs.readFileSync('supabase/migrations/20261118010000_pause_refund_round_up_100.sql', 'utf8'));
await db.exec(fs.readFileSync('supabase/migrations/20261118020000_pause_refund_unexecuted_services.sql', 'utf8'));

const contract = async (n, price, printEnabled, installEnabled) => {
  await db.query(`INSERT INTO "Contract" VALUES ($1,'2026-11-01','2027-02-12',$2,$3,1,$4,$4,$7,'0',0,$5,$6)`,
    [n, String(n), JSON.stringify([price]), price.finalPrice, printEnabled, installEnabled, String(price.finalPrice)]);
  await db.query(`INSERT INTO billboards("ID","Billboard_Name","Contract_Number") VALUES ($1,'B',$2)`, [n, n]);
};
const total = async (n) => Number((await db.query('SELECT "Total" t FROM "Contract" WHERE "Contract_Number"=$1', [n])).rows[0].t);

// 1) 12,300 rental, 103 days (2026-11-01..2027-02-11), pause after 9 days → exact 11,225.24 → rounded up 11,300
await contract(1, { billboardId: '1', finalPrice: 12300, startDate: '2026-11-01', endDate: '2027-02-11' }, 'false', true);
const r1 = (await db.query("SELECT public.pause_contract_billboard_atomic(1,1,'2026-11-10') r")).rows[0].r;
assert.equal(Number(r1.pauseRefund), 11300);
assert.equal(await total(1), 1000);

// 2) Saving the pause card unchanged (patch always carries pause_date + manual_refund:null) must not move the total
const pid = r1.pauseId;
const e1 = (await db.query(`SELECT public.edit_paused_billboard_atomic($1,'{"pause_date":"2026-11-10","manual_refund":null}'::jsonb) r`, [pid])).rows[0].r;
assert.equal(Number(e1.delta), 0, 'unchanged edit must not change total');
assert.equal(await total(1), 1000);
// changing the date uses the same round-up rule: 28 elapsed → 12300*75/103 = 8956.31 → 9,000
await db.query(`SELECT public.edit_paused_billboard_atomic($1,'{"pause_date":"2026-11-29","manual_refund":null}'::jsonb)`, [pid]);
assert.equal(Number((await db.query('SELECT refund_amount r FROM paused_billboards WHERE id=$1', [pid])).rows[0].r), 9000);

// 3) Not installed, print disabled but printCost stored and NOT inside finalPrice: print must not reduce the refund
await contract(2, { billboardId: '2', finalPrice: 3000, printCost: 500, installationCost: 0, startDate: '2026-11-01', endDate: '2026-11-30' }, 'false', true);
const r2 = (await db.query("SELECT public.pause_contract_billboard_atomic(2,2,'2026-11-01') r")).rows[0].r;
assert.equal(Number(r2.pauseRefund), 3000);

// 4) Installed + print enabled: executed services kept, rental refunded (rounded up)
await contract(3, { billboardId: '3', finalPrice: 3500, printCost: 300, installationCost: 200, startDate: '2026-11-01', endDate: '2026-11-30' }, 'true', true);
await db.exec(`INSERT INTO installation_tasks VALUES ('33333333-3333-3333-3333-333333333333',3,'completed');
  INSERT INTO installation_task_items(task_id,billboard_id,status) VALUES ('33333333-3333-3333-3333-333333333333',3,'completed');`);
const r3 = (await db.query("SELECT public.pause_contract_billboard_atomic(3,3,'2026-11-11') r")).rows[0].r;
// rental 3000, 30 days, 20 remaining → 2000 exactly
assert.equal(Number(r3.pauseRefund), 2000);
assert.equal(await total(3), 1500);

// 5) Not installed, print+install enabled: unexecuted services refunded, customer pays elapsed rental only
// price 3800 = rent 3000 + print 300 + install 500; 30 days; 10 elapsed → customer keeps 1000
await contract(5, { billboardId: '5', finalPrice: 3800, printCost: 300, installationCost: 500, startDate: '2026-11-01', endDate: '2026-11-30' }, 'true', true);
const r5 = (await db.query("SELECT public.pause_contract_billboard_atomic(5,5,'2026-11-11') r")).rows[0].r;
assert.equal(Number(r5.pauseRefund), 2800);
assert.equal(await total(5), 1000);
const e5 = (await db.query(`SELECT public.edit_paused_billboard_atomic($1,'{"pause_date":"2026-11-11","manual_refund":null}'::jsonb) r`, [r5.pauseId])).rows[0].r;
assert.equal(Number(e5.delta), 0);
// manual refund up to the full price is allowed for an uninstalled board
await db.query(`SELECT public.edit_paused_billboard_atomic($1,'{"manual_refund":3800}'::jsonb)`, [r5.pauseId]);

console.log('pause refund rounding: all assertions passed');
