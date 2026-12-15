import {readFileSync} from "node:fs";
import {join} from "node:path";
import {test} from "node:test";
import assert from "node:assert/strict";
const root=process.cwd();
test("Control design gallery reflects authoritative visual tokens, never stale hex values",()=>{
  const gallery=readFileSync(join(root,"src/features/control/design-system.tsx"),"utf8");
  const tokens=readFileSync(join(root,"src/ui/vitrina/tokens.css"),"utf8");
  assert.ok(gallery.includes(`document.querySelector('[data-kind="control"][data-admin-appearance="tailadmin"]')`),"Galeria lê o escopo real de Control");
  assert.match(gallery,/getComputedStyle\(scope\?\?document\.documentElement\)/);
  assert.match(gallery,/style\.getPropertyValue\("--vt-"\+token\)\.trim\(\)/);
  assert.doesNotMatch(gallery,/token:\s*"(?:blue|rail|ink|muted|canvas|line|success|warning|danger)"\s*,\s*value:/);
  for(const token of ["blue","rail","ink","muted","canvas","line","success","warning","danger"]){
    assert.match(tokens,new RegExp("--vt-"+token+"\\s*:"));
    assert.ok(gallery.includes('token: "'+token+'"'));
  }
});
