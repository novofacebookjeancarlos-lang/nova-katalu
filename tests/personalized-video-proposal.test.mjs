import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const a = "20000000-0000-4000-8000-000000000001";
const b = "20000000-0000-4000-8000-000000000002";
const owner = "10000000-0000-4000-8000-000000000001";
const other = "10000000-0000-4000-8000-000000000002";

async function setup(db) {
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
  for (const file of (await readdir("supabase/migrations")).filter(x=>x.endsWith(".sql") && !x.includes("personalized_plans_inactive_foundation")).sort())
    await db.exec(await readFile("supabase/migrations/" + file,"utf8"));
  await db.query("insert into stores(id,owner_id,slug,onboarding_step) values($1,$2,'loja-a',6),($3,$4,'loja-b',6)",[a,owner,b,other]);
  await db.query("select ensure_plan_contract($1,500)",[a]);
  await db.query("select ensure_plan_contract($1,999)",[a]);
  await db.query("select ensure_plan_contract($1,500)",[b]);
  await db.query(`update subscriptions set provider_id='sub_plan_a',customer_ref='cus_a',provider_environment='production'
    where store_id=$1 and kind='plan'`,[a]);
  await db.query(`update subscriptions set provider_id='sub_plan_b',customer_ref='cus_b',provider_environment='production'
    where store_id=$1 and kind='plan'`,[b]);
}





test("reserva vídeo só com direito pago e limita playback pelo ciclo",async()=>{
  const db=new PGlite();
  try{
    await setup(db);
    // Banco descartável: simula retirada do índice de compatibilidade com o Worker anterior.
    await db.exec("drop index if exists public.subscriptions_legacy_store_unique");
    for(const file of ["schema","invoice","coverage","usage","video"]){
      const path=file==="schema"?"docs/personalized-plans-schema.proposed.sql":"docs/personalized-"+file+".proposed.sql";
      await db.exec(await readFile(path,"utf8"));
    }
    const today="(now() at time zone 'America/Sao_Paulo')::date";
    const product=(await db.query("insert into products(store_id,name,price_cents,visible) values($1,'Produto',100,true) returning id",[a])).rows[0].id;
    const reservation="30000000-0000-4000-8000-000000000001";
    const reserve=(actor=owner,id=reservation)=>db.query("select reserve_personalized_video($1,$2,$3,$4)",[a,actor,product,id]);
    await assert.rejects(reserve(),/Plano base indisponível/);
    await db.query("select apply_billing_snapshot('evt_base','sub_plan_a','pay_base',500,"+today+",'paid',now())");
    await db.exec("update platform_billing_environment set environment='sandbox'; update subscriptions set provider_environment='sandbox'");
    const contract=(await db.query(`insert into subscriptions(store_id,kind,monthly_cents,provider_environment,customer_ref,provider_id,first_due_on,billing_anchor_day,renewal_due_on)
      values($1,'video',1480,'sandbox','cus_a','sub_video_a',${today},extract(day from ${today})::smallint,${today}) returning id`,[a])).rows[0].id;
    const terms=(await db.query(`insert into personalized_contract_terms(contract_id,store_id,kind,revision,price_table_version,effective_from,max_videos,max_views_per_cycle,video_hosting_cents,video_views_cents,monthly_cents)
      values($1,$2,'video',1,'fixture',${today},1,1,490,990,1480) returning id`,[contract,a])).rows[0].id;
    await db.query("insert into personalized_contract_state(contract_id,store_id,pending_terms_id) values($1,$2,$3)",[contract,a,terms]);
    await assert.rejects(reserve(),/sem cobertura/);
    await db.query("select apply_billing_snapshot('evt_video','sub_video_a','pay_video',1480,"+today+",'paid',now())");
    await assert.rejects(reserve(other),/Produto indisponível/);
    await reserve();
    await assert.rejects(reserve(),/já iniciada/);
    await assert.rejects(reserve(owner,"30000000-0000-4000-8000-000000000002"),/Limite de vídeos/);
    const uid="b".repeat(32);
    await db.query("update personalized_videos set status='ready',cloudflare_uid=$1,duration_seconds=10 where id=$2",[uid,reservation]);
    await db.query("update stores set onboarding_step=7,published='{}'::jsonb where id=$1",[a]);
    const session="a".repeat(64),ip="b".repeat(64);
    const play=async()=>(await db.query("select reserve_personalized_playback($1,$2,$3,$4) result",[a,reservation,session,ip])).rows[0].result;
    const first=await play();assert.equal(first.coverOnly,false);
    assert.equal((await play()).coverOnly,true,"última vaga reservada");
    await db.query("update personalized_private.video_grants set issued_at=now()-interval '4 seconds' where id=$1",[first.grantId]);
    const view=async(key=session)=>(await db.query("select record_personalized_view($1,$2,$3) ok",[first.grantId,key,ip])).rows[0].ok;
    assert.equal(await view("c".repeat(64)),false);assert.equal(await view(),true);assert.equal(await view(),false);
    assert.equal((await play()).coverOnly,true);
    const cycle=(await db.query("select id from personalized_video_cycles where store_id=$1",[a])).rows[0].id;
    await db.query("select reconcile_personalized_video_usage($1,$2,now(),$3::jsonb)",[a,cycle,JSON.stringify([{uid,seconds:12}])]);
    assert.equal(Number((await db.query("select official_delivered_seconds from personalized_video_cycles where id=$1",[cycle])).rows[0].official_delivered_seconds),12);
    await db.query("update personalized_videos set status='deleting' where id=$1",[reservation]);
    await db.query("select mark_personalized_video_deleted($1,$2,$3)",[a,reservation,uid]);
    assert.equal((await db.query("select video_slots from personalized_usage_counters where store_id=$1",[a])).rows[0].video_slots,0);
    await db.exec("set role authenticated");
    await assert.rejects(reserve(),/permission denied/);
    await db.exec("reset role");
  }finally{await db.close()}
});
