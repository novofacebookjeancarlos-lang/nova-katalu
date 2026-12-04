import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { historicalMigrationFiles } from "./fixtures/historical-migrations.mjs";
import { PGlite } from "@electric-sql/pglite";

test("isolamento, catálogo, pedido e estados da mensalidade em Postgres local", async () => {
  const db = new PGlite();
  const owner = "10000000-0000-4000-8000-000000000001";
  const other = "10000000-0000-4000-8000-000000000002";
  const shop = "20000000-0000-4000-8000-000000000001";
  const second = "20000000-0000-4000-8000-000000000002";
  const product = "30000000-0000-4000-8000-000000000001";
  const variant = "40000000-0000-4000-8000-000000000001";
  const request = "50000000-0000-4000-8000-000000000001";
  const date = new Date().toISOString().slice(0, 10);
  const observation = new Date().toISOString();
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema storage; create table storage.buckets(id text primary key,name text,public boolean,file_size_limit int,allowed_mime_types text[]);
    create table storage.objects(bucket_id text,name text); alter table storage.objects enable row level security;
    grant usage on schema storage to authenticated; grant select,insert,delete on storage.objects to authenticated;
    create schema auth; create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
      create table auth.sessions(id uuid primary key,user_id uuid not null references auth.users(id));
    create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    create function auth.jwt() returns jsonb language sql stable as $$ select jsonb_build_object('aal',current_setting('request.jwt.claim.aal',true),'session_id',current_setting('request.jwt.claim.session_id',true)) $$;
    grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated;
    grant execute on function auth.jwt() to authenticated;
    insert into auth.users(id,email) values ('${owner}','owner@example.invalid'),('${other}','other@example.invalid');`);
  for (const file of await historicalMigrationFiles()) await db.exec(await readFile(`supabase/migrations/${file}`, "utf8"));
  await db.exec("set role anon");
  assert.equal((await db.query("select katalu_release_marker() as marker")).rows[0].marker,
    "paid-20261202120007");
  await db.exec("reset role");
  await db.exec(`insert into stores(id,owner_id,slug,draft,onboarding_step) values
    ('${shop}','${owner}','loja-a','{"name":"Loja A","layout":"editorial"}',6),('${second}','${other}','loja-b','{}',1);
    insert into subscriptions(store_id,provider_id,provider_environment) values('${shop}','sub_test','production');
    insert into products(id,store_id,name,price_cents,visible) values('${product}','${shop}','Vaso',3000,true);
    insert into variants(id,store_id,product_id,label,stock) values('${variant}','${shop}','${product}','Areia',3);
    set role authenticated; select set_config('request.jwt.claim.sub','${other}',false);`);
  assert.equal((await db.query("select count(*)::int as n from store_members")).rows[0].n,1);
  assert.equal((await db.query("select has_store_role($1,array['owner']) as access",[second])).rows[0].access,true);
  assert.equal((await db.query("select has_store_role($1,array['owner']) as access",[shop])).rows[0].access,false);
  await assert.rejects(db.query("insert into store_members(store_id,user_id,role) values($1,$2,'owner')",[shop,other]), /permission denied|row-level/);
  // O token rotativo é reivindicado uma vez: chamadas concorrentes não
  // podem usar o mesmo refresh token em duas requisições ao provedor.
  await db.exec("reset role");
  await db.query(
    "insert into commerce_connections(store_id,provider,encrypted_access,encrypted_refresh,expires_at) values($1,'mercadopago','encrypted-access','encrypted-refresh',now()-interval '1 minute')",
    [second],
  );
  const claimRefresh = () => db.query(
    "update commerce_connections set refresh_started_at=now() where store_id=$1 and provider='mercadopago' and refresh_started_at is null returning store_id",
    [second],
  );
  assert.equal((await claimRefresh()).rows.length, 1);
  assert.equal((await claimRefresh()).rows.length, 0);
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub','${other}',false)`);
  await assert.rejects(db.query("select * from commerce_connections"), /permission denied/);
  await assert.rejects(db.query("select * from commerce_oauth_attempts"), /permission denied/);
  await assert.rejects(db.query("select * from commerce_connection_status($1)", [shop]), /privilege/);
  const connected = (await db.query("select provider from commerce_connection_status($1)", [second])).rows;
  assert.deepEqual(connected, [{provider:"mercadopago"}]);
  await assert.rejects(
    db.query("insert into stores(owner_id,slug) values($1,'segunda-loja')", [other]),
    /duplicate key/,
  );
  await assert.rejects(db.query("select choose_store_sales_mode($1,'storefront')", [shop]), /indisponível/);
  await db.query("select choose_store_sales_mode($1,'storefront')", [second]);
  assert.equal((await db.query("select sales_mode from stores where id=$1",[second])).rows[0].sales_mode, "storefront");
  await db.exec("reset role");
  await db.query("update stores set onboarding_step=6 where id=$1", [second]);
  await db.exec("set role authenticated");
  await db.query("select choose_store_sales_mode($1,'catalog')", [second]);
  assert.equal((await db.query("select sales_mode from stores where id=$1",[second])).rows[0].sales_mode, "catalog",
    "lojista pode escolher plano na última etapa antes de contratar");
  await db.query("select choose_store_sales_mode($1,'storefront')", [second]);
  await db.exec("reset role");
  await db.query("update stores set onboarding_step=1 where id=$1", [second]);
  await db.exec("set role authenticated");
  await assert.rejects(db.query("select choose_store_sales_mode($1,'invalid')", [second]), /inválida/);
  await assert.rejects(db.query(`insert into storage.objects values('vitrina-media','${shop}/product/cross-tenant.webp')`), /row-level/);
  await db.query(`insert into storage.objects values('vitrina-media','${second}/product/owned.webp')`);
  assert.equal((await db.query("select id from products")).rows.length, 0);
  assert.equal((await db.query("update products set name='Mudou' returning id")).rows.length, 0);
  await assert.rejects(db.query(`insert into categories(store_id,name) values('${shop}','Invasao')`), /row-level/);
  await assert.rejects(db.query(`select publish_store('${shop}')`), /indisponível/);
  const saveDetails = () => db.query(
    "select save_catalog_product_details($1,$2,null,'Vaso','',3000,array[]::text[],$3,' VASO ','7891234567890')",
    [shop, product, JSON.stringify([{ id: variant, label: "Areia", stock: 3, sku: "AREIA" }])],
  );
  const adjust = delta => db.query("select adjust_catalog_stock($1,$2,$3,'Conferência') as balance", [shop, variant, delta]);
  await assert.rejects(saveDetails(), /indisponível/);
  await assert.rejects(adjust(2), /indisponível/);
  await db.exec(`select set_config('request.jwt.claim.sub','${owner}',false)`);
  await db.query("insert into customers(store_id,name,phone) values($1,'Cliente A','5511999999999')", [shop]);
  await assert.rejects(
    db.query("insert into customers(store_id,name,phone) values($1,'Duplicado','5511999999999')", [shop]),
    /duplicate/,
  );
  await saveDetails();
  assert.deepEqual((await db.query("select sku, barcode from products")).rows, [{ sku: "VASO", barcode: "7891234567890" }]);
  assert.equal((await db.query("select sku from variants")).rows[0].sku, "AREIA");
  assert.equal((await adjust(2)).rows[0].balance, 5);
  assert.equal((await adjust(-2)).rows[0].balance, 3);
  await assert.rejects(adjust(-4), /saldo insuficiente/);
  assert.equal((await db.query("select count(*)::int as total from stock_adjustments")).rows[0].total, 2);
  const importBackup = (digest, products) => db.query(
    "select import_catalog_backup($1,$2,array['Importadas'],$3) as imported",
    [shop, digest, JSON.stringify(products)],
  );
  const imported = { name: "Bruma", stock: 2, category: "Importadas", description: "", sku: "BRUMA",
    price_cents: 1200, photos: [], variants: [{ label: "Padrão", stock: 2 }], visible: false };
  await assert.rejects(importBackup("a".repeat(64), [imported, { ...imported, category: "Inexistente" }]), /Categoria indisponível/);
  assert.equal((await db.query("select count(*)::int as n from categories")).rows[0].n, 0);
  assert.equal((await importBackup("a".repeat(64), [imported])).rows[0].imported, true);
  assert.equal((await importBackup("a".repeat(64), [imported])).rows[0].imported, false);
  assert.deepEqual((await db.query("select name,visible from products where sku='BRUMA'")).rows, [{ name: "Bruma", visible: false }]);
  assert.equal((await db.query("select merchant_paid_access($1) as paid",[shop])).rows[0].paid,false);
  await assert.rejects(db.query(`select publish_store('${shop}')`), /Confirme/);
  await db.exec("reset role");
  const claimCustomer = () => db.query(`update subscriptions
    set customer_creating_since = now()
    where store_id = $1 and customer_ref is null
      and customer_creating_since is null returning store_id`, [shop]);
  assert.equal((await claimCustomer()).rows.length, 1);
  assert.equal((await claimCustomer()).rows.length, 0, "reserva duplicada de pagador");
  await db.exec("update subscriptions set customer_creating_since = null");
  const settle = (event, outcome, moment = observation) => db.query("select apply_billing_snapshot($1,'sub_test','pay_test',2990,$2,$3,$4)", [event, date, outcome, moment]);
  await settle("paid","paid");
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub','${owner}',false)`);
  await assert.rejects(db.query("select choose_store_sales_mode($1,'storefront')", [shop]), /assinatura.*iniciad|pré-configuração/i);
  await db.exec("reset role");
  assert.equal((await db.query("select merchant_paid_access($1) as paid",[shop])).rows[0].paid,true);
  // Um status active escrito manualmente não é comprovante de recebimento.
  await db.query("update billing_charges set status='pending' where provider_payment_id='pay_test'");
  assert.equal((await db.query("select merchant_paid_access($1) as paid",[shop])).rows[0].paid,false);
  await db.query("update billing_charges set status='paid' where provider_payment_id='pay_test'");
  assert.equal((await db.query("select merchant_paid_access($1) as paid",[shop])).rows[0].paid,true);
  const expectedExpiry = (await db.query("select (($1::date + interval '1 month')::date - 1) as last_day", [date])).rows[0].last_day;
  assert.equal(
    new Date((await db.query("select paid_until from subscriptions where store_id=$1", [shop])).rows[0].paid_until).getTime(),
    new Date(expectedExpiry).getTime(),
  );
  // O último dia pago ainda é um dia válido; usa a data de negócio do banco.
  await db.exec("update subscriptions set paid_until = (now() at time zone 'America/Sao_Paulo')::date");
  await settle("paid","paid");
  await settle("late","late");
  assert.equal((await db.query("select status from subscriptions")).rows[0].status,"active");
  await db.exec("update products set category_id=(select id from categories where name='Importadas') where sku='VASO'");
  await db.exec(`set role authenticated; select publish_store('${shop}'); reset role; set role anon;`);
  const read = () => db.query("select public_catalog('loja-a') as catalog");
  const published = (await read()).rows[0].catalog;
  assert.equal(published.products[0].category, "Importadas");
  assert.equal(published.sales_mode, "catalog");
  assert.equal(published.theme.layoutId,"geral");
  assert.equal(published.theme.schemaVersion,1);
  assert.equal(published.products[0].variants[0].stock,3);
  // Vigência inclusiva: vitrine disponível no último dia, indisponível no dia seguinte.
  await db.exec(`reset role; update subscriptions
    set paid_until = (now() at time zone 'America/Sao_Paulo')::date
    where store_id = '${shop}'; set role anon;`);
  assert.notEqual((await read()).rows[0].catalog, null);
  await db.exec(`reset role; update subscriptions
    set paid_until = (now() at time zone 'America/Sao_Paulo')::date - 1
    where store_id = '${shop}'; set role anon;`);
  assert.equal((await read()).rows[0].catalog, null);
  await db.exec(`reset role; update subscriptions
    set paid_until = (now() at time zone 'America/Sao_Paulo')::date + 30
    where store_id = '${shop}'; set role anon;`);
  const order = mode => db.query("select submit_order($1,$2,$3,'Cliente Teste',$4) as id",[shop,request,mode,JSON.stringify([{variant_id:variant,quantity:2}])]);
  await assert.rejects(order("online"), /permission denied/);
  for (const signature of [
    "submit_order(uuid,uuid,text,text,jsonb)",
    "submit_catalog_order(uuid,uuid,text,text,jsonb)",
    "submit_catalog_order_v2(uuid,uuid,text,text,jsonb,jsonb)",
  ]) {
    assert.equal((await db.query("select has_function_privilege('anon',$1,'EXECUTE') as allowed",[signature])).rows[0].allowed,false);
    assert.equal((await db.query("select has_function_privilege('authenticated',$1,'EXECUTE') as allowed",[signature])).rows[0].allowed,false);
  }
  await db.exec("reset role; set role service_role");
  assert.equal((await db.query("select has_function_privilege('service_role','submit_catalog_order_v2(uuid,uuid,text,text,jsonb,jsonb)','EXECUTE') as allowed")).rows[0].allowed,true);
  await assert.rejects(order("online"), /permission denied/);
  await db.exec("reset role");
  await db.query("update stores set sales_mode='storefront' where id=$1", [shop]);
  await db.exec("set role anon");
  assert.equal((await read()).rows[0].catalog.sales_mode, "storefront");
  await db.exec("reset role");
  await assert.rejects(order("whatsapp"), /Sacola indisponível/);
  await assert.rejects(order("online"), /Sacola indisponível/);
  await db.exec("reset role");
  await db.query("update stores set sales_mode='catalog' where id=$1", [shop]);
  await db.query("update stores set published=jsonb_set(published,'{settings,showPrice}','false') where id=$1", [shop]);
  await db.exec("set role anon");
  const hidden = (await read()).rows[0].catalog.products[0];
  assert.ok(!("price_cents" in hidden) && !("sale_price_cents" in hidden));
  assert.ok(!("price_cents" in hidden.variants[0]));
  await db.exec("reset role");
  const legacyOnline = (await db.query(
    "insert into orders(store_id,request_id,channel,status,buyer,total_cents,items) values ($1,$2,'online','pending','Pedido legado',6000,'[]') returning id", [shop, request],
  )).rows[0].id;
  assert.deepEqual((await db.query("select channel,status,total_cents::integer from orders")).rows,[{channel:"online",status:"pending",total_cents:6000}]);
  await db.query("update products set cost_cents=1100 where id=$1", [product]);
  await db.exec("set role service_role");
  const submitCatalog = () => db.query("select submit_catalog_order_v2($1,$2,'Cliente Teste','11999999999',$3,$4) as id", [
    shop, "50000000-0000-4000-8000-000000000002", JSON.stringify([{variant_id:variant, quantity:2}]),
    JSON.stringify({ payment:"pix", fulfillment:"pickup" }),
  ]);
  const whats = await submitCatalog();
  assert.equal((await submitCatalog()).rows[0].id,whats.rows[0].id);
  const mediaQuota = async (id, bytes) => (await db.query("select reserve_media_upload($1,$2) as allowed",[id,bytes])).rows[0].allowed;
  assert.equal(await mediaQuota(shop,5242880),true);
  assert.equal(await mediaQuota(shop,5242881),false);
  await db.exec("reset role");
  await db.query("update control_private.media_upload_usage set accepted_bytes=5368709120 where store_id=$1",[shop]);
  await db.exec("set role service_role");
  assert.equal(await mediaQuota(shop,1),false);
  assert.equal(await mediaQuota(second,1),true);
  await db.exec("reset role");
  const message = (await db.query("select catalog_order_message($1,$2,$3) as message",
    [shop,whats.rows[0].id,"50000000-0000-4000-8000-000000000002"])).rows[0].message;
  assert.match(message, /2 × Vaso/i);
  assert.doesNotMatch(message, /R\$/);
  const receiptArgs=[shop,whats.rows[0].id,"50000000-0000-4000-8000-000000000002"];
  const receipt=async()=>(await db.query("select catalog_order_receipt($1,$2,$3) as receipt",receiptArgs)).rows[0].receipt;
  const hiddenReceipt=await receipt();
  assert.equal(hiddenReceipt.total_cents,undefined);
  assert.equal(hiddenReceipt.items[0].price_cents,undefined);
  await db.query("update stores set published=jsonb_set(published,'{settings,showPrice}','true') where id=$1",[shop]);
  const visibleReceipt=await receipt();
  assert.equal(visibleReceipt.total_cents,6000);
  assert.equal(visibleReceipt.items[0].price_cents,3000);
  await db.query("update stores set published=jsonb_set(published,'{settings,showPrice}','false') where id=$1",[shop]);
  const cancel = id => db.query("select cancel_whatsapp_order($1,$2)", [shop, id]);
  const confirm = id => db.query("select confirm_whatsapp_order($1,$2)", [shop, id]);
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub','${owner}',false)`);
  await assert.rejects(confirm(legacyOnline), /indisponível/);
  await db.query("update orders set customer_id=(select id from customers where name='Cliente A') where id=$1", [whats.rows[0].id]);
  assert.equal((await db.query("select customer_id is not null as linked from orders where id=$1", [whats.rows[0].id])).rows[0].linked, true);
  await db.query("update products set cost_cents=2100 where id=$1", [product]);
  await confirm(whats.rows[0].id);
  await confirm(whats.rows[0].id);
  assert.equal((await db.query("select stock from variants where id=$1", [variant])).rows[0].stock, 1);
  assert.equal((await db.query("select count(*)::int as total from stock_adjustments")).rows[0].total, 3);
  const summary = () => db.query("select channel, order_count::int, total_cents::int from sales_summary($1, 30)", [shop]);
  assert.deepEqual((await summary()).rows, [{ channel: "whatsapp", order_count: 1, total_cents: 6000 }]);
  const margin = () => db.query("select gross_margin_cents::int as margin, missing_cost_count::int as missing from sales_margin($1,30)", [shop]);
  assert.deepEqual((await margin()).rows, [{ margin: 3800, missing: 0 }]);
  await cancel(whats.rows[0].id);
  await cancel(whats.rows[0].id);
  assert.deepEqual((await summary()).rows, []);
  assert.deepEqual((await margin()).rows, []);
  assert.equal((await db.query("select stock from variants where id=$1", [variant])).rows[0].stock, 3);
  assert.equal((await db.query("select status from orders where id=$1", [whats.rows[0].id])).rows[0].status, "canceled");
  assert.equal((await db.query("select count(*)::int as total from stock_adjustments")).rows[0].total, 4);
  await db.exec("reset role");
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub','${other}',false)`);
  assert.deepEqual((await summary()).rows, []);
  assert.equal((await db.query("select name from customers")).rows.length, 0);
  assert.equal((await db.query("update customers set name='Alterado' where store_id=$1 returning id", [shop])).rows.length, 0);
  await assert.rejects(db.query("insert into customers(store_id,name) values($1,'Outra loja')", [shop]), /row-level/);
  const otherCustomer = (await db.query("insert into customers(store_id,name,phone) values($1,'Cliente B','5511999999999') returning id", [second])).rows[0].id;
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [owner]);
  await assert.rejects(db.query("update orders set customer_id=$1 where id=$2", [otherCustomer, whats.rows[0].id]), /foreign key/);
  await db.query("delete from customers where name='Cliente A'");
  assert.equal((await db.query("select customer_id from orders where id=$1", [whats.rows[0].id])).rows[0].customer_id, null);
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [other]);
  await assert.rejects(cancel(whats.rows[0].id), /indisponível/);
  await assert.rejects(db.query(`select control_store_status('${shop}',true,'Teste sem papel')`), /privilege/i);
  await assert.rejects(db.query("select * from control_metrics()"), /privilege/i);
  await db.exec(`reset role; insert into platform_admins(user_id) values('${other}'); set role authenticated;`);
  const getMetrics = () => db.query("select stores_total::int as stores_total, subscriptions_active::int as active, paid_revenue_30d_cents::int as revenue from control_metrics()");
  assert.equal((await db.query("select has_platform_admin_membership() as member")).rows[0].member,true);
  await assert.rejects(getMetrics(),/privilege/i,"admin sem MFA não pode ler dados globais");
  await db.query("select set_config('request.jwt.claim.aal','aal2',false)");
  assert.equal((await db.query("select is_platform_admin() as allowed")).rows[0].allowed,true);
  assert.deepEqual((await getMetrics()).rows, [{ stores_total: 2, active: 1, revenue: 2990 }]);
  await db.query(`select control_store_status('${shop}',true,'Suspensão de teste')`);
  assert.equal((await getMetrics()).rows[0].active, 0);
  assert.equal((await read()).rows[0].catalog,null);
  await db.query(`select control_store_status('${shop}',false,'Reativação de teste')`);
  assert.equal((await read()).rows[0].catalog.theme.name,"Loja A");
  assert.equal((await db.query("select count(*)::int as n from admin_events")).rows[0].n,2);
  // Control account management: include Auth users without a store and revoke access independently of billing.
  const noStore="10000000-0000-4000-8000-000000000004", sessionId="60000000-0000-4000-8000-000000000001";
  await db.exec(`reset role; insert into auth.users(id,email) values (\'${noStore}\',\'sem-loja@example.invalid\'); insert into auth.sessions(id,user_id) values (\'${sessionId}\',\'${owner}\'); set role authenticated;`);
  const directory=(await db.query("select control_accounts(\'\',\'without_store\',1) as directory")).rows[0].directory;
  assert.equal(directory.total,1);assert.equal(directory.rows[0].email,"sem-loja@example.invalid");
  await assert.rejects(db.query("select control_assert_account($1,true)",[owner]),/loja vinculada/);
  await assert.rejects(db.query("select control_account_security($1,\'suspend\',\'Bloqueio admin\')",[other]),/privilege/i);
  await db.query("select control_account_security($1,\'suspend\',\'Suspensão de conta teste\')",[owner]);
  await db.query("select set_config(\'request.jwt.claim.sub\',$1,false)",[owner]);
  await db.query("select set_config(\'request.jwt.claim.session_id\',$1,false)",[sessionId]);
  assert.equal((await db.query("select control_account_allowed() as allowed")).rows[0].allowed,false);
  assert.equal((await db.query("select count(*)::int as n from stores")).rows[0].n,0);
  assert.equal((await db.query("select count(*)::int as n from products")).rows[0].n,0);
  await assert.rejects(db.query("select control_accounts(\'\',\'\',1)"),/privilege/i);
  await db.query("select set_config(\'request.jwt.claim.sub\',$1,false)",[other]);
  await db.query("select set_config(\'request.jwt.claim.session_id\',\'\',false)");
  assert.equal((await db.query("select control_accounts(\'\',\'blocked\',1) as directory")).rows[0].directory.total,1);
  await db.query("select control_account_security($1,\'reactivate\',\'Reativação de conta teste\')",[owner]);
  await db.query("select set_config(\'request.jwt.claim.sub\',$1,false)",[owner]);
  await db.query("select set_config(\'request.jwt.claim.session_id\',$1,false)",[sessionId]);
  assert.equal((await db.query("select control_account_allowed() as allowed")).rows[0].allowed,false,"sessão revogada não volta após reativação");
  await db.query("select set_config(\'request.jwt.claim.session_id\',\'\',false)");
  assert.equal((await db.query("select control_account_allowed() as allowed")).rows[0].allowed,true);
  await db.query("select set_config(\'request.jwt.claim.sub\',$1,false)",[other]);
  assert.equal((await db.query("select control_account_history(\'\',1) as history")).rows[0].history.total,4);
  const support=(await db.query("select control_support_store($1) as detail",[shop])).rows[0].detail;
  assert.equal(support.id,shop);assert.equal(support.products,2);assert.equal(Array.isArray(support.notes),true);
  await db.query("select control_support_note($1,\'Nota de suporte teste\')",[shop]);
  assert.equal((await db.query("select control_support_store($1) as detail",[shop])).rows[0].detail.notes[0].reason,"Nota de suporte teste");
  const refs=(await db.query("select * from control_r2_reference_counts(array[$1::uuid])",[shop])).rows;
  assert.equal(refs[0].store_id,shop);
  const savedMedia="vitrina-media/"+shop+"/product/10000000-0000-4000-8000-000000000098.webp";
  const unusedMedia="vitrina-media/"+shop+"/product/10000000-0000-4000-8000-000000000099.webp";
  await db.exec("reset role; set role service_role");
  await db.query("select record_control_outcome('catalog_order','limited')");
  await db.query("select record_control_outcome('catalog_order','limited')");
  await db.query("select record_control_outcome('shipping_quote','error')");
  await db.exec("reset role");
  await db.query("update stores set draft=jsonb_set(draft,'{logo}',to_jsonb($1::text)) where id=$2",["https://example.invalid/api/media?key="+encodeURIComponent(savedMedia),shop]);
  await db.exec("set role authenticated");
  const matches=()=>db.query("select * from control_r2_matches($1::text[])",[[savedMedia,unusedMedia]]);
  assert.deepEqual((await matches()).rows,[{object_key:savedMedia}]);
  const alerts=()=>db.query("select control_operation_alerts() as alerts");
  const activity=(await alerts()).rows[0].alerts;
  assert.equal(activity.outcomes.find(row=>row.operation==="catalog_order").count,2);
  assert.equal(activity.outcomes.find(row=>row.operation==="shipping_quote").outcome,"error");
  assert.equal(activity.quotaWarningCount,1);
  assert.equal(activity.quotaWarnings[0].id,shop);
  const queue=async(filter)=>(await db.query("select control_billing_reconciliation(1,$1) as queue",[filter])).rows[0].queue;
  await assert.rejects(db.query("select track_asaas_webhook_retry('production','pay_test',now(),false)"),/permission denied/);
  await db.exec("reset role");
  await db.query(`insert into billing_charges(provider_payment_id,store_id,amount_cents,due_on,status,observed_at,entitlement_id)
   select 'pay_reconciliation_fixture',store_id,monthly_cents,current_date-2,'pending',now(),id from subscriptions where store_id=$1 and kind='plan'`,[shop]);
  await db.exec("set role service_role");
  await db.query("select track_asaas_webhook_retry('production','pay_test',now()+interval '2 seconds',false)");
  await db.query("select track_asaas_webhook_retry('production','pay_missing',now(),false)");
  await db.query("select track_asaas_webhook_retry('sandbox','pay_sandbox',now(),false)");
  await db.query("select track_asaas_webhook_retry('production','pay_test',now(),true)");
  await db.exec("reset role; set role authenticated");
  const overdue=await queue("pending");
  assert.ok(overdue.rows.some(row=>row.payment_id==="pay_reconciliation_fixture"&&row.can_reconcile));
  const failedHooks=await queue("webhook");
  assert.equal(failedHooks.rows.find(row=>row.payment_id==="pay_test").can_reconcile,true);
  assert.equal(failedHooks.rows.find(row=>row.payment_id==="pay_missing").can_reconcile,false);
  assert.ok(!failedHooks.rows.some(row=>row.payment_id==="pay_sandbox"));
  await db.exec("reset role; set role service_role");
  await db.query("select track_asaas_webhook_retry('production','pay_test',now()+interval '4 seconds',true)");
  await db.query("select track_asaas_webhook_retry('production','pay_test',now()+interval '3 seconds',false)");
  await db.exec("reset role");
  await db.exec("delete from billing_charges where provider_payment_id='pay_reconciliation_fixture'");
  await db.exec("set role authenticated");
  assert.ok(!(await queue("webhook")).rows.some(row=>row.payment_id==="pay_test"));


  await db.query("select set_config(\'request.jwt.claim.sub\',$1,false)",[owner]);
  await assert.rejects(db.query("select control_support_store($1)",[shop]),/privilege/i);
  await assert.rejects(db.query("select control_operations_overview()"),/privilege/i);
  await assert.rejects(matches(),/privilege/i);
  await assert.rejects(alerts(),/privilege/i);
  await assert.rejects(queue("all"),/privilege/i);
  await db.query("select set_config(\'request.jwt.claim.sub\',$1,false)",[other]);
  const protectedPreview=(await db.query("select control_delete_preview($1) as preview",[owner])).rows[0].preview;
  assert.equal(protectedPreview.allowed,false);assert.ok(protectedPreview.blockers.some(b=>b.relation==="public.products"));
  assert.equal((await db.query("select control_delete_preview($1) as preview",[noStore])).rows[0].preview.allowed,true);
  await db.exec("reset role");
  await db.query("update ai_trial_grants set remaining_units=grant_units-1 where owner_id=$1",[noStore]);
  await db.exec("set role authenticated");
  const trialPreview=(await db.query("select control_delete_preview($1) as preview",[noStore])).rows[0].preview;
  assert.equal(trialPreview.allowed,false);
  assert.deepEqual(trialPreview.blockers,[{relation:"public.ai_trial_grants",count:1}]);
  await db.exec("reset role");
  await db.query("update ai_trial_grants set remaining_units=grant_units where owner_id=$1",[noStore]);
  await db.exec("set role authenticated");
  await assert.rejects(db.query("select control_change_admin($1,$2,true,\'Teste permissão\')",[other,noStore]),/permission denied/);
  await assert.rejects(db.query("select control_delete_empty_store($1,$2,\'Teste exclusão\')",[owner,shop]),/Vínculos protegidos/);
  await db.exec("reset role; update auth.users set email_confirmed_at=now()");
  await db.query("select control_change_admin($1,$2,true,\'Concessão de teste\')",[other,noStore]);
  assert.equal((await db.query("select count(*)::int n from platform_admins where user_id=$1",[noStore])).rows[0].n,1);
  await db.query("select control_change_admin($1,$2,false,\'Revogação de teste\')",[other,noStore]);
  assert.equal((await db.query("select count(*)::int n from platform_admins where user_id=$1",[noStore])).rows[0].n,0);
  const emptyShop="20000000-0000-4000-8000-000000000004";
  await db.query("insert into stores(id,owner_id,slug) values($1,$2,\'loja-vazia-teste\')",[emptyShop,noStore]);
  await db.exec("set role authenticated");
  const emptyPreview=(await db.query("select control_delete_preview($1) as preview",[noStore])).rows[0].preview;
  assert.equal(emptyPreview.allowed,true,JSON.stringify(emptyPreview));
  await db.query("select control_delete_empty_store($1,$2,\'Remover loja vazia teste\')",[noStore,emptyShop]);
  assert.equal((await db.query("select control_delete_preview($1) as preview",[noStore])).rows[0].preview.store_id,null);
  await db.exec("reset role");
  await db.exec("reset role");
  await settle("reversed","reversed");
  assert.equal((await read()).rows[0].catalog,null);
  await db.query("select apply_billing_snapshot('renew','sub_test','pay_renew',2990,$1,'paid',now())",[date]);
  assert.equal((await read()).rows[0].catalog.theme.name,"Loja A");
  assert.equal((await db.query("select count(*)::int as n from billing_events")).rows[0].n,4);
  // Produção: apenas assinatura vinculada e confirmada no Asaas libera a loja.
  await db.exec("reset role");
  await db.query("update subscriptions set status='active',paid_until=(now() at time zone 'America/Sao_Paulo')::date+20 where store_id=$1",[shop]);
  await db.exec("set role anon");
  assert.notEqual((await read()).rows[0].catalog,null,"assinatura paga e vigente libera vitrine");
  await db.exec("reset role");
  await db.query("update subscriptions set provider_id=null where store_id=$1",[shop]);
  await db.exec("set role anon");
  assert.equal((await read()).rows[0].catalog,null,"sem comprovante de vínculo Asaas a vitrine fecha");
  await db.exec("reset role");
  await db.query("update subscriptions set provider_id='sub_test',provider_environment='sandbox' where store_id=$1",[shop]);
  await db.exec("set role anon");
  assert.equal((await read()).rows[0].catalog,null,"assinatura Sandbox nunca libera produção");
  await db.exec("reset role; set role authenticated");
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[other]);
  await db.query("select set_config('request.jwt.claim.aal','aal2',false)");
  assert.deepEqual((await getMetrics()).rows,[{ stores_total: 2, active: 0, revenue: 0 }],
    "reais não incluem vigência ou cobranças de Sandbox");
  assert.deepEqual((await db.query("select * from control_charges()")).rows,[],
    "transações de teste não aparecem como cobrança real");
  // Loja legada sem pagamento real pode voltar ao checkout, sem apagar produtos.
  await db.exec("reset role");
  await db.query("update stores set sales_mode='catalog' where id=$1",[second]);
  await db.query("insert into subscriptions(store_id,status,paid_until,provider_environment) values($1,'active',(now() at time zone 'America/Sao_Paulo')::date+10,'sandbox')",[second]);
  await db.exec("set role authenticated");
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[owner]);
  await assert.rejects(db.query("select prepare_unlinked_store_for_payment($1)",[second]),/privilege/i);
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[other]);
  await db.query("select prepare_unlinked_store_for_payment($1)",[second]);
  const regularized=(await db.query("select status,paid_until,provider_environment from subscriptions where store_id=$1",[second])).rows[0];
  assert.equal(regularized.status,"pending");
  assert.equal(regularized.paid_until,null);
  assert.equal(regularized.provider_environment,"production");
  assert.equal((await db.query("select merchant_paid_access($1) as paid",[second])).rows[0].paid,false);
  await db.exec("reset role");
  await db.exec("reset role");
  await db.close();
});
