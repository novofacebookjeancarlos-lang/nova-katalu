import { ActionFeedback } from "../../ui/vitrina/action-feedback";
import {useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {HardDrive,Image,Store,CircleDollarSign} from "lucide-react";
import {Metric,LoadingState} from "../../ui/vitrina/dashboard";
import {runAccountOperation} from "./accounts-client";
import {Registry} from "./views";
import {detailHref} from "./insights";
import {bytesLabel,mergeStoragePages,r2StorageCost,timeLabel,type StorageInventory} from "./platform-operations-types";

export function StorageInventoryView({db}:{db:SupabaseClient}){
 const [data,setData]=useState<StorageInventory>(),[busy,setBusy]=useState(false),[error,setError]=useState("");
 async function load(resume=false){
  if(busy)return;
  setBusy(true);setError("");
  try{
   const cursor=resume?data?.cursor:undefined;
   const result:StorageInventory=await runAccountOperation(db,{op:"storage_inventory",cursor:cursor??undefined});
   setData(cursor&&data?mergeStoragePages(data,result):result);
  }catch(e){setError(e instanceof Error?e.message:"Inventário indisponível.");}
  finally{setBusy(false);}
 }
 const candidates=data?.rows.reduce((sum,row)=>sum+row.candidateObjects,0)??0;
 return <div className="control-report">
  <div className="ctrl-registry-head">
   <div><h2>Armazenamento R2</h2><p>Imagens armazenadas no prefixo de mídia da Katálu.</p></div>
   <button className="control-secondary" type="button" disabled={busy} onClick={()=>void load()}>{data?"Reiniciar inventário":"Consultar R2"}</button>
  </div>
  <ActionFeedback kind="error" className="ctrl-error" message={error}/>
  {busy&&<LoadingState label="Consultando objetos do R2"/>}
  {data&&<>
   <div className="kd-metrics" data-columns="4">
    <Metric label={data.complete?"Volume em mídia":"Volume lido (parcial)"} value={bytesLabel(data.bytes)} icon={<HardDrive size={18}/>}/>
    <Metric label="Objetos encontrados" value={data.objects} icon={<Image size={18}/>}/>
    <Metric label="Candidatos sem referência" value={candidates} icon={<Store size={18}/>}/>
    <Metric label="Estimativa mensal Standard" value={r2StorageCost(data.bytes)} icon={<CircleDollarSign size={18}/>}/>
   </div>
   <p role="status">{data.complete?"Inventário concluído.":"Inventário parcial. Continue para contabilizar os demais objetos."} · {data.pages} páginas · {timeLabel(data.checkedAt)}</p>
   {data.cursor&&<button className="control-secondary" type="button" disabled={busy} onClick={()=>void load(true)}>Continuar inventário</button>}
   <Registry columns={["Loja","Objetos R2","Espaço ocupado","Sem referência","Volume sem referência","Estimativa mensal"]} empty="Nenhum objeto no prefixo consultado." rows={data.rows.map(row=>({
    id:row.id,
    sortValues:[row.slug??row.id,row.objects,row.bytes,row.candidateObjects,row.candidateBytes,row.bytes],
    cells:[row.slug?<a href={detailHref(row.slug)}>{row.slug}</a>:row.id==="unknown"?"Prefixo não reconhecido":<span className="account-meta">{row.id}</span>,
     row.objects,bytesLabel(row.bytes),row.candidateObjects,bytesLabel(row.candidateBytes),r2StorageCost(row.bytes)],
   }))}/>
   <p>São candidatos os objetos com mais de 24 horas sem vínculo encontrado em produtos, variações, categorias ou no tema salvo da loja. Confirme o uso antes de remover arquivos.</p>
   <p>A estimativa usa US$ 0,015 por GB/mês, com o volume atual mantido por um mês, antes da franquia, de arredondamentos e de cobranças por operações.</p>
  </>}
 </div>;
}
