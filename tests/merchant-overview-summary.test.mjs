import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const own = "00000000-0000-4000-8000-000000000001";
const other = "00000000-0000-4000-8000-000000000002";

test("overview aggregates beyond 300 orders, sends six recent rows, and denies foreign or anonymous access", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role authenticated;
      create role anon;
      create role service_role;
      create table orders(id integer, store_id uuid, order_code text, status text, buyer text, total_cents integer, created_at timestamptz, confirmed_at timestamptz);
      create table products(id integer, store_id uuid, name text, photos text[], visible boolean);
      create table categories(store_id uuid);
      create table variants(store_id uuid, product_id integer, id integer, label text, photo text);
      create function merchant_paid_access(shop uuid) returns boolean language sql stable as
        'select shop = nullif(current_setting(''app.fixture_shop'', true), '''')::uuid';
      grant select on orders, products, categories, variants to authenticated;
      insert into orders
        select n, '${own}', null, 'paid', 'Fixture', 100, now(), null from generate_series(1,301) n;
      insert into orders values
        (302, '${own}', null, 'requested', 'Fixture', 200, now(), now()),
        (303, '${own}', null, 'requested', 'Fixture', 500, now(), null),
        (304, '${own}', null, 'canceled', 'Fixture', 900, now(), null),
        (305, '${other}', null, 'paid', 'Other', 10000, now(), null),
        (306, '${own}', null, 'paid', 'Fixture', 150, now()-interval '31 days', null);
      insert into products values (1, '${own}', 'Produto', array[]::text[], true);
      insert into variants values ('${own}', 1, 2, 'P', 'foto');
      insert into categories values ('${own}'), ('${other}');
    `);
    await db.exec(await readFile(new URL("../supabase/migrations/20261214131500_merchant_overview_summary.sql", import.meta.url), "utf8"));
    await db.exec(`set role authenticated; set app.fixture_shop = '${own}';`);
    const { rows } = await db.query("select public.merchant_overview_summary($1) as summary", [own]);
    const { summary } = rows[0];
    assert.equal(summary.orders, 305);
    assert.equal(summary.sold, 303);
    assert.equal(summary.pending, 1);
    assert.equal(summary.revenue, 30450);
    assert.equal(summary.daily.reduce((sum, row) => sum + row.value, 0), 30300);
    assert.equal(summary.recent.length, 6);
    assert.equal(summary.recent[0].id, 304);
    assert.equal(summary.featured[0].photo, "foto");
    assert.equal(summary.categories, 1);
    await assert.rejects(db.query("select public.merchant_overview_summary($1)", [other]), /MERCHANT_OVERVIEW_ACCESS_DENIED/);
    await db.exec("reset role; set role anon;");
    await assert.rejects(db.query("select public.merchant_overview_summary($1)", [own]), /permission denied/);
  } finally {
    await db.close();
  }
});

test("product page caps rows, matches variant SKUs and blocks foreign and anonymous accounts", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role authenticated;
      create role anon;
      create role service_role;
      create table products(id integer, store_id uuid, category_id uuid, name text, price_cents int,
        sale_price_cents int, photos text[], visible boolean, archived_at timestamptz, sku text, barcode text);
      create table variants(id integer, store_id uuid, product_id integer, stock integer, photo text, sku text);
      create function owns_store(target uuid) returns boolean language sql stable as
        'select target = nullif(current_setting(''app.fixture_shop'', true), '''')::uuid';
      insert into products(id,store_id,name,price_cents,visible)
        select n, '${own}', 'Item '||n, n, true from generate_series(1,53) n;
      insert into products(id,store_id,name,price_cents,visible,archived_at)
        values (99,'${own}','Arquivado',99,false,now()), (100,'${other}','Outra loja',100,true,null);
      insert into variants values (1,'${own}',2,7,'foto','VAR-ABC'), (2,'${other}',2,99,'privada','VAR-ABC');
    `);
    await db.exec(await readFile(new URL("../supabase/migrations/20261214182000_merchant_product_page.sql", import.meta.url), "utf8"));
    await db.exec(`set role authenticated; set app.fixture_shop = '${own}';`);
    const query = "select public.merchant_product_page($1,$2,null,$3,'price',$4) as products";
    const result = async (...args) => (await db.query(query,args)).rows[0].products;
    assert.equal((await result(own,0,"","")).length,51);
    assert.deepEqual((await result(own,50,"","")).map(p=>p.id),[51,52,53]);
    assert.deepEqual((await result(own,0,"visible","var-abc"))[0].variants,[{stock:7,photo:"foto"}]);
    assert.deepEqual((await result(own,0,"archived","")).map(p=>p.id),[99]);
    await assert.rejects(result(other,0,"",""),/MERCHANT_PRODUCT_PAGE_ACCESS_DENIED/);
    await db.exec("reset role; set role anon;");
    await assert.rejects(result(own,0,"",""),/permission denied/);
  } finally {
    await db.close();
  }
});
