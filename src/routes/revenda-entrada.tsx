import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { browserDb } from "../lib/supabase";

export const Route = createFileRoute("/revenda-entrada")({
  ssr:false,
  head:()=>({meta:[{name:"robots",content:"noindex, nofollow"}]}),
  component:ResaleEntry,
});

function ResaleEntry() {
  const started=useRef(false);
  const [error,setError]=useState(false);
  useEffect(()=>{
    if (started.current) return;
    started.current=true;
    const token=window.location.hash.slice(1);
    window.history.replaceState(null,"",window.location.pathname);
    const db=browserDb();
    if (!db||!/^[a-zA-Z0-9_-]{20,256}$/.test(token)) { setError(true);return; }
    void db.auth.verifyOtp({type:"magiclink",token_hash:token}).then(result=>{
      if (result.error||!result.data.session) setError(true);
      else window.location.replace("/painel");
    },()=>setError(true));
  },[]);
  return <main className="shell">
    <h1>{error?"Entre com a conta da loja":"Abrindo seu painel"}</h1>
    {error&&<a href="/acesso">Ir para o login</a>}
  </main>;
}
