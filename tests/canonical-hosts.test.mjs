import assert from "node:assert/strict";
import {test} from "node:test";
import {canonicalPageUrl,internalPageUrl,publicStoreDomain,categoryFromSearch,validNewStoreSlug,generatedStoreSlug,normalizeStoreSlug} from "../src/lib/host-routing.ts";
const domain=publicStoreDomain;
const url=(host,path)=>new URL("https://"+host+path);
const canonical=(host,path,on=true)=>canonicalPageUrl(url(host,path),domain,on)?.href;
const internal=(host,path)=>internalPageUrl(url(host,path),domain);
test("app and Control have independent roots",()=>{
 assert.equal(internal("app."+domain,"/").pathname,"/painel");
 assert.equal(internal("control."+domain,"/").pathname,"/control");
 assert.equal(internal("app."+domain,"/?area=conta").pathname,"/conta");
 assert.equal(internal("app."+domain,"/?area=checkout").pathname,"/checkout");
 assert.equal(internal("control."+domain,"/?area=acesso").pathname,"/control");
 assert.equal(internal("control."+domain,"/?admin=true").searchParams.has("admin"),false);
 assert.equal(canonical(domain,"/painel?secao=produtos"),"https://app."+domain+"/?secao=produtos");
 assert.equal(canonical(domain,"/control?secao=lojas"),"https://control."+domain+"/?secao=lojas");
 assert.equal(canonical("app."+domain,"/checkout"),"https://app."+domain+"/?area=checkout");
 assert.equal(canonical("control."+domain,"/acesso?admin=true"),"https://control."+domain+"/");
 assert.equal(canonical("app."+domain,"/?area=checkout"),undefined);
});
test("public checkout keeps a separate root and preserves the selected plan",()=>{
 assert.equal(canonical("checkout."+domain,"/",false),undefined);
 assert.equal(internal("checkout."+domain,"/").pathname,"/checkout");
 assert.equal(canonical("checkout."+domain,"/checkout",false),"https://checkout."+domain+"/");
 assert.equal(internal("app."+domain,"/?area=acesso&modo=cadastro&plano=catalog").searchParams.get("plano"),"catalog");
});
test("legacy stores and demos retain product links",()=>{
 assert.equal(canonical(domain,"/loja/mareva/produto/123?x=1"),"https://mareva."+domain+"/produto/123?x=1");
 assert.equal(canonical(domain,"/l/mareva"),"https://mareva."+domain+"/");
 assert.equal(canonical(domain,"/loja/~colecoes"),"https://demo-moda."+domain+"/");
 assert.equal(internal("mareva."+domain,"/produto/123").pathname,"/loja/mareva/produto/123");
 assert.equal(canonical(domain,"/loja/control"),undefined);
});
test("private aliases use their subdomains, public legal paths and callbacks are preserved",()=>{
 assert.equal(canonical(domain,"/painel",false),undefined);
 assert.equal(canonical(domain,"/acesso?modo=cadastro"),"https://app."+domain+"/?modo=cadastro&area=acesso");
 assert.equal(canonical(domain,"/recuperar-senha"),"https://app."+domain+"/?area=recuperar-senha");
 assert.equal(canonical("app."+domain,"/painel",false),"https://app."+domain+"/");
 assert.equal(canonical(domain,"/api/billing/webhook"),undefined);
 assert.equal(canonical("app."+domain,"/api/integrations/callback?code=test"),undefined);
 assert.equal(canonical("preview.example.com","/painel"),undefined);
 assert.equal(canonical(domain,"/termos"),undefined);
 assert.equal(canonical(domain,"/?pagina=termos"),"https://"+domain+"/termos");
});

test("custom storefront keeps its origin for root, categories and products",()=>{
 const host="www.floribela.example",custom={host,slug:"teste-pagamento"};
 const input=(path)=>internalPageUrl(url(host,path),domain,custom);
 const output=(path)=>canonicalPageUrl(url(host,path),domain,false,custom)?.href;
 assert.equal(input("/").pathname,"/loja/teste-pagamento");
 assert.equal(output("/loja/teste-pagamento"),"https://"+host+"/");
 assert.equal(input("/produto/abc?variant=xyz").pathname,"/loja/teste-pagamento/produto/abc");
 assert.equal(output("/loja/teste-pagamento/produto/abc?variant=xyz"),"https://"+host+"/produto/abc?variant=xyz");
 const category=input("/categoria/Biqu%C3%ADnis%20%2F%20Praia");
 assert.equal(categoryFromSearch(category.searchParams.get("categoria")),"Biquínis / Praia");
 assert.equal(output(category.pathname+category.search),"https://"+host+"/categoria/Biqu%C3%ADnis%20%2F%20Praia");
 for (const path of ["/control","/painel","/loja/outra","/api/billing/account","/categoria/%FF"]) {
  assert.equal(input(path),undefined);
 }
 assert.equal(internalPageUrl(url("www.outra.example","/"),domain,custom),undefined);
 assert.equal(output("/loja/outra"),undefined);
 for(const name of [".","..","~.","~.."]){
  const clean = new URL(output("/loja/teste-pagamento?categoria="+encodeURIComponent("c:"+name)));
  assert.equal(categoryFromSearch(input(clean.pathname).searchParams.get("categoria")),name);
 }
});

test("merchant chooses a valid address; infrastructure and generated placeholders cannot be selected",()=>{
 assert.equal(normalizeStoreSlug("Minha Loja"),"minha-loja");
 assert.equal(validNewStoreSlug("usefloribela"),true);
 for(const value of ["app","control","dominios","clientes","demo-moda","ab","loja-45a82fb606d74c079a","abc.def","-abc","abc-"])assert.equal(validNewStoreSlug(value),false,value);
 assert.equal(generatedStoreSlug("loja-45a82fb606d74c079a"),true);
 assert.equal(generatedStoreSlug("loja-floribela"),false);
});
