import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const root=read('src/routes/__root.tsx');
const tokens=read('src/ui/vitrina/tokens.css');
const checkout=read('src/routes/checkout.tsx');
const landing=read('src/features/landing/commercial.tsx');
const navigation=read('src/components/merchant/navigation.tsx');

test('single design token authority, retired root overrides and migrated imports',()=>{
 assert.equal((tokens.match(/:root\s*\{/g)||[]).length,1);
 for(const name of ['remote-reference-foundation','remote-reference-onboarding','remote-reference-merchant','remote-reference-settings'])assert.ok(!root.includes(name));
 for(const file of ['src/styles/remote-reference-foundation.css','src/styles/remote-workspace.css','src/styles/remote-merchant-components.css','src/styles/remote-settings.css'])assert.equal(existsSync(new URL('../'+file,import.meta.url)),false,file);
 assert.match(root,/primitives.css/);
});
test('new commercial UI uses server offer IDs and forbids local rates/step six billing gate',()=>{
 assert.match(checkout,/commercial-ui\/client/);
 assert.ok(!checkout.includes('onboarding_step'));
 assert.ok(!checkout.includes('PlanBuilderCard'));
 assert.ok(!checkout.includes('calculatePlan('));
 assert.ok(!landing.includes('catalogMonthlyCents'));
 assert.ok(!landing.includes('PlanBuilderCard'));
 assert.ok(!existsSync(new URL('../src/features/platform-subscription/personalized-pricing/plan-builder-card.tsx',import.meta.url)));
});
test('merchant navigation keeps storefront opening in the same tab and contextual groups',()=>{
 assert.ok(!navigation.includes('target="_blank"'));
 assert.match(read('src/components/merchant/navigation-model.ts'),/visibleGroups/);
});
