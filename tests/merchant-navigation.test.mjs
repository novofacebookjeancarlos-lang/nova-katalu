import assert from "node:assert/strict";
import { test } from "node:test";
import { groups, visibleGroups, primaryNavigationSection, groupFor } from "../src/components/merchant/navigation-model.ts";

const destinations = mode => visibleGroups(mode).flatMap(group => group.items);

test("catálogo não apresenta opções exclusivas de loja virtual", () => {
 const catalog=visibleGroups("catalog");
 assert.ok(catalog.some(group => group.id==="catalogo"));
 assert.ok(!catalog.some(group => ["loja","integracoes","marketing"].includes(group.id)));
 assert.ok(destinations("catalog").includes("catalogo-config"));
 assert.ok(!destinations("catalog").includes("contas-pagar"));
 for (const id of ["loja-config","loja-frete","loja-integracoes","loja-pedidos"]) {
  assert.ok(!destinations("catalog").includes(id), id);
 }
});
test("loja virtual não apresenta configurações exclusivas do catálogo", () => {
 const storefront=visibleGroups("storefront");
 assert.ok(!storefront.some(group => group.id==="catalogo"));
 assert.ok(storefront.some(group => group.id==="loja"));
 assert.ok(destinations("storefront").includes("contas-pagar"));
 assert.ok(!destinations("storefront").includes("catalogo-config"));
});
test("cada destino tem uma única entrada e os grupos são únicos", () => {
 for(const mode of ["catalog","storefront"]){
  const items=destinations(mode);
  const groupIds=visibleGroups(mode).map(group=>group.id);
  assert.equal(new Set(items).size,items.length,mode);
  assert.equal(new Set(groupIds).size,groupIds.length,mode);
  assert.equal(items.filter(id=>id==="pedidos").length,1);
  assert.ok(!items.includes("catalogo-pedidos")&&!items.includes("loja-pedidos"));
 }
 assert.ok(groups.some(group=>group.id==="financeiro"));
 for(const id of ["categorias","estoque","clientes"])assert.ok(groups.some(group=>group.id===id));
});
test("links históricos apontam para o grupo canônico de navegação", () => {
 for(const mode of ["catalog","storefront"]){
  for(const alias of ["catalogo-pedidos","loja-pedidos"]) {
   assert.equal(primaryNavigationSection(alias,mode),"pedidos");
   assert.equal(groupFor(alias,mode),"pedidos");
  }
 }
 assert.equal(primaryNavigationSection("contas-pagar","catalog"),"faturamento");
 assert.equal(groupFor("contas-pagar","catalog"),"financeiro");
 assert.equal(primaryNavigationSection("contas-pagar","storefront"),"contas-pagar");
});
