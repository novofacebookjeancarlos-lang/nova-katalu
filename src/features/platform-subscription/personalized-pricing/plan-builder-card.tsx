import {useEffect,useId,useState} from "react";
import {ArrowRight,Check,ShoppingBag,Store} from "lucide-react";
import {formatBillingMoney as money} from "../plan-account";
import {defaultSelection,selectionForMode,type PlanSelection} from "./selection";
import "./plan-builder.css";

type Offer={
 code:string;name:string;mode:string;kind:string;offerId:string|null;
 monthlyUnitCents:number|null;products:number;photosPerProduct:number;
 state:string;
};
const modes=[{type:"catalogo" as const,code:"plan.catalog.base",title:"Catálogo"},
 {type:"loja" as const,code:"plan.storefront.base",title:"Loja virtual"}];

/** Only the SQL-published catalog supplies prices and base plan limits.
 * Miguel may redesign this presentation; it NEVER produces an accepted quote. */
export function PlanBuilderCard({mode="signup",initialSelection=defaultSelection,
 continueHref,restore:_restore=true,fixedType,minimumSelection:_minimum,onConfirm:_legacyCallback,
 busy=false,allowVideo:_allowVideo=true}:{
 mode?:"signup"|"upgrade";initialSelection?:PlanSelection;continueHref?:string;
 restore?:boolean;fixedType?:PlanSelection["tipo"];minimumSelection?:PlanSelection;
 onConfirm?:(selection:PlanSelection)=>void;busy?:boolean;allowVideo?:boolean;
}){
 const id=useId();
 const [selected,setSelected]=useState<PlanSelection["tipo"]>(fixedType??initialSelection.tipo);
 const [offers,setOffers]=useState<Offer[]>([]);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState("");
 useEffect(()=>{
  let live=true;
  void fetch("/api/commercial?view=catalog",{credentials:"same-origin",cache:"no-store"})
   .then(r=>{if(!r.ok)throw Error("CATALOG_UNAVAILABLE");return r.json();})
   .then((r:unknown)=>{
    if(!live)return;
    if(!r||typeof r!=="object"||!("offers" in r)||!Array.isArray(r.offers))
      throw Error("CATALOG_INVALID");
    setOffers(r.offers as Offer[]);
   }).catch(()=>{if(live)setError("Planos indisponíveis para contratação.");})
   .finally(()=>{if(live)setLoading(false);});
  return()=>{live=false;};
 },[]);
 const choice=modes.find(m=>m.type===(fixedType??selected))??modes[0];
 const plan=offers.find(x=>x.code===choice.code);
 const available=!!plan&&plan.state==="available"&&typeof plan.monthlyUnitCents==="number"&&!!plan.offerId;
 const params=new URLSearchParams({plano:choice.type==="loja"?"storefront":"catalog",
  ...(available?{oferta:plan.offerId!}:{})});
 const dest=continueHref?continueHref+(continueHref.includes("?")?"&":"?")+params.toString():null;
 const extras=offers.filter(x=>x.kind==="expansion"||x.kind==="addon"||x.kind==="consumption");
 return <section className="pb-card" aria-labelledby={id+"-title"} data-plan-builder>
  <div className="pb-head">
   <span className="pb-eyebrow">{mode==="upgrade"?"Turbine seu plano":"Planos Katáluu"}</span>
   <h2 id={id+"-title"}>{mode==="upgrade"?"Expanda somente o que precisa":"Escolha o plano base"}</h2>
   <p>A modalidade e os adicionais são contratados numa única assinatura e vencimento.</p>
  </div>
  <div className="pb-layout"><div className="pb-fields">
   <fieldset className="pb-group"><legend>Modalidade</legend><div className="pb-types">
    {modes.map(o=><label className="pb-option" key={o.code}>
     <input type="radio" name={id+"-plan"} checked={choice.type===o.type}
      disabled={busy||loading||(fixedType!==undefined&&o.type!==fixedType)}
      onChange={()=>setSelected(o.type)}/>
     {o.type==="catalogo"?<Store size={22}/>:<ShoppingBag size={22}/>}
     <span>{o.title}</span>
    </label>)}
   </div></fieldset>
   <p className="pb-note">Adicionais de produtos e fotos são independentes. Seus preços só aparecem após publicação pelo Control.</p>
   {extras.length>0&&<ul className="pb-included">
    {extras.map(o=><li key={o.code}>
      <Check size={16} aria-hidden="true"/> {o.name}: {o.state==="available"&&typeof o.monthlyUnitCents==="number"?money(o.monthlyUnitCents)+"/mês":"Preço não configurado"}
    </li>)}
   </ul>}
  </div><aside className="pb-summary" aria-label="Oferta oficial">
   <h3>{choice.title}</h3>
   {loading?<p>Consultando catálogo oficial…</p>:error?<p role="alert">{error}</p>:
    available?<><p className="pb-total" aria-live="polite"><strong>{money(plan.monthlyUnitCents!)}</strong> / mês</p>
      <p>{plan.products} produtos e {plan.photosPerProduct} fotos por produto</p></>:
      <p>Oferta indisponível até a publicação no Control.</p>}
   {dest&&available&&<a className="pb-continue" href={dest}>Continuar para cadastro <ArrowRight size={16}/></a>}
   {mode==="upgrade"&&<p className="pb-note">Ampliações e alterações são cotadas no servidor e passam a valer após confirmação financeira.</p>}
  </aside></div>
 </section>;
}
export function LimitPlanPreview({current}:{current:PlanSelection;kind:"products"|"photos"}){
 return <PlanBuilderCard mode="upgrade" initialSelection={selectionForMode(current.tipo)} restore={false}/>;
}
