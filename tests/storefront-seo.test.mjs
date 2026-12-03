import assert from "node:assert/strict";
import {registerHooks} from "node:module";
import {test} from "node:test";
const hook=registerHooks({
  resolve(specifier,context,next) {
    if(specifier==="../../../lib/host-routing" && context.parentURL?.endsWith("/config/seo.ts")) {
      return next(specifier+".ts",context);
    }
    return next(specifier,context);
  },
});
const {storefrontHead}=await import("../src/features/storefront/config/seo.ts");
hook.deregister();

const shop={
  id:"fixture",slug:"loja-teste",theme:{name:"Loja Teste",layoutId:"geral"},
  products:[{id:"item-1",name:"Produto Teste",description:"Descrição",photos:["https://cdn.example.invalid/a.webp"],variants:[]}],
};
test("SEO publica canonical e dados de produto a partir do catálogo público",()=>{
  const result=storefrontHead(shop,"item-1","example.invalid",true);
  assert.equal(result.links[0].href,"https://loja-teste.example.invalid/produto/item-1");
  assert.deepEqual(result.meta[0],{title:"Produto Teste | Loja Teste"});
  assert.equal(result.meta.find(tag=>tag["script:ld+json"])["script:ld+json"].image,shop.products[0].photos[0]);
  const preview=storefrontHead(shop,undefined,"example.invalid",false);
  assert.equal(preview.links[0].href,"https://example.invalid/loja/loja-teste");
});
test("SEO evita indexação de demo e catálogo ou produto indisponível",()=>{
  for(const result of [
    storefrontHead({...shop,id:"demo"},undefined,"example.invalid",true),
    storefrontHead(null,undefined,"example.invalid",true),
    storefrontHead(shop,"inexistente","example.invalid",true),
  ]) {
    assert.deepEqual(result,{meta:[{name:"robots",content:"noindex, follow"}]});
  }
});
