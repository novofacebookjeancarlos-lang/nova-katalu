import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";

const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
const workspace=read("src/components/merchant/navigation.tsx");
const merchant=read("src/components/merchant.tsx");
const style=read("src/ui/screens/merchant.css");
const layout=read("src/ui/patterns/layout.css");
const appearance=read("src/ui/patterns/appearance.css");
const shell=read("src/ui/vitrina/admin-shell.tsx");

test("all merchant commercial and onboarding states use one AdminShell",()=>{
 assert.match(workspace,/export function Workspace\(/);
 assert.match(workspace,/return <MerchantShell\b/);
 assert.match(workspace,/function MerchantShell\(/);
 assert.match(workspace,/data-kind="merchant"/);
 assert.doesNotMatch(workspace,/ui\/vitrina\/admin-shell/);
 assert.doesNotMatch(workspace,/(?:if\s*\(onboardingStep|merchant-workspace|merchant-sidebar|merchant-mobile-nav|remote-onboard-rail)/);
 assert.doesNotMatch(workspace,/onboardingStep/);
 assert.doesNotMatch(merchant,/onboardingStep=/);
 assert.match(shell,/data-kind=\{kind\}/);
});

test("commercial protection remains independent of layout decision",()=>{
 assert.match(merchant,/db\.rpc\("merchant_paid_access"/);
 assert.match(merchant,/const active = !store\?\.suspended_at && paidAccess/);
 assert.match(merchant,/const currentSection = ready \|\| loading \? section : "visao-geral"/);
 assert.doesNotMatch(merchant,/const showUpgrades = ready &&/);
 assert.match(merchant,/const showAIWorkspace = ready &&/);
 assert.match(workspace,/ready&&visibleGroups\(mode\)/);
 assert.doesNotMatch(workspace,/ready&&<div className="ka-group merchant-nav-group merchant-upgrade-link"/);
 assert.doesNotMatch(workspace,/href="\/checkout"/);
});

test("legacy onboarding sidebar styling removed, editor/content styling preserved",()=>{
 assert.doesNotMatch(style,/\.(?:merchant-workspace|merchant-sidebar|merchant-mobile-nav|merchant-menu|remote-onboard-rail|remote-onboard-step)/);
 assert.doesNotMatch(style,/\[data-onboarding/);
 assert.equal(existsSync(new URL("../src/components/merchant/workspace.css",import.meta.url)),false);
 assert.match(style,/\.sc-merchant-content\s*\{[^}]*min-inline-size:0;[^}]*max-inline-size:var\(--ui-dashboard-max\);[^}]*padding:var\(--ui-space-4\)/);
 assert.match(read("src/ui/screens/dashboard.css"),/\.sc-dashboard-frame\s*\{[^}]*inline-size:100%;[^}]*min-inline-size:0;[^}]*padding:var\(--ui-space-4\)/);
 assert.match(layout,/\.pt-variant-grid/);
 assert.match(layout,/\.pt-entity-thumb/);
 assert.match(style,/\.sc-merchant-settings/);
 assert.match(read("src/components/variant-editor.tsx"),/<MediaField\s/);
 const upload=read("src/components/media-field.tsx");
 assert.match(upload,/className="pt-editor-upload"/);
 assert.match(upload,/className="pt-editor-upload-control"/);
 assert.doesNotMatch(upload,/media-field\.css|media-upload|media-picker|foundation\?/);
 assert.equal(existsSync(new URL("../src/components/media-field.css",import.meta.url)),false);
 assert.match(workspace,/className="ui-root pt-shell"/);
 assert.match(shell,/data-kind=\{kind\}/);
 assert.doesNotMatch(workspace,/className="(?:ka-|vt-|merchant-topic-)/);
});
