import {useEffect,useRef,useState} from "react";
type Grant={embedUrl:string;grantId:string;expires:number};
type Player={currentTime:number;addEventListener:(event:string,handler:()=>void)=>void;removeEventListener:(event:string,handler:()=>void)=>void};
type StreamWindow=Window&{Stream?:(frame:HTMLIFrameElement)=>Player};
const endpoint="/api/storefront/status?video=1";
let sdk:Promise<void>|undefined;
function playerSdk(){
  if((window as StreamWindow).Stream)return Promise.resolve();
  if(!sdk)sdk=new Promise<void>((resolve,reject)=>{
    const script=document.createElement("script");script.src="https://embed.cloudflarestream.com/embed/sdk.latest.js";script.async=true;
    script.onload=()=>resolve();script.onerror=()=>{sdk=undefined;script.remove();reject(Error("Player indisponível"));};document.head.appendChild(script);
  });return sdk;
}
async function send(body:object){const res=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body),cache:"no-store"});return res.json();}
export function ProductShortVideo({product}:{product:string}){
  const [available,setAvailable]=useState(false),[grant,setGrant]=useState<Grant|null>(null),[busy,setBusy]=useState(false),[notice,setNotice]=useState("");
  const session=useRef(""),frame=useRef<HTMLIFrameElement>(null);
  useEffect(()=>{const controller=new AbortController();session.current=crypto.randomUUID();
    fetch(endpoint+"&product="+encodeURIComponent(product),{cache:"no-store",signal:controller.signal}).then(r=>r.json()).then(x=>setAvailable(x.available===true)).catch(()=>{});
    return()=>controller.abort();},[product]);
  useEffect(()=>{if(!grant)return;
    let closed=false,recorded=false,player:Player|undefined;
    const record=()=>{if(closed||recorded||!player||player.currentTime<3)return;recorded=true;void send({action:"view",grantId:grant.grantId,session:session.current}).catch(()=>{});};
    const timer=window.setTimeout(()=>{setGrant(null);setNotice("Reprodução encerrada. A foto permanece disponível.");},Math.max(0,grant.expires*1000-Date.now()));
    void playerSdk().then(()=>{if(closed||!frame.current)return;player=(window as StreamWindow).Stream?.(frame.current);player?.addEventListener("timeupdate",record);}).catch(()=>{});
    return()=>{closed=true;clearTimeout(timer);player?.removeEventListener("timeupdate",record);};
  },[grant]);
  async function play(){setBusy(true);setNotice("");try{
    const data=await send({action:"play",product,session:session.current});
    if(data.coverOnly!==false)throw Error();
    const url=new URL(data.embedUrl);
    if(url.protocol!=="https:"||!/^customer-[a-z0-9]+\.cloudflarestream\.com$/.test(url.hostname)||typeof data.grantId!=="string"||!Number.isFinite(data.expires)||data.expires*1000<=Date.now())throw Error();
    setGrant({embedUrl:url.href,grantId:data.grantId,expires:data.expires});
  }catch{setNotice("Vídeo indisponível. Confira as fotos do produto.");}finally{setBusy(false);}}
  if(!available)return null;
  return <section aria-label="Vídeo do produto" style={{display:"grid",gap:8}}>
    {grant?<><iframe ref={frame} src={grant.embedUrl} title="Vídeo do produto" allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen style={{width:"100%",aspectRatio:"16/9",border:0}}/><button type="button" className="vs-secondary" onClick={()=>setGrant(null)}>Fechar vídeo</button></>:<button type="button" className="vs-secondary" disabled={busy} onClick={()=>void play()}>{busy?"Abrindo vídeo…":"Ver vídeo"}</button>}
    {notice&&<small role="status">{notice}</small>}
  </section>;
}
