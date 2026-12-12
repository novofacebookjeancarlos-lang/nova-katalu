import { test } from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {historicalMigrationFiles} from "./fixtures/historical-migrations.mjs";
import { PGlite } from "@electric-sql/pglite";

const a = "20000000-0000-4000-8000-000000000001";
const b = "20000000-0000-4000-8000-000000000002";
const owner = "10000000-0000-4000-8000-000000000001";
const other = "10000000-0000-4000-8000-000000000002";

async function setup(db,commercialFixture=true,existingCommercial=false) {
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema storage; create table storage.buckets(id text primary key,name text,public boolean,file_size_limit int,allowed_mime_types text[]);
    create table storage.objects(bucket_id text,name text); alter table storage.objects enable row level security;
    grant usage on schema storage to authenticated; grant select,insert,delete on storage.objects to authenticated;
    create schema auth; create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,created_at timestamptz);
    create table auth.sessions(id uuid primary key,user_id uuid not null references auth.users(id));
    create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    create function auth.jwt() returns jsonb language sql stable as $$ select jsonb_build_object('aal',current_setting('request.jwt.claim.aal',true)) $$;
    grant usage on schema auth to authenticated; grant execute on function auth.uid(),auth.jwt() to authenticated;
    insert into auth.users(id,email) values ('${owner}','a@example.invalid'),('${other}','b@example.invalid');`);
  const migrations=await historicalMigrationFiles();
  // Production already applied purchases/shipments before the new upgrades migrations.
  const ordered=existingCommercial?[...migrations.filter(x=>x<"20261203121000"||x.startsWith("20261203130000_")||x.startsWith("20261203130001_")),...migrations.filter(x=>x>="20261203121000"&&!x.startsWith("20261203130000_")&&!x.startsWith("20261203130001_"))]:migrations;
  for (const file of ordered)
    await db.exec(await readFile("supabase/migrations/" + file,"utf8"));
  // Only the disposable test database simulates the future commercial cutover.
  if(commercialFixture) await db.exec("drop index public.subscriptions_legacy_store_unique");
  await db.query("insert into stores(id,owner_id,slug,onboarding_step) values($1,$2,'loja-a',6),($3,$4,'loja-b',6)",[a,owner,b,other]);
  await db.query("select ensure_plan_contract($1,500)",[a]);
  await db.query("select ensure_plan_contract($1,999)",[a]);
  await db.query("select ensure_plan_contract($1,500)",[b]);
  await db.query(`update subscriptions set provider_id='sub_plan_a',customer_ref='cus_a',provider_environment='production'
    where store_id=$1 and kind='plan'`,[a]);
  await db.query(`update subscriptions set provider_id='sub_plan_b',customer_ref='cus_b',provider_environment='production'
    where store_id=$1 and kind='plan'`,[b]);
}

const today = "(now() at time zone 'America/Sao_Paulo')::date";
async function settle(db,event,sub,payment,amount,status,due=today) {
  // due é somente uma expressão SQL constante da fixture, nunca entrada externa.
  const result=await db.query(`select apply_billing_snapshot($1,$2,$3,$4,${due},$5,now()) as ok`,[event,sub,payment,amount,status]);
  return result.rows[0].ok;
}
const allowed=async (db,shop,kind="domain")=>(await db.query("select upgrade_entitlement_allowed($1,$2) as allowed",[shop,kind])).rows[0].allowed;
const reserve=async (db,shop,kind="domain")=>(await db.query("select reserve_upgrade_contract($1,$2) as id",[shop,kind])).rows[0].id;
const baseAccess=async (db,shop)=>(await db.query("select store_access_allowed($1) as allowed",[shop])).rows[0].allowed;

test("plano e upgrade são contratos independentes, sem venda inicial ou acesso indevido",async()=>{
  const db=new PGlite();
  try {
    await setup(db);
    assert.equal((await db.query("select monthly_cents from subscriptions where store_id=$1 and kind='plan'",[a])).rows[0].monthly_cents,500);
    assert.equal(await settle(db,"evt_base_a","sub_plan_a","pay_base_a",500,"paid"),true);
    await assert.rejects(reserve(db,a),/indisponível/);
    await db.exec("update addon_catalog set feature_enabled=true,public_sale_enabled=true where kind='domain'");
    await assert.rejects(reserve(db,b),/base não elegível/);
    const id=await reserve(db,a);
    assert.equal(await reserve(db,a),id);
    assert.equal(await allowed(db,a),false);
    await db.query("update subscriptions set provider_id='sub_domain_a' where id=$1",[id]);
    assert.equal(await settle(db,"evt_wrong","sub_domain_a","pay_bad",500,"paid"),false);
    assert.equal(await settle(db,"evt_cross","sub_domain_a","pay_base_a",499,"paid"),false);
    assert.equal(await settle(db,"evt_pending","sub_domain_a","pay_domain_a",499,"pending"),true);
    assert.equal(await allowed(db,a),false);
    assert.equal(await settle(db,"evt_paid","sub_domain_a","pay_domain_a",499,"paid"),true);
    assert.equal(await allowed(db,a),true);
    assert.equal(await allowed(db,b),false);
    assert.equal(await baseAccess(db,a),true);
    assert.equal(await baseAccess(db,b),false);
    assert.equal((await db.query("select count(*)::int n from subscriptions where store_id=$1",[a])).rows[0].n,2);
    await db.exec("update addon_catalog set public_sale_enabled=false,feature_enabled=false where kind='domain'");
    assert.equal(await allowed(db,a),false);
    await db.exec("update addon_catalog set feature_enabled=true where kind='domain'");
    assert.equal(await allowed(db,a),true);
    await db.query("update subscriptions set status='suspended' where store_id=$1 and kind='plan'",[a]);
    assert.equal(await allowed(db,a),false);
    await db.query("update subscriptions set status='active' where store_id=$1 and kind='plan'",[a]);
    await db.query("insert into platform_admins(user_id) values($1)",[other]);
    await db.exec("set role authenticated");
    await db.query("select set_config('request.jwt.claim.sub',$1,false)",[other]);
    await db.query("select set_config('request.jwt.claim.aal','aal2',false)");
    assert.deepEqual((await db.query("select subscriptions_active::int active,paid_revenue_30d_cents::int revenue from control_metrics()")).rows,[{active:1,revenue:999}]);
    await db.exec("reset role");
    assert.equal(await settle(db,"evt_refund","sub_domain_a","pay_domain_a",499,"reversed"),true);
    assert.equal(await allowed(db,a),false);
    assert.equal(await baseAccess(db,a),true);
    await db.exec("set role authenticated");
    await db.query("select set_config('request.jwt.claim.sub',$1,false)",[owner]);
    await db.query("select set_config('request.jwt.claim.aal','aal1',false)");
    assert.equal((await db.query("select count(*)::int n from subscriptions")).rows[0].n,2);
    await assert.rejects(db.query("select reserve_upgrade_contract($1,'domain')",[a]),/permission denied/);
    await assert.rejects(db.query("update subscriptions set status='active' where id=$1",[id]),/permission denied/);
  } finally { await db.close(); }
});

test("tolerância, regularização, cancelamento e piloto não dependem do vencimento do plano",async()=>{
  const db=new PGlite();
  try {
    await setup(db);
    await settle(db,"evt_base_a","sub_plan_a","pay_base_a",500,"paid");
    await settle(db,"evt_base_b","sub_plan_b","pay_base_b",500,"paid");
    await db.exec("update addon_catalog set feature_enabled=true,public_sale_enabled=true where kind='domain'");
    for(const [shop,sub,days] of [[a,"sub_domain_a",2],[b,"sub_domain_b",4]]) {
      const id=await reserve(db,shop);
      const oldDue=`((${today}-${days})-interval '1 month')::date`;
      const renewal=`(${today}-${days})`;
      await db.query(`update subscriptions set first_due_on=${oldDue},
        billing_anchor_day=extract(day from ${oldDue})::smallint,provider_id=$2 where id=$1`,[id,sub]);
      await settle(db,"evt_old_"+sub,sub,"pay_old_"+sub,499,"paid",oldDue);
      await settle(db,"evt_late_"+sub,sub,"pay_renew_"+sub,499,"late",renewal);
    }
    assert.equal(await allowed(db,a),true);
    assert.equal(await allowed(db,b),false);
    assert.equal((await db.query("select status from subscriptions where provider_id='sub_domain_a'")).rows[0].status,"late");
    assert.equal((await db.query("select status from subscriptions where provider_id='sub_domain_b'")).rows[0].status,"suspended");
    await db.exec("update subscriptions set status='active' where provider_id='sub_domain_b'");
    assert.equal(await allowed(db,b),false);
    assert.ok((await db.query("select expire_due_upgrades('production',200) n")).rows[0].n>=1);
    assert.equal((await db.query("select status from subscriptions where provider_id='sub_domain_b'")).rows[0].status,"suspended");
    assert.equal(await settle(db,"evt_regularized","sub_domain_b","pay_renew_sub_domain_b",499,"paid",`(${today}-4)`),true);
    assert.equal(await allowed(db,b),true);
    await db.exec("update subscriptions set cancel_at_period_end=true,cancellation_requested_at=now() where provider_id='sub_domain_a'");
    const id=(await db.query("select id from subscriptions where provider_id='sub_domain_a'")).rows[0].id;
    await db.query("select refresh_upgrade_coverage($1)",[id]);
    assert.equal(await allowed(db,a),false);
    assert.equal(await baseAccess(db,a),true);
    assert.equal((await db.query("select status from subscriptions where id=$1",[id])).rows[0].status,"suspended","não encerra antes da confirmação do provedor");
    await db.exec("update subscriptions set cancellation_confirmed_at=now() where provider_id='sub_domain_a'");
    await db.query("select refresh_upgrade_coverage($1)",[id]);
    assert.equal((await db.query("select status from subscriptions where id=$1",[id])).rows[0].status,"canceled");
    await db.exec("update addon_catalog set feature_enabled=true where kind='bulk_ai'");
    assert.equal(await allowed(db,a,"bulk_ai"),false);
    await assert.rejects(reserve(db,a,"bulk_ai"),/indisponível/);
    await db.query("insert into platform_admins(user_id) values($1)",[other]);
    await db.exec("set role authenticated");
    await db.query("select set_config('request.jwt.claim.sub',$1,false)",[owner]);
    await assert.rejects(db.query("select control_upgrade_pilot($1,'bulk_ai',7,'Teste')",[a]),/privilege/i);
    await db.query("select set_config('request.jwt.claim.sub',$1,false)",[other]);
    await db.query("select set_config('request.jwt.claim.aal','aal2',false)");
    await db.query("select control_upgrade_pilot($1,'bulk_ai',7,'Piloto de teste')",[a]);
    assert.equal((await db.query("select control_upgrade_overview($1) as result",[a])).rows[0].result.find(x=>x.kind==="bulk_ai").allowed,true);
    await db.exec("reset role");
    assert.equal(await allowed(db,a,"bulk_ai"),true);
    assert.equal(await allowed(db,b,"bulk_ai"),false);
    await db.exec("update store_addon_pilots set expires_at=now()-interval '1 second'");
    assert.equal(await allowed(db,a,"bulk_ai"),false);
  } finally { await db.close(); }
});

test("release guard preserves checkout of published Worker and blocks commercial upgrades",async()=>{
 const db=new PGlite();try{
  await setup(db,false,true);
  await db.query("insert into subscriptions(store_id,monthly_cents) values($1,999) on conflict(store_id) do nothing",[a]);
  assert.equal((await db.query("select monthly_cents from subscriptions where store_id=$1",[a])).rows[0].monthly_cents,500);
  await settle(db,"guard_paid","sub_plan_a","pay_guard",500,"paid");
  assert.equal(await baseAccess(db,a),true);
  await db.exec("update addon_catalog set feature_enabled=true,public_sale_enabled=true where kind='domain'");
  await assert.rejects(reserve(db,a),/indisponível/);
  assert.equal((await db.query("select public.katalu_upgrades_release_marker() version")).rows[0].version,"incompatible");
  await db.exec("update addon_catalog set public_sale_enabled=false,feature_enabled=false where kind='domain'");
  assert.equal((await db.query("select public.katalu_upgrades_release_marker() version")).rows[0].version,"upgrades-20261203131000");
 }finally{await db.close();}
});
