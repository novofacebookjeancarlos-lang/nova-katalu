import {useEffect,useRef,useState,useId} from "react";
import {cardDataSchema,type CardData} from "./card-contract";

type Controller={unmount:()=>void|Promise<void>};
type Builder={create:(kind:"cardPayment"|"statusScreen",container:string,settings:Record<string,unknown>)=>Promise<Controller>};
type MercadoPagoConstructor=new(key:string,options:{locale:"pt-BR"})=>{bricks:()=>Builder};
type MPWindow=Window & {MercadoPago?:MercadoPagoConstructor};
let sdk:Promise<MercadoPagoConstructor>|undefined;
function loadSdk(){
 const w=window as MPWindow;
 if(w.MercadoPago)return Promise.resolve(w.MercadoPago);
 if(!sdk)sdk=new Promise<MercadoPagoConstructor>((resolve,reject)=>{
  const script=document.createElement("script");script.src="https://sdk.mercadopago.com/js/v2";script.async=true;
  const timer=setTimeout(()=>{script.remove();reject(Error("SDK indisponível."));},15000);
  script.onload=()=>{clearTimeout(timer);if(w.MercadoPago)resolve(w.MercadoPago);else reject(Error("SDK indisponível."));};
  script.onerror=()=>{clearTimeout(timer);script.remove();reject(Error("SDK indisponível."));};
  document.head.append(script);
 }).catch(error=>{sdk=undefined;throw error;});
 return sdk;
}
function parseToken(raw:unknown):CardData{
 if(!raw||typeof raw!=="object")throw Error("Token inválido.");
 const v=raw as {token?:unknown;payment_method_id?:unknown;installments?:unknown;issuer_id?:unknown;payer?:{identification?:{type?:unknown;number?:unknown}}};
 return cardDataSchema.parse({token:v.token,paymentMethodId:v.payment_method_id,installments:Number(v.installments),
  ...(v.issuer_id!=null&&v.issuer_id!==""?{issuerId:String(v.issuer_id)}:{}),
  document:{type:v.payer?.identification?.type,number:String(v.payer?.identification?.number??"").replace(/\D/g,"")}});
}
export function CardPaymentBrick({publicKey,amountCents,maxInstallments,email,onPay}:{publicKey:string;amountCents:number;maxInstallments:number;email:string;onPay:(card:CardData)=>Promise<void>}){
 const id="kt-card-"+useId().replace(/[^A-Za-z0-9_-]/g,"");
 const latest=useRef(onPay);latest.current=onPay;
 const [problem,setProblem]=useState("");const [ready,setReady]=useState(false);
 useEffect(()=>{
  let alive=true;let controller:Controller|undefined;
  setReady(false);setProblem("");
  void loadSdk().then(async MP=>{
   if(!alive)return;
   controller=await new MP(publicKey,{locale:"pt-BR"}).bricks().create("cardPayment",id,{
    initialization:{amount:amountCents/100,payer:{email}},
    customization:{paymentMethods:{maxInstallments}},
    callbacks:{onReady:()=>{if(alive)setReady(true);},onError:()=>{if(alive)setProblem("Não foi possível carregar o cartão. Você pode escolher o checkout do Mercado Pago.");},
     onSubmit:async(raw:unknown)=>{try{await latest.current(parseToken(raw));}catch{if(alive)setProblem("Confira os dados do cartão.");throw Error("Dados de pagamento inválidos.");}}},
   });
   if(!alive)await controller.unmount();
  }).catch(()=>{if(alive)setProblem("Não foi possível abrir o cartão. Escolha o checkout do Mercado Pago.");});
  return()=>{alive=false;void controller?.unmount();};
 },[id,publicKey,amountCents,maxInstallments,email]);
 return <section className="vs-bag-order" aria-label="Cartão de crédito ou débito">
  {!ready&&!problem&&<p role="status">Carregando formulário seguro de cartão…</p>}
  {problem&&<p role="alert">{problem}</p>}
  <div id={id}/>
 </section>;
}
export type CardChallenge={paymentId:string;externalResourceURL:string;creq:string};
export function CardChallengeBrick({publicKey,challenge}:{publicKey:string;challenge:CardChallenge}){
 const id="kt-3ds-"+useId().replace(/[^A-Za-z0-9_-]/g,"");
 const [problem,setProblem]=useState(false);
 const {paymentId,externalResourceURL,creq}=challenge;
 useEffect(()=>{
  let alive=true;let controller:Controller|undefined;
  void loadSdk().then(async MP=>{
   if(!alive)return;
   controller=await new MP(publicKey,{locale:"pt-BR"}).bricks().create("statusScreen",id,{
    initialization:{paymentId,additionalInfo:{externalResourceURL,creq}},
    callbacks:{onReady:()=>{},onError:()=>{if(alive)setProblem(true);}},
   });
   if(!alive)await controller.unmount();
  }).catch(()=>{if(alive)setProblem(true);});
  return()=>{alive=false;void controller?.unmount();};
 },[id,publicKey,paymentId,externalResourceURL,creq]);
 return <section aria-label="Autenticação do banco"><p>Confirme a compra com seu banco quando solicitado.</p>{problem&&<p role="alert">Não foi possível abrir a autenticação. Aguarde a confirmação do estado antes de tentar novamente.</p>}<div id={id}/></section>;
}
