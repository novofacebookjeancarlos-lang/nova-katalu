import {test} from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,readFile,rm,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {pathToFileURL} from "node:url";
import ts from "typescript";

// Exercise the actual TS implementation, not a reimplementation of its auth flow.
// The three pure modules are transpiled into an isolated ESM directory so Node
// can resolve this project's intentionally extensionless frontend imports.
const dir=await mkdtemp(join(tmpdir(),"katalu-import-auth-"));
for(const name of ["user-errors","image-types","media"]){
 const input=await readFile(new URL(`../src/lib/${name}.ts`,import.meta.url),"utf8");
 const renamed=input.replace(/(["'])\.\/(user-errors|image-types)\1/g,"$1./$2.mjs$1");
 const output=ts.transpileModule(renamed,{compilerOptions:{
  module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,
 }}).outputText;
 await writeFile(join(dir,`${name}.mjs`),output);
}
const {uploadImportImage}=await import(pathToFileURL(join(dir,"media.mjs")).href);
const picture=()=>new File([new Uint8Array([1,2,3])],"product.webp",{type:"image/webp"});
const ok=data=>Response.json(data);
const denied=()=>Response.json({message:"Esta importação não está autorizada para a loja."},{status:403});
function session({expiresAt,refreshFails=false}={}){
 let token="old-token",refreshes=0,expires=expiresAt;
 return {
  db:{auth:{
   getSession:async()=>({data:{session:{
    access_token:token,expires_at:expires,
   }},error:null}),
   refreshSession:async()=>{refreshes++;
    if(refreshFails)return {data:{session:null},error:new Error("refresh_token_not_found")};
    token="new-token";expires=Math.floor(Date.now()/1000)+3600;
    return {data:{session:{access_token:token,expires_at:expires}},error:null};},
  }},
  refreshCount:()=>refreshes,
 };
}
const withFetch=async(t,handler)=>{
 const before=globalThis.fetch;
 globalThis.fetch=handler;
 t.after(()=>{globalThis.fetch=before;});
};

test("ZIP photo staging resumes once after an expired access token",async t=>{
 const auth=session(),calls=[];
 await withFetch(t,async(path,opts)=>{
  calls.push({path,token:opts.headers.Authorization,body:opts.body});
  if(calls.length===1)return denied();
  if(calls.length===2)return ok({key:"temporary-key"});
  return ok({url:"https://example.invalid/final.webp"});
 });
 const url=await uploadImportImage(auth.db,"shop-id","op-id",picture());
 assert.equal(url,"https://example.invalid/final.webp");
 assert.deepEqual(calls.map(x=>x.token),["Bearer old-token","Bearer new-token","Bearer new-token"]);
 assert.equal(calls[0].body,calls[1].body,"replay exactly the same photo");
 assert.equal(auth.refreshCount(),1);
});

test("promotion retries the same staged key after a 403",async t=>{
 const auth=session(),calls=[];
 await withFetch(t,async(path,opts)=>{
  calls.push({path,token:opts.headers.Authorization,body:opts.body});
  if(calls.length===1)return ok({key:"same-staged-key"});
  if(calls.length===2)return denied();
  return ok({url:"https://example.invalid/final.webp"});
 });
 await uploadImportImage(auth.db,"shop-id","op-id",picture());
 assert.equal(calls.length,3);
 assert.equal(calls[1].body,calls[2].body,"promotion must not create a different object");
 assert.equal(auth.refreshCount(),1);
});

test("real permission denial stays denied after one refresh; never bypass tenant checks",async t=>{
 const auth=session(),calls=[];
 await withFetch(t,async()=>{calls.push(1);return denied();});
 await assert.rejects(uploadImportImage(auth.db,"shop-id","op-id",picture()),
  /Esta importação não está autorizada/);
 assert.equal(calls.length,2);
 assert.equal(auth.refreshCount(),1);
});

test("non-auth service failures are not retried",async t=>{
 const auth=session(),calls=[];
 await withFetch(t,async()=>{calls.push(1);return Response.json({message:"Armazenamento indisponível."},{status:503});});
 await assert.rejects(uploadImportImage(auth.db,"shop-id","op-id",picture()),/Armazenamento indisponível/);
 assert.equal(calls.length,1);
 assert.equal(auth.refreshCount(),0);
});

test("refresh failure explains that sign-in is necessary",async t=>{
 const auth=session({refreshFails:true}),calls=[];
 await withFetch(t,async()=>{calls.push(1);return denied();});
 await assert.rejects(uploadImportImage(auth.db,"shop-id","op-id",picture()),
  /Sua sessão expirou. Entre novamente/);
 assert.equal(calls.length,1);
 assert.equal(auth.refreshCount(),1);
});

test("refreshes a near-expiry token before uploading any photo",async t=>{
 const auth=session({expiresAt:Math.floor(Date.now()/1000)+25}),tokens=[];
 await withFetch(t,async(path,opts)=>{
  tokens.push(opts.headers.Authorization);
  return path.includes("import_stage")?ok({key:"tmp"}):ok({url:"https://example.invalid/final.webp"});
 });
 await uploadImportImage(auth.db,"shop-id","op-id",picture());
 assert.deepEqual(tokens,["Bearer new-token","Bearer new-token"]);
 assert.equal(auth.refreshCount(),1);
});

test("remove transpiled temporary test artifacts",async()=>{await rm(dir,{recursive:true,force:true});});
