import { useEffect, useState, type FormEvent } from "react";
import { Navigate } from "@tanstack/react-router";
import {motion,useReducedMotion} from "motion/react";
import {RippleButton} from "../../ui/vitrina/motion/ripple-button";
import {LoadingState} from "../../ui/vitrina/dashboard";
import { ArrowRight, Store, Globe, CheckCircle2, LoaderCircle } from "lucide-react";
import { useSession } from "../../lib/session";
import { normalizeStoreSlug, publicStoreDomain, provisionalStoreSlug, validChosenStoreSlug } from "../../lib/host-routing";
import { LifetimePlan } from "./lifetime-plan";
import { saveStoreIdentity,commercialError,getLifetimeSelection,type LifetimeSelection } from "../commercial-ui/client";
import { BrandLink } from "../../components/brand-link";
import "../auth/access.css";
import "./lifetime-plan.css";

export function FirstCatalog() {
 const reduce=useReducedMotion();
 const {db,session}=useSession();
 const [ready,setReady]=useState(false),[existing,setExisting]=useState(false),[published,setPublished]=useState(false);
 const [name,setName]=useState(""),[address,setAddress]=useState<string|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const [selection,setSelection]=useState<LifetimeSelection>();
 const slug=address??normalizeStoreSlug(name);
 useEffect(()=>{
  if(!db||!session)return;
  let current=true;
  void db.from("stores").select("id,slug,draft,published").eq("owner_id",session.user.id).limit(1).maybeSingle().then(async ({data,error:lookupError})=>{
   if(!current)return;
   if(lookupError){setError("Não foi possível verificar sua loja. Atualize a página.");return;}
   if(data){
    const identified=!provisionalStoreSlug(data.slug,session.user.id);
    if(identified){
     try{const next=await getLifetimeSelection(db);if(!current)return;setSelection(next);}
     catch{if(current)setError("Não foi possível verificar a seleção do plano. Atualize a página.");return;}
    }
    setExisting(identified);
    setPublished(data.published!=null);
    if(typeof data.draft?.name==="string")setName(data.draft.name);
   }
   setReady(true);
  });
  return()=>{current=false;};
 },[db,session]);
 async function save(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(!db||!session||busy||!ready||existing||name.trim().length<2||!validChosenStoreSlug(slug))return;
  setBusy(true);setError("");
  try{await saveStoreIdentity(db,name.trim(),slug);window.location.reload();}
  catch(cause){setError(commercialError(cause));}finally{setBusy(false);}
 }
 if(!db)return <main className="ka-auth" data-admin-appearance="tailadmin"><p role="alert">Banco indisponível.</p></main>;
 if(session===undefined||(session&&!ready&&!error))return <main className="ka-auth onboarding-loading" data-admin-appearance="tailadmin"><LoadingState label="Preparando seu cadastro"/></main>;
 if(!session)return <Navigate to="/acesso" search={{modo:"entrar"}} replace/>;
 if(existing&&selection&&!selection.required)return <Navigate to="/painel" replace/>;
 if(existing&&selection?.required)return <LifetimePlan db={db} name={name}/>;
 return <main className="ka-auth" data-admin-appearance="tailadmin">
 <aside className="access-rail" aria-label="Apresentação da plataforma"><BrandLink href="/" className="access-brand" tone="dark"/><div className="access-rail-content"><p>Sua loja começa com a sua marca.</p><div className="access-graphic" aria-hidden="true"><div className="access-window"><img src="/landing/colecoes.webp" alt="" width={960} height={600}/></div><div className="access-device"><img src="/landing/product-mobile.webp" alt="" width={320} height={738}/></div></div></div><a className="access-home" href="/">Voltar ao site</a></aside>
 <section className="access-main"><nav className="access-nav" aria-label="Navegação"><BrandLink href="/" className="access-brand access-mobile-brand"/><span>Sua loja</span></nav>
 <motion.div className="access-content onboarding-first" initial={reduce?false:{y:15}} animate={{y:0}} transition={{duration:reduce?0:.4}}>
 <div className="onboarding-first-steps" aria-label="Primeiro cadastro"><span><CheckCircle2 size={15}/> Conta criada</span><span aria-current="step"><Store size={15}/> Sua marca</span></div>
 <header className="access-heading"><span className="access-symbol"><Store aria-hidden="true"/></span><h1>Qual é o nome da sua loja?</h1><p>Escolha o nome da sua marca e o endereço que seus clientes vão acessar.</p></header>
 <form className="access-fields" onSubmit={save}>
 <label>Nome da loja<input autoComplete="organization" required minLength={2} maxLength={100} value={name} onChange={e=>setName(e.target.value)} placeholder="Ex.: Bella Moda" disabled={busy||!ready}/></label>
 <label>Endereço da loja<input required minLength={3} maxLength={32} value={slug} onChange={e=>setAddress(normalizeStoreSlug(e.target.value))} placeholder="bellamoda" disabled={busy||!ready} autoCapitalize="none" spellCheck={false}/></label>
 <div className="onboarding-address"><Globe size={20} aria-hidden="true"/><div><small>Seu link</small><strong>{slug||"sualoja"}.{publicStoreDomain}</strong><small>{slug&&!validChosenStoreSlug(slug)?"Escolha um endereço válido e não reservado.":"A disponibilidade será confirmada ao continuar."}</small></div></div>
 {published&&<p className="access-feedback">Sua vitrine já foi publicada com um endereço provisório. Ao salvar, o link antigo será substituído pelo endereço escolhido. Seus produtos e configurações serão preservados.</p>}
 {error&&<p role="alert" className="access-feedback" data-error="true">{error}</p>}
 <RippleButton className="access-submit" type="submit" disabled={busy||!ready||name.trim().length<2||!validChosenStoreSlug(slug)}>{busy?<><LoaderCircle size={17} className="access-spinner"/> Salvando…</>:<>Salvar e continuar <ArrowRight size={17} aria-hidden="true"/></>}</RippleButton>
 </form></motion.div></section></main>;
}
