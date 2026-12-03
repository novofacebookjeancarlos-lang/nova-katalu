import {useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {HardDrive,Image,Store} from "lucide-react";
import {Metric,LoadingState} from "../../ui/vitrina/dashboard";
import {runAccountOperation} from "./accounts-client";
import {Registry} from "./views";
import {detailHref} from "./insights";
import {bytesLabel,timeLabel,type StorageInventory} from "./platform-operations-types";
export function StorageInventoryView({db}:{db:SupabaseClient}){
 const [data,setData]=useState<StorageInventory>(),[busy,setBusy]=useState(false),[error,setError]=useState("");
 async function load(){if(busy)return;setBusy(true);setError("");try{setData(await runAccountOperation(db,{op:"storage_inventory"}));}catch(e){setError(e instanceof Error?e.message:"Inventário indisponível.");}finally{setBusy(false);}}
 return <div className="control-report"><div className="ctrl-registry-head"><div><h2>Armazenamento R2</h2><p>Inventário real das imagens no prefixo de mídia da Katálu, separado por loja.</p></div><button className="control-secondary" type="button" disabled={busy} onClick={()=>void load()}>{data?"Atualizar inventário":"Consultar R2"}</button></div>
  <section className="kd-panel control-report-summary"><p>A leitura é limitada a cinco páginas de até mil objetos por consulta, para controlar custos e tempo. Não inclui outros prefixos do bucket, tráfego, operações faturadas ou arquivos externos. Nenhum arquivo é excluído.</p></section>
  {error&&<p role="alert" className="ctrl-error">{error}</p>}{busy?<LoadingState label="Consultando objetos do R2"/>:data&&<>
   <div className="kd-metrics" data-columns="4"><Metric label={data.complete?"Bytes em mídia":"Bytes lidos (parcial)"} value={bytesLabel(data.bytes)} icon={<HardDrive size={18}/>}/><Metric label="Objetos encontrados" value={data.objects} icon={<Image size={18}/>}/><Metric label="Prefixos sem loja localizada" value={data.rows.filter(r=>!r.slug).length} icon={<Store size={18}/>}/></div>
   <p role="status">{data.complete?"Todas as páginas desse prefixo foram consultadas.":"Inventário parcial: ainda existem páginas não lidas."} · {data.pages} páginas · {timeLabel(data.checkedAt)}</p>
   <Registry columns={["Loja","Objetos R2","Tamanho","URLs de produtos","Situação"]} empty="Nenhum objeto no prefixo consultado." rows={data.rows.map(r=>({id:r.id,sortValues:[r.slug??r.id,r.objects,r.bytes,r.productUrls??0,r.slug?"Vinculado":"Sem loja"],cells:[r.slug?<a href={detailHref(r.slug)}>{r.slug}</a>:r.id==="unknown"?"Prefixo não reconhecido":<span className="account-meta">{r.id}</span>,r.objects,bytesLabel(r.bytes),r.productUrls??"—",r.slug?"Loja localizada":"Revisar vínculo"]}))}/>
   <p>URLs de produtos são referências distintas de produtos e variações no banco, não necessariamente arquivos R2. Diferenças ou prefixos sem loja são indícios para revisão, não prova de imagem órfã.</p>
  </>}
 </div>;
}
