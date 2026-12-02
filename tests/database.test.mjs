import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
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
    create schema auth; create table auth.users(id uuid primary key,email text);
    create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    create function auth.jwt() returns jsonb language sql stable as $$ select jsonb_build_object('aal',current_setting('request.jwt.claim.aal',true)) $$;
    grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated;
    grant execute on function auth.jwt() to authenticated;
    insert into auth.users(id,email) values ('${owner}','owner@example.invalid'),('${other}','other@example.invalid');`);
  for (const file of (await readdir("supabase/migrations")).sort()) await db.exec(await readFile(`supabase/migrations/${file}`, "utf8"));
  await db.exec(`insert into stores(id,owner_id,slug,draft,onboarding_step) values
    ('${shop}','${owner}','loja-a','{"name":"Loja A","layout":"editorial"}',6),('${second}','${other}','loja-b','{}',1);
    insert into subscriptions(store_id,provider_id) values('${shop}','sub_test');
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
  await assert.rejects(order("online"), /Canal de pedido indisponível/);
  await db.exec("reset role");
  await db.query("update stores set sales_mode='storefront' where id=$1", [shop]);
  await db.exec("set role anon");
  assert.equal((await read()).rows[0].catalog.sales_mode, "storefront");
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
  const whats = await db.query("select submit_order($1,$2,'whatsapp','Cliente Teste',$3) as id",
    [shop, "50000000-0000-4000-8000-000000000002", JSON.stringify([{variant_id:variant, quantity:2}])]);
  const message = (await db.query("select catalog_order_message($1,$2,$3) as message",
    [shop,whats.rows[0].id,"50000000-0000-4000-8000-000000000002"])).rows[0].message;
  assert.match(message, /2 × Vaso/i);
  assert.doesNotMatch(message, /R\$/);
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
  await assert.rejects(db.query("select issue_beta_invite('owner@example.invalid','550e8400-e29b-41d4-a716-446655440009')"),/privilege/i);
  await db.query("select set_config('request.jwt.claim.aal','aal2',false)");
  assert.equal((await db.query("select is_platform_admin() as allowed")).rows[0].allowed,true);
  assert.deepEqual((await getMetrics()).rows, [{ stores_total: 2, active: 1, revenue: 2990 }]);
  await db.query(`select control_store_status('${shop}',true,'Suspensão de teste')`);
  assert.equal((await getMetrics()).rows[0].active, 0);
  assert.equal((await read()).rows[0].catalog,null);
  await db.query(`select control_store_status('${shop}',false,'Reativação de teste')`);
  assert.equal((await read()).rows[0].catalog.theme.name,"Loja A");
  assert.equal((await db.query("select count(*)::int as n from admin_events")).rows[0].n,2);
  await db.exec("reset role");
  await settle("reversed","reversed");
  assert.equal((await read()).rows[0].catalog,null);
  await db.query("select apply_billing_snapshot('renew','sub_test','pay_renew',2990,$1,'paid',now())",[date]);
  assert.equal((await read()).rows[0].catalog.theme.name,"Loja A");
  assert.equal((await db.query("select count(*)::int as n from billing_events")).rows[0].n,4);
  // Beta fechado: convite sem pagamento falso, isolamento, repetição e revogação.
  await db.exec("alter table auth.users add column email_confirmed_at timestamptz; update auth.users set email_confirmed_at=now()");
  const codes = Array.from({ length: 6 }, (_, i) =>
    "550e8400-e29b-41d4-a716-44665544000" + i);
  const emails = ["owner@example.invalid", ...Array.from({ length: 5 }, (_, i) => "beta"+i+"@example.invalid")];
  await db.exec("set role authenticated");
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[owner]);
  await assert.rejects(db.query("select issue_beta_invite($1,$2)",[emails[0],codes[0]]), /privilege/i);
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[other]);
  for(let i=0;i<5;i++) {
    await db.query("select issue_beta_invite($1,$2)",[emails[i],codes[i]]);
  }
  await assert.rejects(db.query("select issue_beta_invite($1,$2)",[emails[5],codes[5]]), /cinco vagas/);
  assert.equal((await db.query("select count(*)::int as n from beta_invites")).rows[0].n,5);
  await assert.rejects(db.query("select redeem_beta_invite($1)",[codes[0]]), /Convite inválido/);
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[owner]);
  const activated = (await db.query("select redeem_beta_invite($1) as until",[codes[0]])).rows[0].until;
  assert.equal(new Date(activated).getTime() > Date.now(),true);
  assert.equal((await db.query("select redeem_beta_invite($1) as until",[codes[0]])).rows[0].until.getTime(),activated.getTime());
  await assert.rejects(db.query("select choose_store_sales_mode($1,'storefront')",[shop]),/teste iniciado/i);
  await db.exec("reset role");
  await db.query("update subscriptions set status='suspended',paid_until=(now() at time zone 'America/Sao_Paulo')::date-1 where store_id=$1",[shop]);
  await db.exec("set role anon");
  assert.notEqual((await read()).rows[0].catalog,null,"trial publicado mantém catálogo sem assinatura paga");
  await db.exec("reset role");
  await db.query("update beta_access_grants set valid_from=now()-interval '2 days',valid_until=now()-interval '1 minute' where store_id=$1",[shop]);
  await db.exec("set role anon");
  assert.equal((await read()).rows[0].catalog,null,"trial expirado bloqueia catálogo público");
  await db.exec("reset role");
  await db.query("update beta_access_grants set valid_until=now()+interval '1 day' where store_id=$1",[shop]);
  await db.exec("set role authenticated");
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[other]);
  await db.query("select revoke_beta_access($1,'Fim antecipado do teste')",[shop]);
  assert.equal((await db.query("select count(*)::int as n from admin_events where action='beta_revoked'")).rows[0].n,1);
  await db.exec("set role anon");
  assert.equal((await read()).rows[0].catalog,null,"teste revogado bloqueia catálogo");
  await db.exec("reset role");
  // Um pagamento de Sandbox não pode liberar uma loja no ambiente comercial.
  await db.exec("reset role");
  await db.query("update subscriptions set status='active',paid_until=(now() at time zone 'America/Sao_Paulo')::date+20 where store_id=$1",[shop]);
  await db.exec("set role anon");
  assert.notEqual((await read()).rows[0].catalog,null,"Sandbox ainda ativo enquanto a plataforma usa Sandbox");
  await db.exec("reset role; update platform_billing_environment set environment='production',switched_at=now()");
  await db.exec("set role anon");
  assert.equal((await read()).rows[0].catalog,null,"assinatura Sandbox não serve como pagamento real");
  await db.exec("reset role; set role authenticated");
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[other]);
  await db.query("select set_config('request.jwt.claim.aal','aal2',false)");
  assert.deepEqual((await getMetrics()).rows,[{ stores_total: 2, active: 0, revenue: 0 }],
    "receita falsa e vigência do Sandbox não podem compor o Control comercial");
  assert.deepEqual((await db.query("select * from control_charges()")).rows,[],
    "mensalidades simuladas desaparecem da listagem de cobranças reais");
  await db.exec("reset role");
  await db.close();
});
