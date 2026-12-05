import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,access} from 'node:fs/promises';

const doc='docs/reconstrucao/adao/';
const sql=async n=>readFile(doc+n+'.pg17.sql','utf8');
const code=async n=>readFile('src/features/commercial-core/'+n,'utf8');

test('uma autoridade SQL, uma assinatura comercial por loja',async()=>{
 const [schema,rights]=await Promise.all([
  sql('01-commercial-canonical-schema'),sql('03-commercial-authority')]);
 assert.match(schema,/CREATE TABLE commercial_private\.subscription_items/);
 assert.match(schema,/FOREIGN KEY\(subscription_id,store_id\) REFERENCES public\.subscriptions/);
 assert.match(schema,/CREATE TABLE commercial_private\.quote_items/);
 assert.doesNotMatch(schema,/CREATE TABLE commercial_private\.addon_subscriptions/);
 assert.match(rights,/CREATE FUNCTION commercial_private\.rights\(shop uuid\)/);
 assert.match(rights,/CREATE OR REPLACE FUNCTION public\.store_access_allowed/);
 assert.match(rights,/CREATE OR REPLACE FUNCTION public\.merchant_paid_access/);
 assert.match(rights,/CREATE OR REPLACE FUNCTION ai_private\.merchant_access/);
});
test('ofertas iniciais custam somente os valores aprovados e preços de upgrades são vazios',async()=>{
 const s=await sql('01-commercial-canonical-schema');
 assert.match(s,/plan\.catalog\.base/);
 assert.match(s,/plan\.storefront\.base/);
 assert.match(s,/WHEN 'catalog' THEN 1490 ELSE 1990/);
 for(const c of ['expansion.products.plus100','expansion.photos.plus5',
  'addon.custom_domain','addon.google_shopping','addon.bling','addon.tiktok_shop','service.ai.usage'])
  assert.ok(s.includes(c),c);
 assert.match(s,/WHERE d\.kind='base'/);
});
test('preços e revisões nunca vêm de um parâmetro editável da loja',async()=>{
 const [quote,control]=await Promise.all([sql('02-commercial-quote-contract'),sql('04-commercial-control')]);
 assert.match(quote,/JOIN commercial_private\.offer_availability/);
 assert.match(quote,/item\.unit_cents/);
 assert.match(quote,/commercial_private\.quotes/);
 assert.match(quote,/bundle_hash/);
 assert.match(control,/commercial_control_publish_price/);
 assert.match(control,/COMMERCIAL_PRICE_VERSION_CONFLICT/);
 assert.match(control,/commercial_private\.control_verified/);
});
test('adicionais somam produtos e fotos separadamente, só após liberação válida',async()=>{
 const s=await sql('03-commercial-authority');
 assert.match(s,/products_count:=products_count\+item\.product_units/);
 assert.match(s,/photos_count:=photos_count\+item\.photo_units/);
 assert.match(s,/commercial_private\.financial_observations/);
 assert.match(s,/f\.disposition='retain'/);
 assert.match(s,/NEW\.amount_cents<>NEW\.original_amount_cents/);
 assert.match(s,/source_job_id=NEW\.job_id/);
});
test('primeira fatura não paga nunca gera autorização',async()=>{
 const rights=await sql('03-commercial-authority');
 assert.match(rights,/reason_value:='no_verified_coverage'|no_verified_coverage/);
 assert.match(rights,/sub\.provider_id IS NOT NULL/);
 assert.match(rights,/JOIN public\.billing_charges ch/);
 assert.match(rights,/ch\.status='paid'/);
 assert.doesNotMatch(rights,/coalesce\([^;]+first_due_on/);
});
test('onboarding de loja mínima é idempotente, sem gate visual',async()=>{
 const s=await sql('02-commercial-quote-contract');
 assert.match(s,/commercial_ensure_minimal_store/);
 assert.match(s,/pg_catalog\.pg_advisory_xact_lock/);
 assert.match(s,/INSERT INTO public\.personalized_usage_counters/);
 assert.doesNotMatch(s,/onboarding_step\s*[>=]+\s*6/);
});
test('Control requer identidade MFA no transporte e concessão auditável no SQL',async()=>{
 const server=await code('canonical-api.server.ts');
 const control=await sql('04-commercial-control');
 assert.match(server,/verifyControlSession\(scoped,token\)/);
 assert.match(control,/commercial_control_grant/);
 assert.match(control,/commercial_control_revoke_grant/);
 assert.match(control,/audit_reference|grant_created/);
});
test('antigas assinaturas independentes e preços personalizados deixam de ter API',async()=>{
 for(const filename of [
  'src/features/platform-subscription/start-contract.server.ts',
  'src/features/platform-subscription/commercial-gateway.server.ts',
  'src/features/platform-subscription/upgrade-api.server.ts',
  'src/features/commercial-core/compatibility-shadow.ts',
  'src/features/commercial-core/compatibility-shadow.server.ts',
  'src/features/commercial-core/roberto-compat.server.ts']){
  await assert.rejects(access(filename),{code:'ENOENT'});
 }
 const [start,account,closed]=await Promise.all([
  readFile('src/features/platform-subscription/billing-start-api.server.ts','utf8'),
  readFile('src/features/platform-subscription/billing-account-api.server.ts','utf8'),
  sql('05-retire-legacy-commercial')]);
 assert.match(start,/commercialPost as billingStart/);
 assert.match(account,/commercialGone/);
 assert.match(closed,/reserve_upgrade_contract/);
});
test('Roberto é responsável exclusivo por comunicação e confirmação financeira',async()=>{
 const [rights,api,shared]=await Promise.all([
  sql('03-commercial-authority'),code('canonical-api.server.ts'),
  readFile(doc+'CONTRATO-ROBERTO-MIGUEL-EVA.md','utf8')]);
 assert.match(rights,/CREATE TRIGGER zz_adao_activate_verified_bundle/);
 assert.match(rights,/commercial_private\.financial_observations/);
 assert.doesNotMatch(rights,/INSERT INTO billing_private\.observations/);
 assert.doesNotMatch(api,/asaas\s*\(/);
 assert.match(shared,/Roberto.*Asaas/s);
});
