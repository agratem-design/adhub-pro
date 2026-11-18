// Isolated PostgreSQL test for swap_billboard_installation_error (no network).
// Runtime: npm install --prefix .tmp-contract-db --no-save --package-lock=false @electric-sql/pglite
import { PGlite } from '../.tmp-contract-db/node_modules/@electric-sql/pglite/dist/index.js';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const db = new PGlite();
await db.exec(`
  CREATE SCHEMA auth; CREATE ROLE authenticated; CREATE ROLE anon; CREATE ROLE service_role;
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$SELECT '11111111-1111-1111-1111-111111111111'::uuid$$;
  CREATE TABLE public."Contract"("Contract_Number" bigint PRIMARY KEY,"Customer Name" text,"Ad Type" text,"Contract Date" text,"End Date" text,
    billboard_ids text,billboard_prices text,billboards_data text,"Total" numeric);
  CREATE TABLE public.billboards("ID" bigint PRIMARY KEY,"Billboard_Name" text,"Contract_Number" bigint,"Customer_Name" text,"Ad_Type" text,
    "Rent_Start_Date" text,"Rent_End_Date" text,"Status" text,"Size" text,size_id int,is_visible_in_available boolean,
    "Nearest_Landmark" text,"City" text,"Level" text,"Image_URL" text);
  CREATE TABLE public.installation_tasks(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),contract_id bigint,status text);
  CREATE TABLE public.installation_task_items(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),task_id uuid,billboard_id bigint,status text,
    installation_date text,completed_at text,installed_image_url text,installed_image_face_a_url text,installed_image_face_b_url text,
    fallback_path_installed_a text,fallback_path_installed_b text,notes text);
  CREATE TABLE public.print_tasks(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),contract_id bigint);
  CREATE TABLE public.print_task_items(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),task_id uuid,billboard_id bigint,status text);
  CREATE TABLE public.cutout_tasks(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),contract_id bigint);
  CREATE TABLE public.cutout_task_items(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),task_id uuid,billboard_id bigint,status text);
  CREATE TABLE public.paused_billboard_replacements(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),contract_number bigint,replacement_billboard_id bigint,replacement_billboard_name text);
  CREATE TABLE public.friend_billboard_rentals(contract_number bigint,billboard_id bigint,used_as_payment numeric);
  CREATE TABLE public.activity_log(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),action text,entity_type text,entity_id text,contract_number bigint,description text,details jsonb,user_id uuid);
  CREATE TABLE public.contract_amendments(id serial,contract_number bigint);
  -- simulated amendment trigger (must be skipped) and an unrelated one (must keep running)
  CREATE FUNCTION public.capture_contract_amendment() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN
    INSERT INTO public.contract_amendments(contract_number) VALUES (NEW."Contract_Number");
    RETURN NEW;
  END $$;
  CREATE TRIGGER a00_capture_contract_amendment AFTER UPDATE ON public."Contract" FOR EACH ROW EXECUTE FUNCTION public.capture_contract_amendment();
  CREATE TABLE public.fin_log(n int);
  CREATE FUNCTION public.update_fin() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN INSERT INTO public.fin_log VALUES (1); RETURN NEW; END $$;
  CREATE TRIGGER fin AFTER UPDATE ON public."Contract" FOR EACH ROW EXECUTE FUNCTION public.update_fin();
`);
const sql = fs.readFileSync('supabase/migrations/20261117220000_installation_error_swap.sql', 'utf8');
await db.exec(sql);
await db.exec(sql); // re-runnable: guard not injected twice
const def = (await db.query("SELECT pg_get_functiondef('public.capture_contract_amendment'::regproc) d")).rows[0].d;
assert.equal(def.split('app.skip_contract_side_effects').length - 1, 1);

const prices = [
  { billboardId: '10', finalPrice: 3500, printCost: 300, installationCost: 200, startDate: '2026-10-01', endDate: '2026-12-30' },
  { billboardId: '11', finalPrice: 2000, startDate: '2026-10-01', endDate: '2026-12-30' },
];
await db.query(`INSERT INTO public."Contract" VALUES (1,'Cust','Ad','2026-10-01','2026-12-30','10,11',$1,$2,5500)`,
  [JSON.stringify(prices), JSON.stringify([{ ID: 10, Billboard_Name: 'Old', Price: 3500 }, { ID: 11, Billboard_Name: 'Other' }])]);
await db.exec(`
  INSERT INTO billboards("ID","Billboard_Name","Contract_Number","Customer_Name","Rent_Start_Date","Rent_End_Date","Status",size_id)
    VALUES (10,'Old',1,'Cust','2026-10-05','2026-12-30','مؤجر',1),(11,'Other',1,'Cust','2026-10-01','2026-12-30','مؤجر',1),
           (12,'Right',NULL,NULL,NULL,NULL,'متاح',1),(13,'BigSize',NULL,NULL,NULL,NULL,'متاح',2);
  INSERT INTO installation_tasks VALUES ('22222222-2222-2222-2222-222222222222',1,'completed');
  INSERT INTO installation_task_items(task_id,billboard_id,status,installation_date,completed_at,installed_image_url)
    VALUES ('22222222-2222-2222-2222-222222222222',10,'completed','2026-10-06','2026-10-06','x.jpg'),
           ('22222222-2222-2222-2222-222222222222',11,'completed','2026-10-06','2026-10-06','y.jpg');
  INSERT INTO print_tasks VALUES ('33333333-3333-3333-3333-333333333333',1);
  INSERT INTO print_task_items(task_id,billboard_id,status) VALUES ('33333333-3333-3333-3333-333333333333',10,'completed');
`);
const amendBefore = (await db.query('SELECT count(*)::int n FROM contract_amendments')).rows[0].n;
const call = (repl, rid = 'req-1') => db.query("SELECT public.swap_billboard_installation_error(1,10,$1,$2,'خطأ في التركيب') r", [repl, rid]).then(x => x.rows[0].r);

assert.equal((await call(13, 'req-size')).code, 'SIZE_MISMATCH');
const res = await call(12);
assert.equal(res.success, true, JSON.stringify(res));
assert.equal(res.preserved_contract_price, 3500);

const c = (await db.query('SELECT * FROM "Contract" WHERE "Contract_Number"=1')).rows[0];
assert.equal(c.billboard_ids, '12,11');
assert.equal(Number(c.Total), 5500);
const p = JSON.parse(c.billboard_prices);
assert.deepEqual(p[0], { ...prices[0], billboardId: '12' });
assert.equal(JSON.parse(c.billboards_data)[0].ID, 12);
assert.equal((await db.query('SELECT count(*)::int n FROM contract_amendments')).rows[0].n, amendBefore, 'no amendment');
assert.ok((await db.query('SELECT count(*)::int n FROM fin_log')).rows[0].n >= 1, 'unrelated triggers still run');

const [oldB, newB] = (await db.query('SELECT * FROM billboards WHERE "ID" IN (10,12) ORDER BY "ID"')).rows;
assert.equal(oldB.Contract_Number, null); assert.equal(oldB.Status, 'متاح');
assert.equal(Number(newB.Contract_Number), 1); assert.equal(newB.Rent_Start_Date, '2026-10-05');

const item = (await db.query('SELECT * FROM installation_task_items WHERE billboard_id=12')).rows[0];
assert.equal(item.status, 'pending'); assert.equal(item.installed_image_url, null); assert.match(item.notes, /تصحيح خطأ تركيب/);
assert.equal((await db.query("SELECT status FROM installation_tasks")).rows[0].status, 'in_progress');
assert.equal((await db.query('SELECT billboard_id FROM print_task_items')).rows[0].billboard_id, 12);

// retry is idempotent
const again = await call(12);
assert.equal(again.already_processed, true);
assert.equal((await db.query("SELECT count(*)::int n FROM activity_log WHERE action='installation_error_swap'")).rows[0].n, 1);

console.log('installation-error swap: all assertions passed');
