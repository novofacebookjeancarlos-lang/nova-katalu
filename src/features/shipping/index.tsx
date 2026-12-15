import {useState,type FormEvent} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {money} from "../../lib/brand";
import {privatePrintUrl} from "./contracts";
type Shipment={status:string;pendingAction:string|null;priceCents:number|null;tracking:string|null;providerStatus:string|null};
type DeliveryAddress={street:string;number:string;complement?:string;district:string;city:string;state:string;postalCode:string};
type ResponseData={shipment?:Shipment|null;eligible?:boolean;kind?:string;quotedPriceCents?:number;deliveryAddress?:DeliveryAddress;message?:string;printUrl?:string};
const labels:Record<string,string>={creating:"Criação em conferência",cart:"No carrinho",paid:"Frete pago",generated:"Etiqueta gerada",posted:"Postado",delivered:"Entregue",cancelled:"Cancelado",review:"Em revisão"};
const fields=[["name","Nome ou razão social",120],["email","E-mail",254],["phone","Telefone",13],["company_document","CNPJ (14 números)",14],["state_register","Inscrição estadual",24],["address","Rua",160],["number","Número",20],["district","Bairro",100],["city","Cidade",100],["postal_code","CEP (8 números)",8],["state_abbr","UF",2],["complement","Complemento",120]] as const;
export function OrderShipment({db,shop,orderId}:{db:SupabaseClient;shop:string;orderId:string}){
 const [data,setData]=useState<ResponseData>();const [busy,setBusy]=useState(false);const [error,setError]=useState("");const [printUrl,setPrintUrl]=useState("");
 async function act(action:string,extra:object={}){
  if(busy)return;setBusy(true);setError("");setPrintUrl("");
  try{
   const {data:{session}}=await db.auth.getSession();if(!session)throw new Error("Entre novamente.");
   const response=await fetch("/api/storefront/shipment",{method:"POST",headers:{Authorization:"Bearer "+session.access_token,"Content-Type":"application/json"},body:JSON.stringify({action,shop,orderId,...extra})});
   const payload=await response.json() as ResponseData;
   if(!response.ok){setError(typeof payload.message==="string"?payload.message:"Envio indisponível. Atualize a situação.");return;}
   setData(previous=>({...previous,...payload}));
   if(payload.printUrl)setPrintUrl(privatePrintUrl(payload.printUrl));
  }catch{setError("Não foi possível consultar o envio. Tente atualizar.");}finally{setBusy(false);}
 }
 function create(event:FormEvent<HTMLFormElement>){
  event.preventDefault();const values=new FormData(event.currentTarget);
  const sender=Object.fromEntries(fields.map(([key])=>[key,String(values.get(key)??"").trim()]));
  void act("create",{sender,recipientDocument:String(values.get("recipientDocument")??"").trim(),invoiceKey:String(values.get("invoiceKey")??"").trim()});
 }
 const row=data?.shipment;
 const delivery=data?.deliveryAddress;
 return <section className="order-detail-block" aria-label="Entrega do pedido"><h3>Entrega do pedido</h3>
  <button type="button" className="order-secondary" disabled={busy} onClick={()=>void act("status")}>{busy?"Consultando…":"Consultar envio"}</button>
  {error&&<p role="alert" className="order-error">{error}</p>}
  {data?.kind==="pickup"&&<p>Retirada na loja. Não precisa de etiqueta.</p>}
  {data?.kind==="manual_delivery"&&<><p>Entrega a combinar. Combine valor e prazo com o cliente.</p>{delivery&&<address>{delivery.street}, {delivery.number}{delivery.complement?` · ${delivery.complement}`:""} · {delivery.district}, {delivery.city} – {delivery.state} · CEP {delivery.postalCode}</address>}</>}
  {data?.kind==="melhorenvio"&&<p>Frete informado no pedido: {money(data.quotedPriceCents??0)}</p>}
  {data?.eligible&&!row&&<details><summary>Preparar etiqueta com nota fiscal</summary><form onSubmit={create} className="ops-form">
   <p>Informe o remetente e os dados fiscais reais. Os valores declarados consideram o desconto do pedido. O envio será adicionado ao carrinho do Melhor Envio, sem comprar automaticamente.</p>
   {fields.map(([key,label,max])=><label key={key}>{label}<input name={key} required={key!=="complement"} maxLength={max} type={key==="email"?"email":"text"} pattern={key==="company_document"?"[0-9]{14}":key==="postal_code"?"[0-9]{8}":key==="state_abbr"?"[A-Z]{2}":undefined} disabled={busy}/></label>)}
   <label>CPF ou CNPJ do destinatário<input name="recipientDocument" required pattern="[0-9]{11}|[0-9]{14}" maxLength={14} disabled={busy}/></label><label>Chave da NF-e (44 números)<input name="invoiceKey" required pattern="[0-9]{44}" maxLength={44} disabled={busy}/></label>
   <label><input type="checkbox" required/> Conferi os produtos, os valores líquidos e a chave da nota fiscal.</label><button type="submit" disabled={busy}>Adicionar frete ao carrinho</button>
  </form></details>}
  {row&&<><p><strong>{labels[row.status]??"Em conferência"}</strong>{row.pendingAction&&" · Operação em confirmação"}</p>{row.priceCents!==null&&<p>Valor da etiqueta: {money(row.priceCents)}</p>}{row.tracking&&<p>Rastreio: {row.tracking}</p>}
   <div className="vt-actions"><button type="button" className="order-secondary" disabled={busy} onClick={()=>void act("sync")}>Atualizar situação</button>
   {!row.pendingAction&&row.status==="cart"&&row.priceCents!==null&&row.priceCents>0&&data?.eligible&&<button type="button" disabled={busy} onClick={()=>{if(window.confirm("Comprar etiqueta por "+money(row.priceCents!)+" usando o saldo da sua conta Melhor Envio?"))void act("buy",{expectedPriceCents:row.priceCents});}}>Comprar etiqueta</button>}
   {!row.pendingAction&&row.status==="paid"&&data?.eligible&&<button type="button" disabled={busy} onClick={()=>void act("generate")}>Gerar etiqueta</button>}
   {!row.pendingAction&&["generated","posted","delivered"].includes(row.status)&&<button type="button" disabled={busy} onClick={()=>void act("print")}>Obter impressão</button>}
   {!row.pendingAction&&["cart","paid","generated"].includes(row.status)&&<button type="button" className="order-secondary" disabled={busy} onClick={()=>{const reason=window.prompt("Motivo para solicitar cancelamento da etiqueta (mínimo 5 caracteres)");if(reason&&reason.trim().length>=5&&window.confirm("Solicitar cancelamento desta etiqueta?"))void act("cancel",{reason:reason.trim()});}}>Cancelar etiqueta</button>}
   </div></>}
  {printUrl&&<a href={printUrl} target="_blank" rel="noopener noreferrer">Abrir etiqueta privada no Melhor Envio</a>}
 </section>;
}
