import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");

test("merchant has one and only one mode-aware settings group without duplicated routes",()=>{
  const source=read("src/components/merchant/navigation-model.ts");
  const start=source.indexOf("export const groups=[");
  const end=source.indexOf("] as const satisfies",start);
  assert.ok(start>=0&&end>start);
  const groupSource=source.slice(start,end);
  assert.match(groupSource,/id:"minha-loja"/);
  assert.doesNotMatch(groupSource,/id:"catalogo"|id:"loja"|id:"geral"|id:"marketing"/);
  const groupItems=[...groupSource.matchAll(/items:\[([^\]]+)\]/g)]
    .flatMap(match=>[...match[1].matchAll(/"([^"]+)"/g)].map(item=>item[1]));
  assert.equal(new Set(groupItems).size,groupItems.length,"no existing merchant screen may appear in two menu groups");
  for(const section of ["configurar-loja","configuracao","catalogo-config","loja-config","loja-frete",
    "loja-integracoes","marketing","dominio","previa"]){
    assert.ok(groupItems.includes(section),section+" must remain reachable");
  }
  assert.match(source,/mode==="catalog"\?"Meu catálogo":"Minha loja"/);
  assert.match(source,/virtualStoreOnly\.has\(item\)/);
  assert.match(source,/catalogOnly\.has\(item\)/);
  assert.match(source,/mode==="catalog"&&\(virtualStoreOnly\.has\(item\)\|\|item==="contas-pagar"\)/);
});

test("the single settings group retains current navigation and external storefront link behavior",()=>{
  const nav=read("src/components/merchant/navigation.tsx");
  const model=read("src/components/merchant/navigation-model.ts");
  assert.doesNotMatch(nav,/<SectionLink id="configurar-loja"/,"do not duplicate settings in Inicio");
  assert.match(nav,/group\.items\.map\(id=><SectionLink/);
  assert.match(nav,/label=\{id==="configurar-loja"\?sectionLabel\(id,mode\):undefined\}/);
  assert.match(nav,/target="_blank" rel="noopener noreferrer"/);
  assert.match(model,/export function groupFor\(section:Section,mode:SalesMode\)/);
  assert.match(model,/export function primaryNavigationSection/);
  assert.match(model,/isSectionVisible\(item\)/);
});
