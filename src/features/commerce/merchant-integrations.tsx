import { oauthFailure,oauthMessages } from "./oauth-feedback";
import { apiError, UserError, userErrorMessage } from "../../lib/user-errors";
import { WorkspaceDrawer } from "../../ui/vitrina/workspace-drawer";
import { ActionButton,useActionLock } from "../../ui/vitrina/primitives";
import { useCallback, useEffect, useState } from "react";
import { ArrowUpRight, AlertCircle, CheckCircle2, Link2, RefreshCw, ShieldCheck } from "lucide-react";
import "./merchant-integrations.css";
import "../../ui/vitrina/workspace-list.css";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { CommerceProvider } from "./oauth-crypto.server";

type Connection = { provider: CommerceProvider; connected_at: string; expires_at: string };
const providers: { id: CommerceProvider; label: string; description: string; logo: string }[] = [
  {
    id: "mercadopago",
    label: "Mercado Pago",
    description: "Receba pagamentos de seus clientes com segurança.",
    logo: "/commerce-brands/mercado-pago.svg",
  },
  {
    id: "melhorenvio",
    label: "Melhor Envio",
    description: "Calcule fretes e gerencie suas entregas.",
    logo: "/commerce-brands/melhor-envio.svg",
  },
];

export function MerchantIntegrations({ db, storeId, provider }: {
  db: SupabaseClient; storeId: string; provider?:CommerceProvider;
}) {
  const [loading,setLoading]=useState(true);
  const [loadError,setLoadError]=useState(false);
  const [manualRefresh,setManualRefresh]=useState<"idle"|"busy"|"success"|"error">("idle");
  const [disconnecting,setDisconnecting]=useState<CommerceProvider>();
  const [connections, setConnections] = useState<Connection[]>([]);
  const [busy, setBusy] = useState<CommerceProvider>();
  const lock=useActionLock();
  const [operation,setOperation]=useState<"check"|"connect"|"disconnect">();
  const [checkError,setCheckError]=useState<CommerceProvider>();
  const [notice, setNotice] = useState("");
  const [checks,setChecks]=useState<Partial<Record<CommerceProvider,{environment:string;checkedAt:string}>>>({});
  useEffect(()=>{const params=new URLSearchParams(window.location.search);const value=params.get("conexao");if(value==="ok")setNotice("Conta conectada. Use Testar conexão para verificar o acesso.");else if(value==="pendente")setNotice("Autorização já recebida. Estamos consultando o status da conexão; se ela não aparecer, clique em Conectar novamente.");else if(value==="erro")setNotice(oauthMessages[oauthFailure(params.get("motivo"))??"denied"]);},[]);
  const load = useCallback(async () => {
    setLoading(true);setLoadError(false);
    try {
      const { data,error }=await db.rpc("commerce_connection_status",{shop:storeId});
      if(error)throw error;
      setConnections(data??[]);return true;
    } catch {setLoadError(true);setNotice("Não foi possível consultar as conexões. Use Atualizar para tentar novamente.");return false;}
    finally{setLoading(false);}
  }, [db, storeId]);

  useEffect(() => {
    void load();
    if(new URLSearchParams(window.location.search).get("conexao")!=="pendente")return;
    const timers=[1500,4000,8000,15000].map(delay=>window.setTimeout(()=>void load(),delay));
    return()=>timers.forEach(timer=>window.clearTimeout(timer));
  }, [load]);

  async function refresh(){
    if(loading||busy||!lock.acquire())return;
    setManualRefresh("busy");try{setManualRefresh(await load()?"success":"error");}finally{lock.release();}
  }

  async function act(provider: CommerceProvider, disconnect: boolean) {
    if (busy||!lock.acquire()) return;
    setOperation(disconnect?"disconnect":"connect");setBusy(provider);setCheckError(undefined);
    setNotice("");
    try {
      const { data } = await db.auth.getSession();
      if (!data.session) throw new UserError("Entre novamente para gerenciar suas integrações.");
      const endpoint = disconnect ? "disconnect" : "start";
      const response = await fetch(`/api/integrations/${endpoint}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${data.session.access_token}`,
        },
        body: JSON.stringify({ provider, storeId }),
      });
      const payload = await response.json() as {
        authorizeUrl?: string; message?: string; disconnected?: boolean;
      };
      if (!response.ok) throw apiError(response.status, payload.message, {
        "Integrações ainda não liberadas.": "As integrações ainda não estão disponíveis para sua loja.",
        "Loja virtual indisponível nesta conta.": "Esta integração está disponível para contas com Loja Virtual ativa.",
      }, disconnect ? "Não foi possível desconectar a conta. Tente novamente." : "Não foi possível conectar a conta. Tente novamente.");
      if (disconnect) {
        setChecks(current=>({...current,[provider]:undefined}));
        setNotice(`${providers.find(item=>item.id===provider)?.label ?? "Integração"} desconectado da loja.`);
        await load();
        setDisconnecting(undefined);
      } else if (payload.authorizeUrl) {
        const url = new URL(payload.authorizeUrl);
        const allowed = provider === "mercadopago" ? ["auth.mercadopago.com"] :
          ["sandbox.melhorenvio.com.br","www.melhorenvio.com.br","melhorenvio.com.br"];
        if (url.protocol !== "https:" || url.username || url.password || !allowed.includes(url.host)) throw new Error("Destino OAuth inválido.");
        window.location.assign(url.toString());
      }
    } catch (error) {
      setNotice(`${providers.find(item=>item.id===provider)?.label ?? "Integração"}: ${userErrorMessage(error, "Não foi possível concluir a conexão. Tente novamente.")}`);
    } finally {
      lock.release();setBusy(undefined);setOperation(undefined);
    }
  }

  async function check(provider:CommerceProvider){
    if(busy||!lock.acquire())return;setOperation("check");setBusy(provider);setCheckError(undefined);setNotice("");setChecks(current=>({...current,[provider]:undefined}));
    try{
      const {data:{session}}=await db.auth.getSession();if(!session)throw new UserError("Entre novamente para testar a conexão.");
      const response=await fetch("/api/integrations/start",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+session.access_token},body:JSON.stringify({provider,storeId,action:"check"})});
      const payload=await response.json();
      if(!response.ok||payload.connected!==true||!["sandbox","production"].includes(payload.environment))throw apiError(response.status,payload.message,{},"Não foi possível confirmar a conexão.");
      setChecks(current=>({...current,[provider]:{environment:payload.environment,checkedAt:payload.checkedAt}}));
      setNotice(`${providers.find(item=>item.id===provider)?.label ?? "Integração"}: acesso verificado sem gerar pagamentos ou fretes.`);
    }catch(error){setCheckError(provider);setNotice(`${providers.find(item=>item.id===provider)?.label ?? "Integração"}: ${userErrorMessage(error,"Não foi possível confirmar o acesso.")}`);}finally{lock.release();setBusy(undefined);setOperation(undefined); }
  }

  return <section className="merchant-connections" aria-labelledby="merchant-integrations-title">
    <header className="merchant-connections-heading">
      <div className="merchant-connections-heading-copy">
        <h2 id="merchant-integrations-title">Integrações</h2>
        <p>Conecte suas contas para receber pagamentos e oferecer entregas na loja.</p>
      </div>
      <div className="merchant-connections-toolbar">
        <span className="merchant-connections-refresh-state" role="status" aria-live="polite">
          {loading ? "Verificando conexões…" : loadError ? "Atualização indisponível" : "Status atualizado"}
        </span>
        <ActionButton type="button" variant="secondary" busy={manualRefresh==="busy"} disabled={loading||!!busy} aria-label="Atualizar status"
          feedback={{busyLabel:"Atualizando…",successLabel:"Atualizado",confirmed:manualRefresh==="success"&&!loadError,errorLabel:"Tentar novamente",failed:manualRefresh==="error"}} onClick={()=>void refresh()}>
          <RefreshCw size={16} aria-hidden="true" />Atualizar
        </ActionButton>
      </div>
    </header>

    <div className="merchant-connections-list" aria-busy={loading}>
      {providers.filter(item=>!provider||item.id===provider).map(item => {
        const connected = connections.some(connection => connection.provider === item.id);
        const unavailable = loadError && !connected;
        return <article className="merchant-connection" key={item.id}>
          <div className="merchant-connection-main">
            <div className="merchant-provider-brand">
              <img src={item.logo} alt="" width={120} height={62} />
            </div>
            <div className="merchant-provider-info">
              <h3>{item.label}</h3>
              <p className="merchant-provider-description">{item.description}</p>
              <span className="merchant-provider-status" data-state={loading?"loading":unavailable?"unknown":connected?"connected":"disconnected"}>
                {loading ? <RefreshCw size={13} aria-hidden="true" /> :
                  unavailable ? <AlertCircle size={14} aria-hidden="true" /> :
                  connected ? <CheckCircle2 size={14} aria-hidden="true" /> : <Link2 size={14} aria-hidden="true" />}
                {loading ? "Consultando" : unavailable ? "Não foi possível consultar" : connected ? "Conta conectada" : "Não conectada"}
              </span>
              {checks[item.id]&&<span className="merchant-provider-verification" role="status">
                Acesso verificado · {checks[item.id]?.environment==="sandbox"?"Ambiente de teste":"Produção"}
              </span>}
            </div>
          </div>
          <div className="merchant-connection-actions">
            {connected ? <>
              <ActionButton type="button" variant="secondary" busy={busy===item.id&&operation==="check"}
                disabled={loading || !!busy} feedback={{busyLabel:"Verificando…",successLabel:"Verificado",confirmed:!!checks[item.id],errorLabel:"Tentar novamente",failed:checkError===item.id}}
                onClick={()=>void check(item.id)}>Testar conexão</ActionButton>
              <button type="button" className="merchant-connection-link" disabled={loading || !!busy}
                onClick={()=>setDisconnecting(item.id)}>Desconectar</button>
            </> : <ActionButton type="button" data-integration-connect="" busy={busy===item.id&&operation==="connect"}
              disabled={loading || loadError || !!busy} feedback={{busyLabel:"Conectando…"}} onClick={()=>void act(item.id,false)}>
              Conectar <ArrowUpRight size={16} aria-hidden="true" />
            </ActionButton>}
          </div>
        </article>;
      })}
    </div>

    {notice && <p className="merchant-connections-feedback" role="status" aria-live="polite">{notice}</p>}
    {disconnecting&&<WorkspaceDrawer title="Desconectar integração" description="Revise antes de remover o acesso a este serviço." busy={!!busy} onClose={()=>setDisconnecting(undefined)}>
      <div className="connection-review"><strong>{providers.find(p=>p.id===disconnecting)?.label}</strong><p>Os recursos que dependem desta integração podem ficar indisponíveis até você conectar novamente. Seus pedidos e produtos não serão excluídos.</p></div>
      {notice&&<p role="status">{notice}</p>}
      <footer><button type="button" className="vt-secondary" disabled={!!busy} onClick={()=>setDisconnecting(undefined)}>Voltar</button><ActionButton type="button" variant="danger" busy={!!busy&&operation==="disconnect"} disabled={!!busy} feedback={{busyLabel:"Desconectando…"}} onClick={()=>void act(disconnecting,true)}>Desconectar serviço</ActionButton></footer>
    </WorkspaceDrawer>}
    <div className="merchant-connections-note">
      <ShieldCheck size={17} aria-hidden="true" />
      <p>As conexões são vinculadas somente à sua loja. Testar conexão não realiza cobranças nem compra etiquetas.</p>
    </div>
  </section>;
}
