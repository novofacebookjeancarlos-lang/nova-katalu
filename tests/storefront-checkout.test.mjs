import { test } from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {historicalMigrationFiles} from "./fixtures/historical-migrations.mjs";
import { PGlite } from "@electric-sql/pglite";

const owner = "10000000-0000-4000-8000-000000000011";
const shop = "20000000-0000-4000-8000-000000000011";
const product = "30000000-0000-4000-8000-000000000011";
const variant = "40000000-0000-4000-8000-000000000011";
const requestKey = "50000000-0000-4000-8000-000000000011";
const quote = "60000000-0000-4000-8000-000000000011";
const basket = JSON.stringify([{ variant_id: variant, quantity: 2 }]);

async function preparedDatabase() {
  const db = new PGlite();
  await db.exec([
    "create role anon; create role authenticated; create role service_role bypassrls;",
    "create schema auth; create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);",
    "create table auth.sessions(id uuid primary key,user_id uuid not null references auth.users(id));",
    "create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;",
    "create function auth.jwt() returns jsonb language sql stable as $$ select jsonb_build_object('aal',current_setting('request.jwt.claim.aal',true)) $$;",
    "grant usage on schema auth to authenticated;",
    "grant execute on function auth.uid(),auth.jwt() to authenticated;",
    "create schema storage; create table storage.buckets(id text primary key,name text,public boolean,file_size_limit integer,allowed_mime_types text[]);",
    "create table storage.objects(bucket_id text,name text);",
    "alter table storage.objects enable row level security;",
    "grant usage on schema storage to authenticated;",
    "grant select,insert,delete on storage.objects to authenticated;",
  ].join("\n"));
  await db.query("insert into auth.users(id,email,email_confirmed_at) values($1,'owner@example.test',now())",[owner]);
  for(const migration of await historicalMigrationFiles())
    await db.exec(await readFile("supabase/migrations/"+migration,"utf8"));
  await db.query("insert into stores(id,owner_id,slug,draft,published,onboarding_step,sales_mode) values($1,$2,'virtual-real','{}','{\"name\":\"Virtual Real\"}',7,'storefront')",[shop,owner]);
  await db.query("insert into subscriptions(store_id,provider_id,provider_environment,status,paid_until) values($1,'sub_demo','production','active',(now() at time zone 'America/Sao_Paulo')::date+30)",[shop]);
  const settled=await db.query("select apply_billing_snapshot('evt_real_fixture','sub_demo','pay_real_fixture',2990,(now() at time zone 'America/Sao_Paulo')::date,'paid',now()) as ok");
  assert.equal(settled.rows[0].ok,true);
  await db.query("insert into products(id,store_id,name,price_cents,visible) values($1,$2,'Camiseta',5000,true)",[product,shop]);
  await db.query("insert into variants(id,store_id,product_id,label,stock) values($1,$2,$3,'M',3)",[variant,shop,product]);
  await db.exec("update storefront_checkout_runtime set enabled=true");
  await db.query("insert into storefront_shipping_quotes(id,store_id,request_key,destination_cep,basket,product_total_cents,service_id,service_name,kind,shipping_cents,expires_at) values($1,$2,$3,'74000000',$4,10000,'pickup','Retirada na loja','pickup',1200,now()+interval '20 minutes')",
    [quote,shop,requestKey,basket]);
  return db;
}

test("loja virtual: preço e frete confirmados pelo servidor, pedido idempotente", async () => {
  const db = await preparedDatabase();
  try {
    const start = (items=basket,quoteId=quote) => db.query(
      "select start_storefront_checkout_delivery($1,$2,'Pessoa de Teste','pessoa@example.test','11999999999',$3::jsonb,$4,'{}'::jsonb) as id",
      [shop,requestKey,items,quoteId]);
    const id=(await start()).rows[0].id;
    assert.equal((await start()).rows[0].id,id);
    const order=(await db.query("select total_cents,shipping_cents,status,payment_status,channel from orders where id=$1",[id])).rows[0];
    const buyer=(await db.query("select buyer_phone,shipping_address from orders where id=$1",[id])).rows[0];
    assert.equal(buyer.buyer_phone,"11999999999");
    assert.deepEqual(buyer.shipping_address,{});
    assert.deepEqual({total:Number(order.total_cents),freight:order.shipping_cents,state:order.status,payment:order.payment_status,channel:order.channel},
      {total:11200,freight:1200,state:"pending",payment:"pending",channel:"online"});
    await assert.rejects(start(JSON.stringify([{variant_id:variant,quantity:3}]),quote),/Carrinho|duplicada/i);

    // A reserva ativa impede a venda simultânea de outras duas unidades.
    const nextRequest="50000000-0000-4000-8000-000000000012",nextQuote="60000000-0000-4000-8000-000000000012";
    await db.query("insert into storefront_shipping_quotes(id,store_id,request_key,destination_cep,basket,product_total_cents,service_id,service_name,kind,shipping_cents,expires_at) values($1,$2,$3,'74000000',$4,10000,'pickup','Retirada na loja','pickup',1200,now()+interval '10 minutes')",
      [nextQuote,shop,nextRequest,basket]);
    await assert.rejects(db.query(
      "select start_storefront_checkout($1,$2,'Outro Comprador','outro@example.test',$3::jsonb,$4)",
      [shop,nextRequest,basket,nextQuote]),/Estoque insuficiente/);

    await db.exec("set role anon");
    await assert.rejects(db.query(
      "select record_storefront_payment($1,$2,'mp_test',11200,'paid','event_paid_01')",
      [shop,id]),/permission denied/i);
    await db.exec("reset role");
    await assert.rejects(db.query(
      "select record_storefront_payment($1,$2,'mp_test',100,'paid','event_fake_01')",
      [shop,id]),/divergente/);
    const settle=async (event,outcome)=> db.query(
      "select record_storefront_payment($1,$2,'mp_test',11200,$3,$4) as status",[shop,id,outcome,event]);
    await db.query("select record_storefront_payment($1,$2,'mp_pending',11200,'pending','event_pending_before_paid')",[shop,id]);
    await db.query("select record_storefront_payment($1,$2,'mp_rejected',11200,'failed','event_rejected_before_paid')",[shop,id]);
    assert.equal((await db.query("select payment_reference from orders where id=$1",[id])).rows[0].payment_reference,null);
    assert.equal((await settle("event_paid_01","paid")).rows[0].status,"paid");
    assert.equal((await db.query("select stock from variants where id=$1",[variant])).rows[0].stock,1);
    assert.equal((await settle("event_paid_01","paid")).rows[0].status,"paid");
    assert.equal((await settle("event_late_02","failed")).rows[0].status,"paid");
    const parallelOrder=(await db.query(`insert into orders(store_id,request_id,channel,status,buyer,total_cents,items)
      select store_id,$2,'online','pending',buyer,total_cents,items from orders where id=$1 returning id`,[id,nextRequest])).rows[0].id;
    await assert.rejects(db.query(
      "select record_storefront_payment($1,$2,'mp_test',11200,'paid','event_duplicate_payment')",[shop,parallelOrder]),
      /orders_settled_payment_reference_key/);
    assert.equal((await db.query("select payment_status from orders where id=$1",[parallelOrder])).rows[0].payment_status,"pending");

    assert.equal((await db.query("select stock from variants where id=$1",[variant])).rows[0].stock,1);

    assert.equal((await settle("event_chargeback","disputed")).rows[0].status,"disputed");
    assert.deepEqual((await db.query("select payment_status,fulfillment_status from orders where id=$1",[id])).rows[0],
      {payment_status:"disputed",fulfillment_status:"blocked"});
    assert.equal((await db.query("select stock from variants where id=$1",[variant])).rows[0].stock,1);
    assert.equal((await settle("event_delayed_approval","paid")).rows[0].status,"disputed");
    // Estorno idempotente restaura saldo.
    assert.equal((await settle("event_refund_03","refunded")).rows[0].status,"refunded");
    assert.equal((await settle("event_refund_03","refunded")).rows[0].status,"refunded");
    assert.equal((await db.query("select stock from variants where id=$1",[variant])).rows[0].stock,3);
    assert.equal((await db.query("select status,payment_status from orders where id=$1",[id])).rows[0].payment_status,"refunded");
    assert.equal((await db.query("select count(*)::int as n from stock_adjustments where store_id=$1",[shop])).rows[0].n,2);
  } finally { await db.close(); }
});

test("loja virtual: gate global começa fechado e impede a criação", async () => {
  const db=await preparedDatabase();
  try {
    await db.exec("update storefront_checkout_runtime set enabled=false");
    await assert.rejects(db.query(
      "select start_storefront_checkout_delivery($1,$2,'Pessoa de Teste','pessoa@example.test','11999999999',$3::jsonb,$4,'{}'::jsonb)",
      [shop,requestKey,basket,quote]),/não homologado/);
    assert.equal((await db.query("select count(*)::int as n from orders")).rows[0].n,0);
  } finally { await db.close(); }
});

test("loja virtual: entrega exige CEP, nome, número, bairro, cidade e UF", async()=>{
  const db=await preparedDatabase();
  try {
    await db.query("update storefront_shipping_quotes set kind='melhorenvio' where id=$1",[quote]);
    const checkout=address=>db.query(
      "select start_storefront_checkout_delivery($1,$2,'Pessoa de Teste','pessoa@example.test','11999999999',$3::jsonb,$4,$5::jsonb) as id",
      [shop,requestKey,basket,quote,JSON.stringify(address)]);
    await assert.rejects(checkout({}),/Endereço de entrega incompleto/);
    await assert.rejects(checkout({
      postalCode:"01100000",street:"Rua Teste",number:"10",
      district:"Centro",city:"Goiânia",state:"GO",
    }),/Endereço de entrega incompleto/);
    const expected={postalCode:"74000000",street:"Rua Teste",number:"10",
      district:"Centro",city:"Goiânia",state:"GO",complement:"Apto 1"};
    const id=(await checkout(expected)).rows[0].id;
    assert.deepEqual((await db.query("select shipping_address from orders where id=$1",[id]))
      .rows[0].shipping_address,expected);
    await assert.rejects(checkout({...expected,number:"20"}),/divergentes/);
  }finally{await db.close();}
});

test("entrega a combinar guarda o endereço e cobra apenas os produtos", async () => {
  const db = await preparedDatabase();
  try {
    await db.exec(await readFile("supabase/migrations/20261215160000_checkout_delivery_modes.sql", "utf8"));
    await assert.rejects(db.query(
      "update storefront_shipping_quotes set kind='manual_delivery' where id=$1", [quote],
    ), /storefront_shipping_quotes_kind_check/);
    await db.query("update storefront_shipping_quotes set kind='manual_delivery',shipping_cents=0,destination_cep='00000000' where id=$1", [quote]);
    const checkout = address => db.query(
      "select start_storefront_checkout_delivery($1,$2,'Pessoa de Teste','pessoa@example.test','11999999999',$3::jsonb,$4,$5::jsonb) as id",
      [shop,requestKey,basket,quote,JSON.stringify(address)],
    );
    const address = {postalCode:"74000000",street:"Rua Teste",number:"10",district:"Centro",city:"Goiânia",state:"GO"};
    await assert.rejects(checkout(address), /Endereço de entrega incompleto/);
    await db.query("update stores set checkout_delivery_mode='payment_only' where id=$1", [shop]);
    await assert.rejects(checkout({}), /Endereço de entrega incompleto/);
    const { id } = (await checkout(address)).rows[0];
    const { rows } = await db.query("select shipping_address,shipping_cents,total_cents from orders where id=$1", [id]);
    assert.deepEqual(rows[0].shipping_address, address);
    assert.equal(Number(rows[0].shipping_cents), 0);
    assert.equal(Number(rows[0].total_cents), 10000);
  } finally { await db.close(); }
});

test("modo do checkout exige sessão do titular e protege edição concorrente", async () => {
  const db = await preparedDatabase();
  try {
    await db.exec(await readFile("supabase/migrations/20261215160000_checkout_delivery_modes.sql", "utf8"));
    await db.exec(`create or replace function auth.jwt() returns jsonb language sql stable as $$
      select jsonb_build_object('session_id',current_setting('request.jwt.claim.session_id',true))
    $$`);
    const acl = await db.query(`select
      has_function_privilege('anon','public.save_checkout_delivery_mode(uuid,text,text)','EXECUTE') anonymous_save,
      has_function_privilege('authenticated','public.start_storefront_checkout_delivery(uuid,uuid,text,text,text,jsonb,uuid,jsonb)','EXECUTE') merchant_checkout,
      has_function_privilege('service_role','public.start_storefront_checkout_delivery(uuid,uuid,text,text,text,jsonb,uuid,jsonb)','EXECUTE') server_checkout`);
    assert.deepEqual(acl.rows[0], { anonymous_save: false, merchant_checkout: false, server_checkout: true });

    const session = "90000000-0000-4000-8000-000000000011";
    const foreignUser = "10000000-0000-4000-8000-000000000012";
    const foreignSession = "90000000-0000-4000-8000-000000000012";
    await db.query("insert into auth.users(id,email) values($1,'foreign@example.test')",[foreignUser]);
    await db.query("insert into auth.sessions(id,user_id) values($1,$2),($3,$4)",[session,owner,foreignSession,foreignUser]);
    const claims = (user,sessionId)=>db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claim.session_id',$2,false)",[user,sessionId]);
    const save = (mode,expected)=>db.query("select save_checkout_delivery_mode($1,$2,$3) as mode",[shop,mode,expected]);
    await db.exec("set role authenticated");
    await claims(foreignUser,foreignSession);
    await assert.rejects(save("payment_only",null), /Loja indisponível/);
    await claims(owner,foreignSession);
    await assert.rejects(save("payment_only",null), /Loja indisponível/);
    await claims(owner,session);
    assert.equal((await save("payment_only",null)).rows[0].mode,"payment_only");
    await assert.rejects(save("payment_and_shipping",null), /STORE_CONCURRENT_EDIT/);
    assert.equal((await save("payment_and_shipping","payment_only")).rows[0].mode,"payment_and_shipping");
  } finally { await db.close(); }
});

test("compras: fornecedor, recebimento atômico, despesa e repetição; loja alheia bloqueada",async()=>{
  const db=await preparedDatabase();
  const purchase="80000000-0000-4000-8000-000000000011", supplier="90000000-0000-4000-8000-000000000011";
  const otherOwner="10000000-0000-4000-8000-000000000012",otherShop="20000000-0000-4000-8000-000000000012";
  try {
    await db.query("insert into auth.users(id,email,email_confirmed_at) values($1,'other@example.test',now())",[otherOwner]);
    await db.query("insert into stores(id,owner_id,slug,draft,onboarding_step) values($1,$2,'other-test-shop','{}',7)",[otherShop,otherOwner]);
    await db.query("insert into merchant_suppliers(id,store_id,name) values($1,$2,'Fornecedor Teste')",[supplier,shop]);
    await db.query("select set_config('request.jwt.claim.sub',$1,false)",[owner]);
    await db.exec("set role authenticated");
    const save=()=>db.query("select save_merchant_purchase($1,$2,$3,'NF-TESTE',current_date,current_date,$4::jsonb) as id",[shop,purchase,supplier,JSON.stringify([{variant_id:variant,quantity:5,unit_cost_cents:1200}])]);
    assert.equal((await save()).rows[0].id,purchase);
    assert.equal((await save()).rows[0].id,purchase);
    await assert.rejects(db.query("update merchant_purchases set status='received' where id=$1",[purchase]),/permission denied/i);
    const receive=()=>db.query("select finish_merchant_purchase($1,$2,'receive') as status",[shop,purchase]);
    assert.equal((await receive()).rows[0].status,"received");assert.equal((await receive()).rows[0].status,"received");
    await assert.rejects(save(),/encerrada/);
    await db.exec("reset role");
    assert.equal((await db.query("select stock from variants where id=$1",[variant])).rows[0].stock,8);
    assert.equal((await db.query("select count(*)::int as n from stock_adjustments where store_id=$1",[shop])).rows[0].n,1);
    assert.equal(Number((await db.query("select amount_cents from catalog_expenses where store_id=$1",[shop])).rows[0].amount_cents),6000);
    await db.query("select set_config('request.jwt.claim.sub',$1,false)",[otherOwner]);await db.exec("set role authenticated");
    assert.equal((await db.query("select * from merchant_purchases where store_id=$1",[shop])).rows.length,0);
    await assert.rejects(receive(),/Loja indisponível/);
  }finally{await db.close();}
});
test("cupom: desconto real, repetição sem uso duplo, limite e bloqueio de acesso público",async()=>{
  const db=await preparedDatabase();
  try{
    await db.query("insert into merchant_coupons(store_id,code,kind,value,max_uses,minimum_cents) values($1,'TESTE10','percent',10,1,9000)",[shop]);
    assert.equal((await db.query("select storefront_coupon_discount($1,'TESTE10',10000) as amount",[shop])).rows[0].amount,1000);
    await assert.rejects(db.query("select storefront_coupon_discount($1,'TESTE10',5000)",[shop]),/Cupom indisponível/);
    await db.query("update storefront_shipping_quotes set coupon_code='TESTE10',discount_cents=1000 where id=$1",[quote]);
    const checkout=()=>db.query("select start_storefront_checkout_coupon($1,$2,'Pessoa Teste','pessoa@example.test','11999999999',$3::jsonb,$4,'{}'::jsonb,'TESTE10') as id",[shop,requestKey,basket,quote]);
    const id=(await checkout()).rows[0].id;
    assert.equal((await checkout()).rows[0].id,id);
    const order=(await db.query("select total_cents,discount_cents,coupon_code from orders where id=$1",[id])).rows[0];
    assert.equal(Number(order.total_cents),10200);assert.equal(order.discount_cents,1000);assert.equal(order.coupon_code,"TESTE10");
    await assert.rejects(db.query("select storefront_coupon_discount($1,'TESTE10',10000)",[shop]),/Limite/);
    const alternateRequest="50000000-0000-4000-8000-000000000094";
    const alternateQuote="60000000-0000-4000-8000-000000000094";
    await db.query(`insert into storefront_shipping_quotes(id,store_id,request_key,destination_cep,basket,product_total_cents,service_id,service_name,kind,shipping_cents,expires_at,coupon_code,discount_cents)
      select $1,store_id,$2,destination_cep,basket,product_total_cents,service_id,service_name,kind,shipping_cents,expires_at,coupon_code,discount_cents
      from storefront_shipping_quotes where id=$3`,[alternateQuote,alternateRequest,quote]);
    await assert.rejects(db.query("select start_storefront_checkout_coupon($1,$2,'Pessoa Teste','pessoa@example.test','11999999999',$3::jsonb,$4,'{}'::jsonb,'TESTE10')",
      [shop,alternateRequest,basket,alternateQuote]),/Limite/);

    await db.exec("set role anon");await assert.rejects(checkout(),/permission denied/i);await db.exec("reset role");
    assert.equal((await db.query("select record_storefront_payment($1,$2,'mp_test',10200,'paid','event_coupon_paid') as status",[shop,id])).rows[0].status,"paid");
  }finally{await db.close();}
});

test("release exige marcador da expansão comercial sem expor dados de loja",async()=>{
 const db=await preparedDatabase();
 try{
  await db.exec("set role anon");
  assert.equal((await db.query("select public.katalu_commerce_release_marker() as version")).rows[0].version,"commerce-20261203130001");
  await assert.rejects(db.query("select * from public.storefront_shipments"),/permission denied/i);
 }finally{await db.close();}
});


test("Pix: modo exclusivo, reserva válida, autorização e apenas uma criação",async()=>{
  const db=await preparedDatabase();
  try{
    const id=(await db.query("select start_storefront_checkout_delivery($1,$2,'Pessoa de Teste','pessoa@example.test','11999999999',$3::jsonb,$4,'{}'::jsonb) as id",[shop,requestKey,basket,quote])).rows[0].id;
    const claim=()=>db.query("select claim_storefront_pix($1,$2) as claimed",[shop,id]);
    await db.query("insert into storefront_payment_attempts(order_id,store_id,payment_mode) values($1,$2,'pro')",[id,shop]);
    assert.equal((await claim()).rows[0].claimed,false);
    await db.query("delete from storefront_payment_attempts where order_id=$1",[id]);
    await db.query("insert into storefront_payment_attempts(order_id,store_id,payment_mode) values($1,$2,'pix')",[id,shop]);
    await db.exec("set role anon");
    await assert.rejects(claim(),/permission denied/i);
    await db.exec("reset role");
    await db.query("update storefront_stock_reservations set held_until=now()-interval '1 minute' where order_id=$1",[id]);
    assert.equal((await claim()).rows[0].claimed,false);
    await db.query("update storefront_stock_reservations set held_until=now()+interval '30 minutes' where order_id=$1",[id]);
    await db.exec("set role service_role");
    assert.equal((await claim()).rows[0].claimed,true);
    assert.equal((await claim()).rows[0].claimed,false);
    await db.exec("reset role");
    assert.equal((await db.query("select bool_and(held_until>now()+interval '39 minutes') as reserved from storefront_stock_reservations where order_id=$1",[id])).rows[0].reserved,true);
    await assert.rejects(db.query("update storefront_payment_attempts set preference_id='pref',checkout_url='https://example.test' where order_id=$1",[id]),/storefront_attempt_mode_check/);
    await assert.rejects(db.query("update storefront_payment_attempts set pix_payment_id='123' where order_id=$1",[id]),/storefront_attempt_mode_check/);
    await db.query("update storefront_payment_attempts set pix_payment_id='123',pix_display='{}'::jsonb where order_id=$1",[id]);
    assert.equal((await db.query("select pix_payment_id from storefront_payment_attempts where order_id=$1",[id])).rows[0].pix_payment_id,"123");
  }finally{await db.close();}
});

test("cartão: tentativa não aceita Pix ou Checkout Pro e reserva somente uma vez",async()=>{
 const db=await preparedDatabase();
 try{
  const id=(await db.query("select start_storefront_checkout_delivery($1,$2,'Pessoa Teste','pessoa@example.test','11999999999',$3::jsonb,$4,'{}'::jsonb) as id",[shop,requestKey,basket,quote])).rows[0].id;
  await db.query("insert into storefront_payment_attempts(order_id,store_id,payment_mode) values($1,$2,'card')",[id,shop]);
  const claim=mode=>db.query("select claim_storefront_pix($1,$2,$3) as claimed",[shop,id,mode]);
  assert.equal((await claim("pix")).rows[0].claimed,false);
  assert.equal((await claim("card")).rows[0].claimed,true);
  assert.equal((await claim("card")).rows[0].claimed,false);
  await assert.rejects(db.query("update storefront_payment_attempts set pix_payment_id='123',pix_display='{}' where order_id=$1",[id]),/storefront_attempt_mode_check/);
  await db.query("update storefront_payment_attempts set card_payment_id='456' where order_id=$1",[id]);
 }finally{await db.close();}
});


test("pagamento após reserva expirada e estoque consumido fica pago, porém bloqueado para expedição",async()=>{
 const db=await preparedDatabase();
 try{
  const id=(await db.query(
    "select start_storefront_checkout_delivery($1,$2,'Pessoa Teste','pessoa@example.test','11999999999',$3::jsonb,$4,'{}'::jsonb) as id",
    [shop,requestKey,basket,quote])).rows[0].id;
  await db.query("update storefront_stock_reservations set held_until=now()-interval '1 minute' where order_id=$1",[id]);
  // O estoque foi consumido em outro canal antes da confirmação tardia do MP.
  await db.query("update variants set stock=0 where id=$1",[variant]);
  const paid=await db.query(
    "select record_storefront_payment($1,$2,'mp_payment_late',11200,'paid','mp_event_late_paid') as state",
    [shop,id]);
  assert.equal(paid.rows[0].state,"paid_needs_review");
  const state=(await db.query(
    "select payment_status,fulfillment_status,stock_debited_at from orders where id=$1",[id])).rows[0];
  assert.equal(state.payment_status,"paid");
  assert.equal(state.fulfillment_status,"blocked");
  assert.equal(state.stock_debited_at,null);
  assert.equal((await db.query("select stock from variants where id=$1",[variant])).rows[0].stock,0);
  assert.equal((await db.query("select record_storefront_payment($1,$2,'mp_payment_late',11200,'paid','mp_event_late_paid') as state",[shop,id])).rows[0].state,"paid");
 }finally{await db.close();}
});
