import {useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {BlingWorkspace} from "./bling-workspace";
import {readBlingReturn} from "./bling-return";
import {AccountantSettings} from "./accountant-settings";
import {Download,FileSpreadsheet,Mail,PlugZap} from "lucide-react";
import {UiIsland,Card,Button,Field,Input,Select,Choice,InlineNotice} from "../../ui";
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
 return <section className="sc-merchant-feature" aria-label="Ferramentas de ERP e contador">
 <UiIsland><div className="pt-workspace-actions" role="group" aria-label="Ferramentas ERP">
  <Button type="button" variant={tab==="reports"?"primary":"secondary"} aria-pressed={tab==="reports"} onClick={()=>setTab("reports")}><FileSpreadsheet size={17} aria-hidden="true"/> Relatórios</Button>
  <Button type="button" variant={tab==="accountant"?"primary":"secondary"} aria-pressed={tab==="accountant"} onClick={()=>setTab("accountant")}><Mail size={17} aria-hidden="true"/> Contador</Button>
  <Button type="button" variant={tab==="bling"?"primary":"secondary"} aria-pressed={tab==="bling"} onClick={()=>setTab("bling")}><PlugZap size={17} aria-hidden="true"/> Bling</Button>
 </div></UiIsland>
 {tab==="reports"&&<UiIsland><Card title="Exportar relatórios" description="Escolha as informações que deseja baixar. Os arquivos gerenciais não substituem documentos fiscais.">
  {message&&<InlineNotice tone={error?"danger":"success"}>{message}</InlineNotice>}
  <form className="pt-stack" onSubmit={e=>{e.preventDefault();void download();}}>
   <div className="pt-form-grid">
    <Field label="Tipo de relatório" hint={reports.find(r=>r.value===kind)?.description}><Select value={kind} onChange={e=>{setKind(e.target.value as ExportKind);setPeople(false);}}>{reports.map(r=><option key={r.value} value={r.value}>{r.label}</option>)}</Select></Field>
    <Field label="Formato do arquivo"><Select value={format} onChange={e=>setFormat(e.target.value as "csv"|"xlsx")}><option value="csv">CSV</option><option value="xlsx">Excel (.xlsx)</option></Select></Field>
    <Field label="Data inicial"><Input type="date" required value={from} onChange={e=>setFrom(e.target.value)}/></Field>
    <Field label="Data final"><Input type="date" required min={from} max={today()} value={to} onChange={e=>setTo(e.target.value)}/></Field>
   </div>
   {(kind==="orders"||kind==="customers")&&<Choice checked={people} onChange={e=>setPeople(e.target.checked)} label="Incluir dados pessoais necessários e confirmar uso autorizado."/>}
   <div className="pt-stack"><p className="ui-muted">Dados pessoais ficam fora por padrão. Arquivo entregue apenas à sessão autenticada. Período máximo de 366 dias.</p><Button variant="primary" disabled={busy||!from||!to||from>to||(kind==="customers"&&!people)} type="submit"><Download size={17} aria-hidden="true"/>{busy?"Gerando…":"Gerar arquivo"}</Button></div>
  </form>
 </Card></UiIsland>}
 {tab==="accountant"&&<AccountantSettings db={db}/>}
 {tab==="bling"&&<BlingWorkspace db={db} callbackResult={blingReturn}/>}
 </section>;
}
