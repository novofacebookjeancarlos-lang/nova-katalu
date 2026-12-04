import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const corrected=readFileSync(new URL('../docs/fundacao/adao/15-commercial-paid-access-first-cycle.candidate.sql',import.meta.url),'utf8');
const historical=readFileSync(new URL('../supabase/migrations/20261203164000_personalized_trial_lifecycle.sql',import.meta.url),'utf8');
const quota=readFileSync(new URL('../src/features/commercial-core/entitlements.ts',import.meta.url),'utf8');

const part=(name)=>{
 const start=corrected.indexOf('CREATE OR REPLACE FUNCTION '+name+'(');
 const first=start<0?corrected.indexOf('CREATE FUNCTION '+name+'('):start;
 assert.notEqual(first,-1,'missing SQL function '+name);
 const end=corrected.indexOf('END $$;',first);
 return corrected.slice(first,end<0?corrected.length:end+7);
};

test('historical migration stays untouched and independent from first-cycle correction',()=>{
 assert.match(historical,/coalesce\(b\.paid_until\+1,b\.first_due_on\)/);
 assert.match(corrected,/-- first_due_on is NEVER substituted/);
 assert.match(corrected,/CREATE OR REPLACE FUNCTION personalized_private\.billing_state/);
 assert.doesNotMatch(part('personalized_private.billing_state'),/coalesce\([^)]*first_due_on/);
});
test('paid entitlement requires charge bound to same store and contract',()=>{
 assert.match(corrected,/c\.entitlement_id=b\.id AND c\.store_id=b\.store_id/);
 assert.match(corrected,/c\.status='paid' AND c\.amount_cents>0/);
 assert.match(corrected,/c\.due_on <= \(now\(\) AT TIME ZONE 'America\/Sao_Paulo'\)::date/);
 assert.match(corrected,/cfg\.environment=b\.provider_environment/);
});
test('renewal grace requires a real paid invoice matching paid_until',()=>{
 const body=part('personalized_private.billing_state');
 assert.match(body,/st\.paid_until < today/);
 assert.match(body,/c\.entitlement_id=st\.contract_id AND c\.store_id=shop/);
 assert.match(body,/c\.status='paid'/);
 assert.match(body,/::date-1=st\.paid_until/);
 assert.match(body,/first_grace:=st\.paid_until\+1/);
 assert.match(body,/today>=first_grace\+7/);
 assert.match(body,/today>=first_grace\+3/);
});
test('trial has confirmed provider and binding before public authorization',()=>{
 assert.match(corrected,/tr\.billing_ready_at IS NOT NULL/);
 assert.match(corrected,/b\.provider_id IS NOT NULL AND b\.customer_ref IS NOT NULL/);
 assert.match(corrected,/tr\.started_at<=now\(\) AND tr\.ends_at>now\(\)/);
});
test('courtesy and lifetime are audited grants, not manufactured receipts',()=>{
 assert.match(corrected,/control_private\.courtesy_active\(shop\)/);
 assert.match(corrected,/personalized_private\.lifetime_active\(shop\)/);
 assert.match(corrected,/g\.revoked_at IS NULL AND g\.granted_at<=now\(\)/);
 assert.match(corrected,/g\.evidence_reference/);
 assert.match(corrected,/g\.max_products,g\.max_photos_per_product/);
});
test('all paid panel and AI decisions use the same entitlement predicate',()=>{
 assert.match(corrected,/CREATE FUNCTION personalized_private\.panel_entitled/);
 assert.match(corrected,/SELECT public\.owns_store\(shop\) AND personalized_private\.panel_entitled\(shop\)/);
 assert.match(corrected,/s\.owner_id=actor[\s\S]*?personalized_private\.panel_entitled\(shop\)/);
 assert.match(corrected,/WHEN 'legacy' THEN personalized_private\.paid_plan_current\(shop\)/);
});
test('unpaid quota denied before a product can be inserted',()=>{
 assert.match(corrected,/access_state NOT IN \('current','grace_public','trial','courtesy','lifetime'\)/);
 assert.match(corrected,/commercial_private\.reserve_product_creation/);
 assert.match(corrected,/SELECT product_limit INTO max_products FROM personalized_private\.current_limits/);
 assert.doesNotMatch(corrected,/CREATE(?: OR REPLACE)? FUNCTION public\.commercial_save_catalog_product_atomic/);
});
test('access decision is decomposed into independently testable policy phases',()=>{
 assert.match(quota,/function requestedAccess\(/);
 assert.match(quota,/function selectedAuthority\(/);
 assert.match(quota,/function unavailableDecision\(/);
 assert.match(quota,/function decideQuantity\(/);
 assert.match(quota,/export function evaluateAccess\(/);
});
