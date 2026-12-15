import {useState,type FormEvent} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {ArrowRight,CheckCircle2,Store,ShoppingBag} from "lucide-react";
import {BrandLink} from "../../components/brand-link";
import {ActionButton} from "../../ui/vitrina/primitives";
import {requestLifetimePlan,commercialError} from "../commercial-ui/client";

export function LifetimePlan({db,name}:{db:SupabaseClient;name:string}){
 const [mode,setMode]=useState<"catalog"|"storefront"|null>(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState("");
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();if(!mode||busy)return;
  setBusy(true);setError("");
  try{
   const result=await requestLifetimePlan(db,mode);
   if(result.status!=="pending"||result.mode!==mode||result.required)throw Error("LIFETIME_SELECTION_UNCONFIRMED");
   window.location.replace("/painel");
  }catch(cause){setError(commercialError(cause));}finally{setBusy(false);}
 }
 return <main className="ka-auth" data-admin-appearance="tailadmin">
  <aside className="access-rail" aria-label="Apresentação da plataforma">
   <BrandLink href="/" className="access-brand" tone="dark"/>
   <div className="access-rail-content"><p>Escolha como você quer vender.</p><div className="access-graphic" aria-hidden="true"><div className="access-window"><img src="/landing/colecoes.webp" alt="" width={960} height={600}/></div><div className="access-device"><img src="/landing/product-mobile.webp" alt="" width={320} height={738}/></div></div></div>
   <a className="access-home" href="/">Voltar ao site</a>
  </aside>
  <section className="access-main"><nav className="access-nav" aria-label="Navegação"><BrandLink href="/" className="access-brand access-mobile-brand"/><span>{name||"Sua loja"}</span></nav>
   <div className="access-content onboarding-first">
    <div className="onboarding-first-steps" aria-label="Etapas"><span><CheckCircle2 size={15}/> Conta criada</span><span><CheckCircle2 size={15}/> Sua marca</span><span aria-current="step">Plano</span></div>
    <header className="access-heading"><h1>Escolha seu plano vitalício</h1><p>Selecione o tipo de loja. A liberação será feita pela equipe da Katálu, sem mensalidade ou teste grátis.</p></header>
    <form className="access-fields" onSubmit={submit} aria-busy={busy}>
     <fieldset className="lifetime-options"><legend>Modalidade</legend>
      <label className="lifetime-choice"><input type="radio" name="mode" value="catalog" checked={mode==="catalog"} onChange={()=>setMode("catalog")} required disabled={busy}/><Store size={22} aria-hidden="true"/><span><strong>Catálogo vitalício</strong><small>Apresente produtos e receba pedidos pelo WhatsApp.</small></span></label>
      <label className="lifetime-choice"><input type="radio" name="mode" value="storefront" checked={mode==="storefront"} onChange={()=>setMode("storefront")} required disabled={busy}/><ShoppingBag size={22} aria-hidden="true"/><span><strong>Loja virtual vitalícia</strong><small>Venda online com carrinho e checkout.</small></span></label>
     </fieldset>
     <p className="access-feedback">Seu painel ficará bloqueado até a aprovação manual.</p>
     {error&&<p role="alert" className="access-feedback" data-error="true">{error}</p>}
     <ActionButton type="submit" busy={busy} disabled={!mode||busy}>Continuar <ArrowRight size={16} aria-hidden="true"/></ActionButton>
    </form>
   </div>
  </section>
 </main>;
}
