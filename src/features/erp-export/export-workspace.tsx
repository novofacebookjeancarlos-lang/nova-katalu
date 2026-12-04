import {useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {BlingWorkspace} from "./bling-workspace";
import {readBlingReturn} from "./bling-return";
import {AccountantSettings} from "./accountant-settings";
import {Download,FileSpreadsheet,Mail,PlugZap} from "lucide-react";
import "./erp-workspace.css";
import "../platform-subscription/integration-workspace.css";
import {aiToken} from "../merchant-ai/client";
import type {ExportKind} from "./export-format";
const today=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
const reports:{value:ExportKind;label:string;description:string}[]=[
 {value:"orders",label:"Pedidos",description:"Por data de criação, com frete, desconto, total e status."},
 {value:"items",label:"Itens de pedidos",description:"Valores brutos por item, sem repetir o total do pedido."},
 {value:"products",label:"Produtos e estoque",description:"Posição atual por variação, independente do período."},
 {value:"customers",label:"Clientes",description:"Cadastros criados no período; inclui dados pessoais."},
 {value:"finance",label:"Financeiro",description:"Vendas confirmadas, estornos online observados e despesas pagas."}
];
export function ErpWorkspace({db}:{db:SupabaseClient}){
 const [blingReturn]=useState(()=>typeof window==="undefined"?undefined:readBlingReturn(window.location.search));
 const [tab,setTab]=useState<"reports"|"accountant"|"bling">(blingReturn?"bling":"reports");
 const [kind,setKind]=useState<ExportKind>("orders"),[format,setFormat]=useState<"csv"|"xlsx">("csv"),[from,setFrom]=useState(()=>today().slice(0,7)+"-01"),[to,setTo]=useState(today),[people,setPeople]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState(""),[error,setError]=useState(false);
 async function download(){if(busy||!from||!to||from>to||kind==="customers"&&!people)return;setBusy(true);setMessage("");setError(false);
  try{
   const r=await fetch("/api/billing/account?erp_export=1",{method:"POST",headers:{Authorization:"Bearer "+await aiToken(db),"Content-Type":"application/json"},body:JSON.stringify({kind,format,from,to,includePeople:people})});
   if(!r.ok)throw Error((await r.json().catch(()=>({}))).message||"Exportação indisponível.");
   const url=URL.createObjectURL(await r.blob());const a=document.createElement("a");a.href=url;a.download="katalu-"+kind+"-"+from+"-"+to+"."+format;a.click();window.setTimeout(()=>URL.revokeObjectURL(url),1000);
   setMessage("Arquivo gerado.");
  }catch(e){setError(true);setMessage(e instanceof Error?e.message:"Não foi possível exportar.");}finally{setBusy(false);}
 }
 return <section className="erp-workspace" aria-label="Ferramentas de ERP e contador">
 <div className="erp-workspace-tabs integration-erp-nav" role="group" aria-label="Ferramentas ERP">
  <button type="button" aria-pressed={tab==="reports"} onClick={()=>setTab("reports")}><FileSpreadsheet size={17} aria-hidden="true"/> Relatórios</button>
  <button type="button" aria-pressed={tab==="accountant"} onClick={()=>setTab("accountant")}><Mail size={17} aria-hidden="true"/> Contador</button>
  <button type="button" aria-pressed={tab==="bling"} onClick={()=>setTab("bling")}><PlugZap size={17} aria-hidden="true"/> Bling</button>
 </div>
 {tab==="reports"&&<section className="card erp-reports">
  <header><h2>Exportar relatórios</h2><p>Escolha as informações que deseja baixar. Os arquivos gerenciais não substituem documentos fiscais.</p></header>
  {message&&<p role={error?"alert":"status"}>{message}</p>}
  <form onSubmit={e=>{e.preventDefault();void download();}}>
   <div className="erp-form-grid">
    <label>Tipo de relatório<select value={kind} onChange={e=>{setKind(e.target.value as ExportKind);setPeople(false);}}>{reports.map(r=><option key={r.value} value={r.value}>{r.label}</option>)}</select><small>{reports.find(r=>r.value===kind)?.description}</small></label>
    <label>Formato do arquivo<select value={format} onChange={e=>setFormat(e.target.value as "csv"|"xlsx")}><option value="csv">CSV</option><option value="xlsx">Excel (.xlsx)</option></select></label>
    <label>Data inicial<input type="date" required value={from} onChange={e=>setFrom(e.target.value)}/></label>
    <label>Data final<input type="date" required min={from} max={today()} value={to} onChange={e=>setTo(e.target.value)}/></label>
   </div>
   {(kind==="orders"||kind==="customers")&&<label className="erp-consent"><input type="checkbox" checked={people} onChange={e=>setPeople(e.target.checked)}/><span>Incluir dados pessoais necessários e confirmar uso autorizado.</span></label>}
   <div className="erp-form-footer"><p>Dados pessoais ficam fora por padrão. Arquivo entregue apenas à sessão autenticada. Período máximo de 366 dias.</p><button className="button" disabled={busy||!from||!to||from>to||(kind==="customers"&&!people)} type="submit"><Download size={17} aria-hidden="true"/>{busy?"Gerando…":"Gerar arquivo"}</button></div>
  </form>
 </section>}
 {tab==="accountant"&&<AccountantSettings db={db}/>}
 {tab==="bling"&&<BlingWorkspace db={db} callbackResult={blingReturn}/>}
 </section>;
}
