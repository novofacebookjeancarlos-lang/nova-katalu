import { BulkShippingEditor } from "./bulk-shipping-editor";
import { readBulkProductCandidates, type BulkProductCandidate } from "../../components/merchant/product-list-read";
import { MerchantDeliveryMode } from "./merchant-delivery-mode";
import type { DeliveryMode } from "./delivery-mode-client";
import { useActionNotification, postalCodeError } from "../../ui/vitrina/action-feedback";
import { Package, Search, MapPin, Ruler, ArrowUpRight } from "lucide-react";
import { WorkspaceDrawer } from "../../ui/vitrina/workspace-drawer";
import { RippleButton } from "../../ui/vitrina/motion/ripple-button";
import { MotionSwitch } from "../../ui/vitrina/motion/switch";
import "../../ui/vitrina/workspace-list.css";
import "./merchant-shipping.css";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Catalog, Theme } from "../../lib/catalog";

type Dimensions={product_id:string;width_cm:string;height_cm:string;length_cm:string;weight_kg:string};
function numeric(value:unknown):string{return value==null?"":String(value);}
function validDimension(value:string,min:number,max:number){
  if(!value.trim())return null;
  const number=Number(value.replace(",","."));
  return Number.isFinite(number) && number>=min && number<=max ? number : null;
}

export function MerchantShipping({db,catalog,update}:{
  db:SupabaseClient;catalog:Catalog;update:(theme:Partial<Theme>)=>void;
}){
  const notify=useActionNotification();
  const [savedMode,setSavedMode]=useState<DeliveryMode|null|undefined>(undefined);
  const [originError,setOriginError]=useState("");
  const [dimensionErrors,setDimensionErrors]=useState<Partial<Record<keyof Omit<Dimensions,"product_id">,string>>>({});
  const [search,setSearch]=useState("");
  const [selected,setSelected]=useState<string>();
  const [loading,setLoading]=useState(true);
  const [loadError,setLoadError]=useState(false);
  const [origin,setOrigin]=useState(catalog.theme.settings?.originPostalCode ?? "");
  const [pickup,setPickup]=useState(catalog.theme.settings?.allowPickup===true);
  const savedShipping=useRef({originPostalCode:catalog.theme.settings?.originPostalCode??"",
    allowPickup:catalog.theme.settings?.allowPickup===true});
  const [dimensions,setDimensions]=useState<Record<string,Dimensions>>({});
  const [shippingProducts,setShippingProducts]=useState<BulkProductCandidate[]>([]);
  const [bulkOpen,setBulkOpen]=useState(false);
  const [revision,setRevision]=useState(0);
  const [busy,setBusy]=useState(false);
  const [checking,setChecking]=useState(false);
  const [readiness,setReadiness]=useState<{
    enabled:boolean;deliveryReady:boolean;readyToSell:boolean;blockers:string[];notices:string[];
    providerChecks:Array<{provider:"mercadopago"|"melhorenvio";state:string;message:string}>;
  }|null>(null);
  const [readinessError,setReadinessError]=useState("");
  const [message,setMessage]=useState("");
  const [failed,setFailed]=useState(false);
  useEffect(()=>{
    const controller=new AbortController();
    setLoading(true);setLoadError(false);
    async function readDimensions(){
      const rows:Dimensions[]=[];
      for(let offset=0;;offset+=250){
        const {data,error}=await db.from("storefront_shipping_products").select("product_id,width_cm,height_cm,length_cm,weight_kg")
          .eq("store_id",catalog.id).order("product_id").range(offset,offset+249).abortSignal(controller.signal);
        if(error)throw error;
        const page=(data??[]).map(row=>({product_id:row.product_id,width_cm:numeric(row.width_cm),height_cm:numeric(row.height_cm),length_cm:numeric(row.length_cm),weight_kg:numeric(row.weight_kg)}));
        rows.push(...page);
        if(page.length<250)return rows;
      }
    }
    void Promise.all([readBulkProductCandidates(db,catalog.id,"",controller.signal),readDimensions()]).then(([products,rows])=>{
      if(controller.signal.aborted)return;
      setShippingProducts(products);setDimensions(Object.fromEntries(rows.map(row=>[row.product_id,row])));setLoading(false);
    }).catch(()=>{if(controller.signal.aborted)return;setLoading(false);setLoadError(true);});
    return ()=>controller.abort();
  },[db,catalog.id,revision]);

  async function checkReadiness(){
    if(checking||busy)return;
    setChecking(true);setReadinessError("");setReadiness(null);
    try{
      const {data:{session},error}=await db.auth.getSession();
      if(error||!session)throw new Error("Entre novamente na sua conta.");
      const response=await fetch("/api/storefront/readiness?storeId="+encodeURIComponent(catalog.id),{
        headers:{Authorization:"Bearer "+session.access_token},
        cache:"no-store",
      });
      const payload=await response.json() as {
        enabled?:boolean;deliveryReady?:boolean;readyToSell?:boolean;
        providerChecks?:Array<{provider:"mercadopago"|"melhorenvio";state:string;message:string}>;
        blockers?:string[];notices?:string[];
        message?:string;
      };
      if(!response.ok||typeof payload.enabled!=="boolean"||
          !Array.isArray(payload.blockers)||!Array.isArray(payload.notices))
        throw new Error(payload.message??"Não foi possível verificar sua loja.");
      setReadiness({
        enabled:payload.enabled,deliveryReady:payload.deliveryReady===true,
        readyToSell:payload.readyToSell===true,
        providerChecks:payload.providerChecks??[],
        blockers:payload.blockers,notices:payload.notices,
      });
    }catch(error){
      setReadinessError(error instanceof Error?error.message:"Não foi possível conferir o checkout.");
    }finally{setChecking(false);}
  }

  async function saveSettings(event:FormEvent<HTMLFormElement>){
    event.preventDefault();if(busy)return;
    const normalized=origin.replace(/\D/g,"");
    const validation=postalCodeError(normalized,!pickup);
    setOriginError(validation);
    if(validation){notify("error",validation);return;}
    setBusy(true);setReadiness(null);
    try{
      // Atomic RPC touches only originPostalCode/allowPickup under a store-row lock.
      // It updates published.settings only for a shop that is already published;
      // unrelated draft banners/themes are NEVER published by this operation.
      const {data,error}=await db.rpc("save_store_shipping_settings_cas",{
        shop:catalog.id,origin_postal_code:normalized,allow_pickup:pickup,
        p_expected_origin:savedShipping.current.originPostalCode,
        p_expected_pickup:savedShipping.current.allowPickup,
      });
      if(error)throw error;
      const saved=data as {originPostalCode?:unknown;allowPickup?:unknown;active?:unknown}|null;
      if(error||!saved||saved.originPostalCode!==normalized||saved.allowPickup!==pickup
         ||typeof saved.active!=="boolean")
        throw new Error("Não foi possível confirmar a configuração salva.");
      savedShipping.current={originPostalCode:normalized,allowPickup:pickup};
      if(saved.active){
        // No full draft publish: local preview only receives updated operational keys.
        update({settings:{...catalog.theme.settings,
          originPostalCode:normalized,allowPickup:pickup}});
        notify("success","Entrega e retirada salvas e ativadas na loja.");
      }else{
        notify("success","Entrega e retirada salvas. A loja ainda precisa ser publicada.");
      }
    }catch(error){
      const conflict=error instanceof Error&&error.message.includes("STORE_CONCURRENT_EDIT");
      notify("error",conflict?
        "Outra aba alterou o frete. Suas informações continuam na tela; confira e atualize antes de salvar novamente.":
        "Não foi possível confirmar o salvamento. Verifique a sessão e tente novamente.");
    }finally{setBusy(false);}
  }

  function updateDimension(productId:string,field:keyof Omit<Dimensions,"product_id">,value:string){
    setDimensions(current=>({
      ...current,[productId]:{
        ...(current[productId] ?? {product_id:productId,width_cm:"",height_cm:"",length_cm:"",weight_kg:""}),
        [field]:value,
      },
    }));
  }
  async function saveProduct(event:FormEvent<HTMLFormElement>,productId:string){
    event.preventDefault();if(busy)return;
    const spec=dimensions[productId];if(!spec){setDimensionErrors({width_cm:"Informe a largura em centímetros.",height_cm:"Informe a altura em centímetros.",length_cm:"Informe o comprimento em centímetros.",weight_kg:"Informe o peso em quilogramas."});notify("error","Preencha todas as medidas do produto.");return;}
    const width_cm=validDimension(spec.width_cm,1,1000);
    const height_cm=validDimension(spec.height_cm,1,1000);
    const length_cm=validDimension(spec.length_cm,1,1000);
    const weight_kg=validDimension(spec.weight_kg,0.001,1000);
    if(width_cm===null || height_cm===null || length_cm===null || weight_kg===null){
      setDimensionErrors({width_cm:width_cm===null?"Informe uma largura de 1 a 1000 cm.":undefined,height_cm:height_cm===null?"Informe uma altura de 1 a 1000 cm.":undefined,length_cm:length_cm===null?"Informe um comprimento de 1 a 1000 cm.":undefined,weight_kg:weight_kg===null?"Informe um peso de 0,001 a 1000 kg.":undefined});notify("error","Corrija as medidas destacadas antes de salvar.");return;
    }
    setBusy(true);setMessage("");setFailed(false);
    try {
      const {data:saved,error}=await db.from("storefront_shipping_products").upsert({
        store_id:catalog.id,product_id:productId,width_cm,height_cm,length_cm,weight_kg,
      },{onConflict:"store_id,product_id"})
      .select("width_cm,height_cm,length_cm,weight_kg").single();
      if(error||!saved||Number(saved.width_cm)!==width_cm||
         Number(saved.height_cm)!==height_cm||
         Number(saved.length_cm)!==length_cm||
         Number(saved.weight_kg)!==weight_kg)throw new Error("Confirmação de medidas divergente.");
      notify("success","Medidas confirmadas e salvas para cálculo de frete.");
      setSelected(undefined);
    }catch{notify("error","Não foi possível confirmar o salvamento das medidas. Tente novamente.");}
    finally{setBusy(false);}
  }
  const products=shippingProducts.filter(p=>p.name.toLocaleLowerCase("pt-BR").includes(search.trim().toLocaleLowerCase("pt-BR")));
  const product=shippingProducts.find(p=>p.id===selected);
  const spec=product?dimensions[product.id]:undefined;
  return <div className="merchant-shipping">
    <MerchantDeliveryMode db={db} shop={catalog.id} onSavedMode={setSavedMode} />
    {savedMode==="whatsapp"?<section className="shipping-surface"><h3>Pedidos pelo WhatsApp</h3><p>Configure os meios de pagamento e as opções de recebimento em Loja Virtual → Configurações. Nenhuma integração de pagamento ou frete é necessária.</p></section>:savedMode!==undefined&&<>
    <section className="shipping-surface" aria-label="Verificar checkout">
      <h3>Disponibilidade do checkout</h3>
      <p>Confira o que falta para receber pedidos. A verificação é apenas de leitura e não cria cobranças.</p>
      <button type="button" className="vt-secondary" disabled={busy||checking} onClick={()=>void checkReadiness()}>
        {checking?"Verificando…":"Verificar minha loja"}
      </button>
      {readinessError&&<p role="alert" className="shipping-feedback" data-error="true">{readinessError}</p>}
      {readiness&&<div role="status" className="shipping-readiness">
        <strong>{readiness.readyToSell?"Conexões verificadas e checkout habilitado. Valide uma compra simulada antes de vender.":"Configurações pendentes ou provedor não verificado."}</strong>
        {readiness.providerChecks.map(check=><p key={check.provider}>
          {check.provider==="mercadopago"?"Mercado Pago":"Melhor Envio"}: {check.message}
        </p>)}
        {readiness.blockers.map((item,index)=><p key={"blocker-"+index}>{item}</p>)}
        {readiness.notices.map((item,index)=><p key={"notice-"+index}>{item}</p>)}
      </div>}
    </section>
    <form className="shipping-surface shipping-origin" onSubmit={event=>void saveSettings(event)} aria-busy={busy}>
      <h3><MapPin size={17}/> Origem dos pedidos</h3>
      <label>CEP de onde os pedidos serão enviados<input type="text" inputMode="numeric" maxLength={9} value={origin} aria-invalid={Boolean(originError)} aria-describedby={originError?"shipping-origin-error":undefined} onChange={event=>{setOrigin(event.target.value.replace(/\D/g,"").slice(0,8));setOriginError("");}} autoComplete="postal-code" disabled={busy}/>{originError&&<small id="shipping-origin-error" className="kt-field-error">{originError}</small>}</label>
      {!origin&&<p className="shipping-feedback" role="status">Sem CEP de origem, o Melhor Envio não calcula frete. Informe os 8 números do CEP de onde os pedidos realmente serão enviados.</p>}
      <MotionSwitch checked={pickup} disabled={busy} onChange={value=>{setPickup(value);setOriginError("");}}><span><strong>Retirada na loja</strong><small>Permitir retirada diretamente na loja</small></span></MotionSwitch>
      <p className="shipping-feedback" role="status">
        Em uma loja já publicada, as opções de entrega entram em vigor ao salvar, sem publicar temas ou banners pendentes.
      </p>
      <footer>
        <RippleButton type="submit" disabled={busy}>{busy?"Salvando…":"Salvar opções de entrega"}</RippleButton>
      </footer>
    </form>
    </>}
    <section className="shipping-surface">
      <div className="shipping-list-head"><div><h3><Ruler size={17}/> Peso e dimensões dos produtos</h3><p>Edite individualmente ou aplique as mesmas medidas a todos os produtos de uma categoria.</p></div><span>{shippingProducts.length} produtos</span></div>
      <button type="button" className="vt-primary" disabled={busy||bulkOpen} onClick={()=>setBulkOpen(true)}>Aplicar peso e dimensões em massa</button>
      <label className="shipping-search"><Search size={17}/><input aria-label="Buscar produto para configurar frete" type="search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Buscar produto"/></label>
      {loading?<div className="products-skeleton" role="status" aria-label="Carregando dimensões"><span/><span/><span/></div>:loadError?<p role="alert">Não foi possível consultar os produtos e as medidas. <button type="button" className="vt-secondary" onClick={()=>setRevision(r=>r+1)}>Tentar novamente</button></p>:products.length?<div className="shipping-products">
      {products.map(p=>{const item=dimensions[p.id];return <button className="shipping-product" type="button" disabled={busy} key={p.id} onClick={()=>{setSelected(p.id);setMessage("");setDimensionErrors({});}}><span className="shipping-product-photo">{p.photos[0]?<img src={p.photos[0]} alt=""/>:<Package size={21}/>}</span><span><strong>{p.name}</strong><small>{item&&item.width_cm&&item.height_cm&&item.length_cm&&item.weight_kg?item.width_cm+" × "+item.height_cm+" × "+item.length_cm+" cm · "+item.weight_kg+" kg":"Medidas não informadas"}</small></span><ArrowUpRight size={17}/></button>})}</div>:<div className="products-empty"><Package size={22}/><p>{shippingProducts.length?"Nenhum produto encontrado.":"Cadastre produtos para configurar o frete."}</p></div>}
    </section>
    {message&&<p className="shipping-feedback" role={failed?"alert":"status"} data-error={failed}>{message}</p>}
    {product&&<WorkspaceDrawer title="Medidas do produto" description={product.name} busy={busy} onClose={()=>setSelected(undefined)}><form noValidate onSubmit={event=>void saveProduct(event,product.id)} aria-busy={busy}>
      <div className="form-grid">{([["width_cm","Largura (cm)"],["height_cm","Altura (cm)"],["length_cm","Comprimento (cm)"],["weight_kg","Peso (kg)"]] as const).map(([key,label])=><label key={key}>{label}<input type="number" min={key==="weight_kg"?"0.001":"1"} max="1000" step={key==="weight_kg"?"0.001":"0.01"} required value={spec?.[key]??""} aria-invalid={Boolean(dimensionErrors[key])} aria-describedby={dimensionErrors[key]?"shipping-dimension-"+key:undefined} onChange={e=>{updateDimension(product.id,key,e.target.value);setDimensionErrors(previous=>({...previous,[key]:undefined}));}} disabled={busy}/>{dimensionErrors[key]&&<small id={"shipping-dimension-"+key} className="kt-field-error">{dimensionErrors[key]}</small>}</label>)}</div>
      {message&&<p role={failed?"alert":"status"}>{message}</p>}
      <footer><button className="vt-secondary" type="button" disabled={busy} onClick={()=>setSelected(undefined)}>Voltar</button><RippleButton type="submit" disabled={busy}>{busy?"Salvando…":"Salvar medidas"}</RippleButton></footer></form></WorkspaceDrawer>}
    {bulkOpen&&<BulkShippingEditor db={db} shop={catalog.id} close={()=>setBulkOpen(false)} onSaved={(ids,values)=>{setDimensions(current=>({...current,...Object.fromEntries(ids.map(id=>[id,{product_id:id,width_cm:String(values.width_cm),height_cm:String(values.height_cm),length_cm:String(values.length_cm),weight_kg:String(values.weight_kg)}]))}));setBulkOpen(false);setRevision(r=>r+1);notify("success",ids.length+" produto(s) com peso e dimensões atualizados.");}}/>}
  </div>;
}
