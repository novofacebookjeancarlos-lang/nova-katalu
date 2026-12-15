import {ActionButton} from "../../ui/vitrina/primitives";
import {useCallback,useEffect,useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {Database,Activity,Mail,ShieldAlert} from "lucide-react";
import {Metric,LoadingState} from "../../ui/vitrina/dashboard";
import {runAccountOperation} from "./accounts-client";
import {Registry} from "./views";
import {detailHref} from "./insights";
import {bytesLabel,timeLabel,type OpsOverview,type Checks,type OperationAlerts} from "./platform-operations-types";
const operations=[
 ["catalog_order","Pedidos pelo WhatsApp"],["storefront_checkout","Checkout da loja virtual"],
 ["shipping_quote","Cotação de frete"],["asaas_webhook","Webhook Asaas"],["mercadopago_webhook","Webhook Mercado Pago"],
 ["control_code","Código de acesso ao Control"],
] as const;

function OperationSummary({alerts}:{alerts:OperationAlerts}){
 const counts=new Map(alerts.outcomes.map(row=>[row.operation+":"+row.outcome,row.count]));
 const percent=(bytes:number)=>Math.floor(bytes/alerts.monthlyQuotaBytes*100);
 return <>
  <section><h3>Pedidos, pagamentos e acesso · últimas 24 janelas de uma hora</h3>
   <Registry label="Fluxos operacionais" columns={["Fluxo","Recusas do fluxo","Limites atingidos","Falhas do serviço"]} empty="Nenhum fluxo monitorado." rows={operations.map(([id,label])=>({
    id,cells:[label,counts.get(id+":rejected")??0,counts.get(id+":limited")??0,counts.get(id+":error")??0],
   }))}/>
   <p>Os contadores começam na publicação. Incluem resultados registrados pela aplicação e ficam fora deles as requisições bloqueadas na borda.</p>
  </section>
  <section><h3>Lojas a partir de 80% da cota mensal de upload</h3>
   <p>{alerts.quotaWarningCount} lojas · cota de {bytesLabel(alerts.monthlyQuotaBytes)} por loja · mês UTC</p>
   <Registry label="Cotas de upload" columns={["Loja","Volume reservado","Cota usada"]} empty="Nenhuma loja atingiu 80% neste mês." rows={alerts.quotaWarnings.map(row=>({
    id:row.id,sortValues:[row.slug,row.bytes,percent(row.bytes)],
    cells:[<a href={detailHref(row.slug)}>{row.slug}</a>,bytesLabel(row.bytes),percent(row.bytes)+"%"],
   }))}/>
  </section>
 </>;
}

export function PlatformMonitor({db,backup=false}:{db:SupabaseClient;backup?:boolean}){
 const [data,setData]=useState<OpsOverview>(),[checks,setChecks]=useState<Checks>(),[alerts,setAlerts]=useState<OperationAlerts>(),[alertsError,setAlertsError]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState("");
 const load=useCallback(async()=>{setLoading(true);setError("");try{const result=await db.rpc("control_operations_overview");if(result.error||!result.data)throw Error("Não foi possível consultar o banco.");setData(result.data);if(!backup){
  const [status,operationsResult]=await Promise.allSettled([
   runAccountOperation(db,{op:"platform_status"}),db.rpc("control_operation_alerts"),
  ]);
  if(status.status==="fulfilled")setChecks(status.value);
  else {setChecks(undefined);setError("Não foi possível verificar as integrações do Worker.");}
  if(operationsResult.status==="fulfilled"&&!operationsResult.value.error&&operationsResult.value.data){
   setAlerts(operationsResult.value.data);setAlertsError(false);
  }else{setAlerts(undefined);setAlertsError(true);}
 }}catch(e){setError(e instanceof Error?e.message:"Monitoramento indisponível.");}finally{setLoading(false);}},[db,backup]);
 useEffect(()=>{void load();},[load]);
 function exportReport(){if(!data)return;const blob=new Blob([JSON.stringify({type:"diagnostico-operacional",...data,checks:checks?.checks.map(({name,enabled,configured,verified})=>({name,enabled,configured,verified}))},null,2)],{type:"application/json"});const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download="katalu-diagnostico-"+data.generated_at.slice(0,10)+".json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 return <div className="control-report">
  <div className="ctrl-registry-head"><div><h2>{backup?"Backup e exportação":"Monitoramento operacional"}</h2><p>{backup?"Exporte indicadores para conferência; o relatório não é um backup restaurável.":"Indicadores registrados no banco e verificações de configuração do Worker."}</p></div><ActionButton type="button" variant="secondary" busy={loading} feedback={{busyLabel:"Atualizando…",errorLabel:"Tentar novamente",failed:!!error}} onClick={()=>void load()}>Atualizar</ActionButton></div>
  {error&&<p role="alert" className="ctrl-error">{error}</p>}{loading?<LoadingState label="Consultando indicadores"/>:data&&<>
   <div className="kd-metrics" data-columns="4"><Metric label="Tamanho físico do banco" value={bytesLabel(data.database_bytes)} icon={<Database size={18}/>} detail="Não equivale à franquia faturada"/><Metric label="Eventos Asaas · 24h" value={data.billing_events_24h} icon={<Activity size={18}/>}/><Metric label="E-mails na fila" value={data.email_pending} icon={<Mail size={18}/>}/><Metric label="Domínios pendentes" value={data.domains_pending} icon={<ShieldAlert size={18}/>}/></div>
   <section className="kd-panel control-report-summary"><h3>{backup?"Inventário de dados":"Atividade e pendências"}</h3><dl className="control-detail-list"><div><dt>Contas</dt><dd>{data.accounts}</dd></div><div><dt>Lojas</dt><dd>{data.stores}</dd></div><div><dt>Produtos</dt><dd>{data.products}</dd></div><div><dt>Pedidos</dt><dd>{data.orders}</dd></div><div><dt>Cobranças vencidas</dt><dd>{data.payment_overdue}</dd></div><div><dt>Último evento Asaas</dt><dd>{timeLabel(data.billing_last_event)}</dd></div><div><dt>Eventos de pedidos · 24h</dt><dd>{data.storefront_events_24h}</dd></div><div><dt>Último evento de pedido</dt><dd>{timeLabel(data.storefront_last_event)}</dd></div><div><dt>E-mails com tentativas</dt><dd>{data.email_retries}</dd></div><div><dt>Consumos de IA em revisão</dt><dd>{data.ai_review}</dd></div><div><dt>Conexões comerciais</dt><dd>{data.commerce_connections}</dd></div><div><dt>Tokens com validade expirada</dt><dd>{data.commerce_expired}</dd></div></dl><p>Consulta em {timeLabel(data.generated_at)}. Ausência de eventos não comprova falha nem disponibilidade do serviço.</p></section>
   {!backup&&alertsError&&<p role="alert" className="ctrl-error">Não foi possível consultar as ocorrências e as cotas de upload.</p>}
   {!backup&&alerts&&<OperationSummary alerts={alerts}/>}
   {backup?<section className="kd-panel control-report-summary"><h3>Relatório de conferência</h3><p>O arquivo contém totais operacionais, sem senhas, tokens, dados de compradores ou tabelas completas. A restauração do PostgreSQL, Auth e objetos do R2 requer backups independentes e teste de recuperação.</p><button type="button" className="control-secondary" onClick={exportReport}>Exportar diagnóstico JSON</button></section>:checks&&<section><h3>Integrações e configuração</h3><Registry label="Integrações e configuração" columns={["Serviço","Ativação","Credenciais","Verificação","Observação"]} empty="Nenhuma integração encontrada." rows={checks.checks.map(c=>({id:c.name,cells:[c.name,c.enabled?"Habilitado":"Desabilitado",c.configured===null?"Por loja":c.configured?"Configuradas":"Ausentes",c.verified===null?"Não testado":c.verified?"Verificado":"Atenção",c.detail]}))}/></section>}
  </>}
 </div>;
}
