import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const root=read('src/routes/__root.tsx');
const tokens=read('src/ui/vitrina/tokens.css');
const checkout=read('src/routes/checkout.tsx');
const landing=read('src/features/landing/landing.tsx');
const navigation=read('src/components/merchant/navigation.tsx');

test('single design token authority, retired root overrides and migrated imports',()=>{
 assert.equal((tokens.match(/:root\s*\{/g)||[]).length,1);
 for(const name of ['remote-reference-foundation','remote-reference-onboarding','remote-reference-merchant','remote-reference-settings'])assert.ok(!root.includes(name));
 for(const file of ['src/styles/remote-reference-foundation.css','src/styles/remote-workspace.css','src/styles/remote-merchant-components.css','src/styles/remote-settings.css'])assert.equal(existsSync(new URL('../'+file,import.meta.url)),false,file);
 const entry=read('src/styles.css');
 assert.match(root,/import css from "\.\.\/styles\.css\?url"/);
 assert.equal((root.match(/rel:\s*"stylesheet"/g)||[]).length,1,'uma entrada CSS global');
 assert.match(entry,/@import "\.\/ui\/vitrina\/primitives\.css";/);
 assert.match(entry,/@import "\.\/ui\/vitrina\/tokens\.css";/);
});
test('new commercial UI uses server offer IDs and forbids local rates/step six billing gate',()=>{
 assert.match(checkout,/redirect.*painel/);
 assert.ok(!checkout.includes('onboarding_step'));
 assert.ok(!checkout.includes('PlanBuilderCard'));
 assert.ok(!checkout.includes('calculatePlan('));
 assert.ok(!landing.includes('catalogMonthlyCents'));
 assert.ok(!landing.includes('PlanBuilderCard'));
 assert.ok(!existsSync(new URL('../src/features/platform-subscription/personalized-pricing/plan-builder-card.tsx',import.meta.url)));
});
test('merchant navigation opens storefront in a separate tab and keeps contextual groups',()=>{
 assert.match(navigation,/target="_blank" rel="noopener noreferrer"/);
 assert.match(read('src/components/merchant/navigation-model.ts'),/visibleGroups/);
});

test('Control no longer treats legacy billing metrics and paid_until as verified commercial authority',()=>{
 const overview=read('src/features/control/views.tsx');
 const registry=read('src/features/control/stores.tsx');
 const accounts=read('src/features/control/accounts.tsx');
 const service=read('src/features/control/repository.ts');
 assert.ok(!service.includes('control_metrics'));
 for(const content of [overview,registry,accounts]){
  assert.ok(!content.includes('paid_revenue_30d_cents'));
  assert.ok(!content.includes('paid_until'));
  assert.ok(!content.includes('monthly_cents'));
 }
 assert.ok(!existsSync(new URL('../tests/ui-reconstruction-control.cjs',import.meta.url)));
 assert.match(read('tests/ui-control.cjs'),/MFA inválido não consulta dados/);
});

test('UI-ACTION-01: product editor uses painted canonical actions and semantic publication state',()=>{
 const editor=read('src/components/merchant/product-form.tsx');
 const variants=read('src/components/variant-editor.tsx');
 const buttons=read('src/ui/vitrina/primitives.css');
 assert.match(editor,/<ActionButton type="submit" variant="primary"/);
 assert.match(editor,/<ActionButton type="button" variant="danger"/);
 assert.match(editor,/vt-publication-state/);
 assert.ok(!editor.includes('<RippleButton'));
 assert.ok(!variants.includes('<RippleButton'));
 assert.match(buttons,/min-height:var\(--vt-control-min-height\)/);
 assert.match(tokens,/--vt-control-min-height:44px/);
 assert.match(buttons,/\.vt-button\[data-variant="primary"\][^{]*\{background:var\(--vt-primary-bg,var\(--vt-blue\)\)/);
 assert.match(read('AGENTS.md'),/UI-ACTION-01/);
 assert.match(read('tests/ui-panel-layout.cjs'),/b\.contrast>=4\.5/);
});

test('retired mandatory onboarding cannot return to the paid merchant panel',()=>{
 const panel=read('src/components/merchant/shop-editor.tsx');
 const model=read('src/components/merchant/use-shop-editor-model.ts');
 assert.ok(!panel.includes('OnboardingSteps')&&!panel.includes('OnboardingFinish'));
 assert.match(model,/const panelOpen = subscriptionActive;/);
 assert.ok(!model.includes('subscriptionActive && step >= 6'));
});
