import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");

test("first-purchase coupon stays in the canonical PostgreSQL price authority", () => {
  const migration = read("supabase/migrations/20261213125100_coupon_first_purchase_authority.sql");
  assert.match(migration, /add column if not exists first_purchase_only boolean not null default false/);
  assert.match(migration, /function public\.storefront_coupon_discount\(shop uuid, coupon text, subtotal bigint, buyer_email text\)/);
  assert.match(migration, /lower\(btrim\(o\.buyer_email\)\)=normalized_email/);
  assert.match(migration, /o\.store_id=shop/);
  assert.match(migration, /o\.status<>'canceled'/);
  assert.match(migration, /c\.first_purchase_only/);
  assert.match(migration, /return greatest\(0,least\(subtotal-1,discount\)\)::integer/);
  assert.match(migration, /reduction:=public\.storefront_coupon_discount\(shop,normalized,q\.product_total_cents,customer_email\)/);
  assert.match(migration, /pg_advisory_xact_lock\(hashtextextended\(shop::text\|\|':firstpurchase:'/);
  assert.match(migration, /select public\.storefront_coupon_discount\(shop,coupon,subtotal,''\)/,
    "legacy signature must only delegate, never calculate a second discount");
  assert.match(migration, /revoke all on function public\.storefront_coupon_discount\(uuid,text,bigint,text\)/);
  assert.match(migration, /grant execute on function public\.storefront_coupon_discount\(uuid,text,bigint,text\)\s+to service_role/);
});

test("first-purchase identity is checked on both quote and final checkout", () => {
  const contracts = read("src/features/storefront-checkout/contracts.ts");
  const quote = read("src/features/storefront-checkout/quote-flow.server.ts");
  const flow = read("src/features/storefront-checkout/checkout-flow.server.ts");
  const form = read("src/features/storefront-checkout/checkout-state.ts");
  assert.match(contracts, /buyerEmail: z\.email\(\)\.max\(254\)\.optional\(\)/);
  assert.match(quote, /buyer_email:input\.buyerEmail\?\?""/);
  assert.match(form, /destinationCep:cep,buyerEmail:email\.trim\(\)/);
  assert.match(form, /setEmail\(value\);\s*setQuotes\(\[\]\)/,
    "change buyer identity must invalidate an existing quote");
  for(const layout of ["classico","segments","vitrine2"]) assert.match(read("src/features/storefront/layouts/"+layout+"/checkout-form.tsx"),/changeEmail\(event\.target\.value\)/);
  assert.match(flow, /db\.rpc\("start_storefront_checkout_coupon"/);
  assert.match(flow, /customer_email:input\.buyerEmail/);
});

test("merchant edits existing coupons without inventing another financial rule", () => {
  const marketing = read("src/features/marketing/index.tsx");
  const types = read("src/features/marketing/types.ts");
  const forms = read("src/features/marketing/forms.tsx");
  assert.match(types, /first_purchase_only:boolean/);
  assert.match(marketing, /first_purchase_only:coupon\.first_purchase_only\?\?false/);
  assert.match(forms, /Exclusivo para primeira compra/);
  assert.match(forms, /first_purchase_only:e\.target\.checked/);
  assert.doesNotMatch(marketing+types+forms, /storefront_coupon_discount\(/);
});
