import {test} from "node:test";
import assert from "node:assert/strict";
import {normalizeCustomHostname,suggestCustomHostname,checkCustomDns,routeRecord,currentDomainRoute,domainPathAllowed} from "../src/features/custom-domain/domain-dns.ts";
import {cloudflareDomains,verificationDetails} from "../src/features/custom-domain/cloudflare-domain.server.ts";
const host="www.loja-exemplo.com.br",target="clientes.kataluu.com.br",parent="loja-exemplo.com.br";
test("somente www/loja externos; sem apex, URL, porta, IP ou domínio da plataforma",()=>{
 assert.equal(normalizeCustomHostname("WWW.LOJA-EXEMPLO.COM.BR.","kataluu.com.br"),host);
 for(const v of ["loja-exemplo.com.br","www.com.br","https://"+host,host+":80",host+"/a","www.127.0.0.1","www.kataluu.com.br","loja.foo.local","www.a..com.br"])assert.throws(()=>normalizeCustomHostname(v,"kataluu.com.br"));
});
test("formulário aceita domínio registrado, mostra www e preserva validação estrita da reserva",()=>{
 assert.equal(suggestCustomHostname("usefloribela.com.br","kataluu.com.br"),"www.usefloribela.com.br");
 assert.equal(suggestCustomHostname("LOJA.EXEMPLO.COM.BR","kataluu.com.br"),"loja.exemplo.com.br");
 for(const value of ["","com.br","https://exemplo.com.br","exemplo.com.br/a","kataluu.com.br","www.kataluu.com.br","127.0.0.1"])assert.throws(()=>suggestCustomHostname(value,"kataluu.com.br"));
});
function resolver(mode){
 return async(url)=>{
  const n=url.searchParams.get("name"),type=url.searchParams.get("type"),Answer=[];
  if(n===parent&&type==="NS")Answer.push({name:parent,type:2,data:"ns1.example.net."});
  if(n===host&&type==="NS"&&mode==="apex")Answer.push({name:host,type:2,data:"ns1.example.net."});
  if(n===host&&type==="CNAME"&&["ready","wrong","apex"].includes(mode))Answer.push({name:host,type:5,data:mode==="wrong"?"wrong.example.net.":target+"."});
  if(n===host&&type==="A"&&mode==="conflict")Answer.push({name:host,type:1,data:"192.0.2.10"});
  return Response.json({Status:0,Answer});
 };
}
test("diagnóstico CNAME correto, conflito A, destino errado, raiz e ausência",async()=>{
 for(const [mode,code] of [["ready","ready"],["wrong","wrong_target"],["conflict","address_conflict"],["missing","missing"],["apex","apex"]]){
  const result=await checkCustomDns(host,target,resolver(mode));assert.equal(result.code,code);assert.equal(result.ready,mode==="ready");
 }
});
test("cache exclusivo por hostname e caminho público da loja; impede painel, outra loja e webhooks",()=>{
 const storeId="20000000-0000-4000-8000-000000000001",rec={host,slug:"loja-a",storeId,active:true,validUntil:"2026-12-31T00:00:00Z"};
 assert.equal(routeRecord(rec,"www.outra.com.br"),null);assert.deepEqual(routeRecord(rec,host),rec);
 const allow=(p,m="GET")=>domainPathAllowed(new URL("https://"+host+p),rec,m);
 assert.equal(allow("/loja/loja-a"),true);assert.equal(allow("/loja/loja-a/produto/abc"),true);
 for(const p of ["/loja/loja-b","/painel","/control","/acesso","/api/billing/account","/api/storefront/mp-webhook","/api/storefront/status?slug=loja-b","/api/media?key=vitrina-media/outro/product/x.jpg"])assert.equal(allow(p),false);
 assert.equal(allow("/api/media?key=vitrina-media/"+storeId+"/product/x.jpg"),true);
 assert.equal(allow("/api/storefront/checkout","POST"),true);assert.equal(allow("/api/media","POST"),false);
});
test("Cloudflare usa hostname exato, método TXT e registros de validação, sem metadata Enterprise",async()=>{
 const id="a".repeat(32),item={id,hostname:host,status:"active",ssl:{status:"active",validation_records:[{txt_name:"_acme-challenge."+host,txt_value:"fixture"}]},ownership_verification:{type:"txt",name:"_cf-custom-hostname."+host,value:"fixture"}};
 const calls=[];const cf=cloudflareDomains({zone:"b".repeat(32),target,token:"fixture"},async(url,init)=>{
  calls.push({url,init});
  if(url.endsWith("/fallback_origin"))return Response.json({success:true,result:{status:"active"}});
  if(url.includes("?"))return Response.json({success:true,result:[item],result_info:{total_pages:1}});
  return Response.json({success:true,result:item});
 });
 assert.equal(await cf.fallbackReady(),true);assert.equal((await cf.lookup(host)).id,id);
 assert.equal((await cf.create(host)).ssl.status,"active");assert.equal((await cf.get(host,id)).hostname,host);
 const body=JSON.parse(calls.find(c=>c.init.method==="POST").init.body);assert.equal(body.ssl.method,"txt");assert.equal(body.custom_metadata,undefined);
 assert.equal(verificationDetails(item).certificates[0].name,"_acme-challenge."+host);
 await assert.rejects(cf.get("www.outra.com.br",id),/divergente/);
});

test("Cloudflare reconciles custom hostnames with hyphenated UUIDs",async()=>{
 const id="a1b2c3d4-1234-4567-8abc-0123456789ab";
 const item={id,hostname:host,status:"active"};
 const cf=cloudflareDomains({zone:"b".repeat(32),target,token:"fixture"},async(url,init)=>{
  if(url.includes("?"))return Response.json({success:true,result:[item],result_info:{total_pages:1}});
  assert.ok(init?.method==="POST"||url.endsWith("/"+id));
  return Response.json({success:true,result:item});
 });
 assert.equal((await cf.lookup(host)).id,id);
 assert.equal((await cf.create(host)).id,id);
 assert.equal((await cf.get(host,id)).id,id);
 await assert.rejects(cf.get(host,"../fallback_origin"),/ID inválido/);
});

test("preserva os TXT já recebidos em consultas sem registros e aceita novos desafios",()=>{
 const item={id:"a".repeat(32),hostname:host,status:"active",ssl:{status:"active"}};
 const txt={name:"_acme-challenge."+host,value:"first"};
 const ownership={name:"_cf-custom-hostname."+host,value:"owner"};
 const previous={certificates:[txt],ownership};
 const current=verificationDetails(item,previous);
 assert.deepEqual(current.certificates,[txt]);
 assert.deepEqual(current.ownership,ownership);
 const updated=verificationDetails({...item,ssl:{status:"pending_validation",validation_records:[
  {txt_name:txt.name,txt_value:"first"},{txt_name:txt.name,txt_value:"second"},
 ]}},previous);
 assert.deepEqual(updated.certificates,[txt,{name:txt.name,value:"second"}]);
});

test("expired or inactive routing cache is refreshed from the exact store, with no redirect to internal host",async()=>{
 const now=Date.parse("2026-12-09T22:20:00Z"),storeId="20000000-0000-4000-8000-000000000001";
 const stale={host,slug:"loja-a",storeId,active:false,validUntil:"2026-12-09T22:10:00Z"};
 const fresh={...stale,slug:"minhaloja",active:true,validUntil:"2026-12-09T22:40:00Z"};
 let reads=0;const read=async id=>{assert.equal(id,storeId);reads++;return fresh;};
 assert.deepEqual(await currentDomainRoute(stale,host,now,read),fresh);
 assert.deepEqual(await currentDomainRoute({...stale,active:true},host,now,read),fresh);
 assert.deepEqual(await currentDomainRoute(fresh,host,now,read),fresh);assert.equal(reads,2);
 for(const other of [null,{...fresh,host:"www.outro.com.br"},{...fresh,storeId:"20000000-0000-4000-8000-000000000002"},{...fresh,active:false},{...fresh,validUntil:stale.validUntil}])assert.equal(await currentDomainRoute(stale,host,now,async()=>other),null);
 await assert.rejects(currentDomainRoute(stale,host,now,async()=>{throw Error("offline");}),/offline/);
});
