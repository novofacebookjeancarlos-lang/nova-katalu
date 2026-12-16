import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
const workspace=read("src/components/merchant/navigation.tsx");
const merchant=read("src/components/merchant.tsx");
const style=read("src/components/merchant/workspace.css");
const shell=read("src/ui/vitrina/admin-shell.tsx");

test("all merchant commercial and onboarding states use one AdminShell",()=>{
 assert.match(workspace,/export function Workspace\(/);
 assert.match(workspace,/return <AdminShell kind="merchant"/);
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
 assert.match(style,/\.merchant-content:not\(\[data-dashboard-active\]\) \.merchant-content-inner\{[^}]*max-width:[^;]+;[^}]*padding:var\(--vt-page-gutter\);[^}]*min-width:0/);
 assert.match(read("src/ui/screens/dashboard.css"),/\.sc-dashboard-frame\s*\{[^}]*inline-size:100%;[^}]*min-inline-size:0;[^}]*padding:var\(--ui-space-4\)/);
 assert.match(style,/\.variant-table-wrap/);
 assert.match(style,/\.variant-photo/);
 assert.match(style,/\.shop-settings/);
});
