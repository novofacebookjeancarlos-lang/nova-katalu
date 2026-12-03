import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { test } from "node:test";

test("preview local: APIs protegidas recusam credenciais ausentes ou inválidas", {timeout:45000}, async () => {
  const socket=createServer();
  await new Promise((resolve,reject)=>socket.once("error",reject).listen(0,"127.0.0.1",resolve));
  const {port}=socket.address();
  await new Promise(resolve=>socket.close(resolve));
  const base="http://127.0.0.1:"+port;
  const env={
    PATH:process.env.PATH, HOME:process.env.HOME,
    VITE_SUPABASE_URL:"http://127.0.0.1:1", VITE_SUPABASE_PUBLISHABLE_KEY:"fixture",
    SUPABASE_URL:"http://127.0.0.1:1", SUPABASE_SERVICE_ROLE_KEY:"fixture",
    ENABLE_COMMERCE_OAUTH:"true",
  };
  const server=spawn(process.execPath,["node_modules/vite/bin/vite.js","dev","--host","127.0.0.1","--port",String(port),"--strictPort"],{env,stdio:"ignore"});
  try {
    let ready=false;
    for (let attempt=0;attempt<100 && server.exitCode===null;attempt++) {
      if (await fetch(base+"/",{signal:AbortSignal.timeout(1000)}).then(r=>r.ok,()=>false)) {ready=true;break;}
      await delay(250);
    }
    assert.ok(ready,"Preview local indisponível");
    const shop="20000000-0000-4000-8000-000000000001";
    for (const authorization of [null,"Bearer fixture-invalid"]) {
      const headers=authorization ? {Authorization:authorization} : {};
      const json={...headers,"Content-Type":"application/json"};
      const checks=[
        ["/api/ai",{method:"POST",headers:json,body:JSON.stringify({op:"state",shop})},403],
        ["/api/media",{method:"POST",headers:{...headers,"Content-Type":"image/png","x-shop":shop,"x-media-area":"logo"},body:new Uint8Array([137,80,78,71])},401],
        ["/api/billing/reconcile",{method:"POST",headers:{...headers,"x-billing-job-token":"fixture-invalid"}},401],
        ["/api/billing/webhook",{method:"POST",headers:{...json,"asaas-access-token":"fixture-invalid"},body:"{}"},401],
      ];
      for (const [path,options,expected] of checks) {
        const response=await fetch(base+path,{...options,signal:AbortSignal.timeout(5000)});
        assert.equal(response.status,expected,path);
        await response.body?.cancel();
      }
    }
  } finally {
    server.kill();
  }
});
