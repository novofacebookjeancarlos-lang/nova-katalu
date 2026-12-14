import {test} from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,readFile,rm,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {pathToFileURL} from "node:url";
import ts from "typescript";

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
const unauthorized=()=>Response.json({code:"MEDIA_TEMP_SESSION_EXPIRED",message:"Sua sessão expirou."},{status:401});
const forbidden=()=>Response.json({code:"MEDIA_TEMP_DENIED",message:"Esta importação não está autorizada para a loja."},{status:403});
function session(){
 let token="old-token",sdkRefreshCalls=0;
 return {
  db:{auth:{
   getSession:async()=>({data:{session:token?{access_token:token}:null},error:null}),
   refreshSession:async()=>{sdkRefreshCalls++;throw Error("Must not manually refresh");},
  }},
  rotate:()=>{token="new-token";},
  expire:()=>{token=null;},
  refreshCalls:()=>sdkRefreshCalls,
 };
}
const withFetch=async(t,handler)=>{
 const before=globalThis.fetch;
 globalThis.fetch=handler;
 t.after(()=>{globalThis.fetch=before;});
};

test("staging reuses the same photo after SDK rotated its access token",async t=>{
 const auth=session(),calls=[];
 await withFetch(t,async(path,opts)=>{
  calls.push({path,token:opts.headers.Authorization,body:opts.body});
  if(calls.length===1){auth.rotate();return unauthorized();}
  if(calls.length===2)return ok({key:"temporary-key"});
  return ok({url:"https://example.invalid/final.webp"});
 });
 const url=await uploadImportImage(auth.db,"shop-id","op-id",picture());
 assert.equal(url,"https://example.invalid/final.webp");
 assert.deepEqual(calls.map(x=>x.token),["Bearer old-token","Bearer new-token","Bearer new-token"]);
 assert.equal(calls[0].body,calls[1].body);
 assert.equal(auth.refreshCalls(),0);
});

test("promotion safely retries same temporary key after SDK rotation",async t=>{
 const auth=session(),calls=[];
 await withFetch(t,async(path,opts)=>{
  calls.push({path,token:opts.headers.Authorization,body:opts.body});
  if(calls.length===1)return ok({key:"same-key"});
  if(calls.length===2){auth.rotate();return unauthorized();}
  return ok({url:"https://example.invalid/final.webp"});
 });
 await uploadImportImage(auth.db,"shop-id","op-id",picture());
 assert.equal(calls.length,3);
 assert.equal(calls[1].body,calls[2].body);
 assert.equal(auth.refreshCalls(),0);
});

test("401 with unchanged token is not retried against a revoked session",async t=>{
 const auth=session(),calls=[];
 await withFetch(t,async()=>{calls.push(1);return unauthorized();});
 await assert.rejects(uploadImportImage(auth.db,"shop-id","op-id",picture()),/Sua sessão expirou/);
 assert.equal(calls.length,1);
 assert.equal(auth.refreshCalls(),0);
});

test("missing session asks for sign-in before staging any image",async t=>{
 const auth=session();auth.expire();let count=0;
 await withFetch(t,async()=>{count++;return ok({key:"unexpected"});});
 await assert.rejects(uploadImportImage(auth.db,"shop-id","op-id",picture()),/Sua sessão expirou/);
 assert.equal(count,0);
});

test("real tenant permission denial is not bypassed by an auth retry",async t=>{
 const auth=session(),calls=[];
 await withFetch(t,async()=>{calls.push(1);return forbidden();});
 await assert.rejects(uploadImportImage(auth.db,"shop-id","op-id",picture()),
  /Esta importação não está autorizada/);
 assert.equal(calls.length,1);
 assert.equal(auth.refreshCalls(),0);
});

test("non-auth temporary storage failures never trigger refresh",async t=>{
 const auth=session();let count=0;
 await withFetch(t,async()=>{count++;return Response.json({message:"Armazenamento indisponível."},{status:503});});
 await assert.rejects(uploadImportImage(auth.db,"shop-id","op-id",picture()),/Armazenamento indisponível/);
 assert.equal(count,1);
 assert.equal(auth.refreshCalls(),0);
});

test("temporary compiled auth test files are removed",async()=>{
 await rm(dir,{recursive:true,force:true});
});

test("backend distinguishes expired session (401) from unauthorized store (403)",async()=>{
 const src=await readFile(new URL("../src/features/commerce/media-temporary.server.ts",import.meta.url),"utf8");
 assert.match(src,/const unauthenticated=\(\)=>json\(401/);
 assert.match(src,/const deny=\(\)=>json\(403/);
 assert.match(src,/if\(!identity\)return \{failure:unauthenticated\(\)\}/);
});
