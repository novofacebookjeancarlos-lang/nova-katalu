import { useEffect, useState, type FormEvent } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Catalog, Theme } from "../../lib/catalog";

type Dimensions={product_id:string;width_cm:string;height_cm:string;length_cm:string;weight_kg:string};
function numeric(value:unknown):string{return value==null?"":String(value);}
function validDimension(value:string,min:number,max:number){
  const number=Number(value.replace(",","."));
  return Number.isFinite(number) && number>=min && number<=max ? number : null;
}

export function MerchantShipping({db,catalog,update}:{
  db:SupabaseClient;catalog:Catalog;update:(theme:Partial<Theme>)=>void;
}){
  const [origin,setOrigin]=useState(catalog.theme.settings?.originPostalCode ?? "");
  const [pickup,setPickup]=useState(catalog.theme.settings?.allowPickup===true);
  const [dimensions,setDimensions]=useState<Record<string,Dimensions>>({});
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [failed,setFailed]=useState(false);
  useEffect(()=>{
    let mounted=true;
    void db.from("storefront_shipping_products")
      .select("product_id,width_cm,height_cm,length_cm,weight_kg")
      .eq("store_id",catalog.id).then(({data,error})=>{
        if(!mounted)return;
        if(error){setFailed(true);setMessage("Não foi possível carregar as medidas.");return;}
        setDimensions(Object.fromEntries((data??[]).map(row=>[row.product_id,{
          product_id:row.product_id,width_cm:numeric(row.width_cm),
          height_cm:numeric(row.height_cm),length_cm:numeric(row.length_cm),
          weight_kg:numeric(row.weight_kg),
        }])));
      });
    return ()=>{mounted=false;};
  },[db,catalog.id]);

  async function saveSettings(event:FormEvent<HTMLFormElement>){
    event.preventDefault();if(busy)return;
    const normalized=origin.replace(/\D/g,"");
    if((normalized && normalized.length!==8) || (!pickup && !normalized)){
      setFailed(true);setMessage("Informe o CEP de origem ou habilite a retirada na loja.");return;
    }
    setBusy(true);setMessage("");setFailed(false);
    try{
      const theme:Theme={...catalog.theme,settings:{
        ...catalog.theme.settings,originPostalCode:normalized,allowPickup:pickup,
      }};
      const {error:saveError}=await db.from("stores")
        .update({draft:theme}).eq("id",catalog.id);
      if(saveError)throw saveError;
      const {error:publishError}=await db.rpc("publish_store",{shop:catalog.id});
      if(publishError)throw publishError;
      update({settings:theme.settings});
      setMessage("Retirada e CEP de origem publicados na loja.");
    }catch{
      setFailed(true);setMessage("Não foi possível atualizar sua entrega. Confira o plano e tente novamente.");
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
    const spec=dimensions[productId];if(!spec)return;
    const width_cm=validDimension(spec.width_cm,1,1000);
    const height_cm=validDimension(spec.height_cm,1,1000);
    const length_cm=validDimension(spec.length_cm,1,1000);
    const weight_kg=validDimension(spec.weight_kg,0.001,1000);
    if(width_cm===null || height_cm===null || length_cm===null || weight_kg===null){
      setFailed(true);setMessage("Informe todas as medidas válidas deste produto.");return;
    }
    setBusy(true);setMessage("");setFailed(false);
    const {error}=await db.from("storefront_shipping_products").upsert({
      store_id:catalog.id,product_id:productId,width_cm,height_cm,length_cm,weight_kg,
    },{onConflict:"store_id,product_id"});
    if(error){setFailed(true);setMessage("Não foi possível salvar as medidas.");}
    else setMessage("Medidas do produto salvas para cálculo de frete.");
    setBusy(false);
  }
  return <div className="merchant-shipping" aria-labelledby="merchant-shipping-title">
    <h2 id="merchant-shipping-title">Frete e retirada</h2>
    <p>As medidas alimentam a cotação do Melhor Envio. Os clientes só podem pagar quando as integrações estiverem homologadas.</p>
    <form onSubmit={event=>void saveSettings(event)} className="card">
      <h3>Origem da loja</h3>
      <label>CEP de onde os pedidos serão enviados
        <input type="text" inputMode="numeric" maxLength={8} value={origin}
          onChange={event=>setOrigin(event.target.value.replace(/\D/g,"").slice(0,8))}
          autoComplete="postal-code" placeholder="00000000" disabled={busy}/>
      </label>
      <label><input type="checkbox" checked={pickup} disabled={busy}
        onChange={event=>setPickup(event.target.checked)}/> Permitir retirada diretamente na loja</label>
      <button type="submit" disabled={busy}>{busy?"Salvando…":"Salvar opções de entrega"}</button>
    </form>
    <h3>Dimensões dos produtos publicados</h3>
    {catalog.products.length===0?<p>Publique produtos para configurar o frete.</p>:
      catalog.products.map(product=>{
        const spec=dimensions[product.id] ?? {width_cm:"",height_cm:"",length_cm:"",weight_kg:""};
        return <form key={product.id} className="card" onSubmit={event=>void saveProduct(event,product.id)}>
          <strong>{product.name}</strong>
          <div className="form-grid">
            {([
              ["width_cm","Largura (cm)"],["height_cm","Altura (cm)"],
              ["length_cm","Comprimento (cm)"],["weight_kg","Peso (kg)"],
            ] as const).map(([key,label])=><label key={key}>{label}
              <input type="number" min={key==="weight_kg"?"0.001":"1"} max="1000"
                step={key==="weight_kg"?"0.001":"0.01"} required value={spec[key]}
                onChange={event=>updateDimension(product.id,key,event.target.value)} disabled={busy}/>
            </label>)}
          </div>
          <button type="submit" disabled={busy}>Salvar medidas</button>
        </form>;
      })}
    {message && <p role={failed?"alert":"status"}>{message}</p>}
  </div>;
}
