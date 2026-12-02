import assert from "node:assert/strict";
import {test} from "node:test";
import {canonicalPageUrl,internalPageUrl,publicStoreDomain} from "../src/lib/host-routing.ts";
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
test("preview and API endpoints remain untouched; legacy migration is opt-in",()=>{
 assert.equal(canonical(domain,"/painel",false),undefined);
 assert.equal(canonical("app."+domain,"/painel",false),"https://app."+domain+"/");
 assert.equal(canonical(domain,"/api/billing/webhook"),undefined);
 assert.equal(canonical("app."+domain,"/api/integrations/callback?code=test"),undefined);
 assert.equal(canonical("preview.example.com","/painel"),undefined);
 assert.equal(canonical(domain,"/termos"),"https://"+domain+"/?pagina=termos");
});
