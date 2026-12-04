import { useActionNotification } from "../../ui/vitrina/action-feedback";
import { oauthFailure,oauthMessages } from "./oauth-feedback";
import { apiError, UserError, userErrorMessage } from "../../lib/user-errors";
import { WorkspaceDrawer } from "../../ui/vitrina/workspace-drawer";
import { RippleButton } from "../../ui/vitrina/motion/ripple-button";
import { motion, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useState } from "react";
import { ArrowUpRight, CheckCircle2, Link2, PlugZap, ShieldCheck, Unplug } from "lucide-react";
import "./merchant-integrations.css";
import "../../ui/vitrina/workspace-list.css";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { CommerceProvider } from "./oauth-crypto.server";

type Connection = { provider: CommerceProvider; connected_at: string; expires_at: string };
const providers: { id: CommerceProvider; label: string }[] = [
  { id: "mercadopago", label: "Mercado Pago" },
  { id: "melhorenvio", label: "Melhor Envio" },
];

export function MerchantIntegrations({ db, storeId, provider }: {
  db: SupabaseClient; storeId: string; provider?:CommerceProvider;
}) {
  const reduce=useReducedMotion();
 const toast=useActionNotification();
  const [loading,setLoading]=useState(true);
  const [loadError,setLoadError]=useState(false);
  const [disconnecting,setDisconnecting]=useState<CommerceProvider>();
  const [connections, setConnections] = useState<Connection[]>([]);
  const [busy, setBusy] = useState<CommerceProvider>();
  const [notice, setNotice] = useState("");
  const [checks,setChecks]=useState<Partial<Record<CommerceProvider,{environment:string;checkedAt:string}>>>({});
  useEffect(()=>{const params=new URLSearchParams(window.location.search);const value=params.get("conexao");if(value==="ok"){const msg="Conta conectada. Use Testar conexão para verificar o acesso.";setNotice(msg);toast("success",msg);}else if(value==="erro"){const msg=oauthMessages[oauthFailure(params.get("motivo"))??"denied"];setNotice(msg);toast("error",msg);}},[]);
  const load = useCallback(async () => {
    setLoading(true);setLoadError(false);
    try {
      const { data,error }=await db.rpc("commerce_connection_status",{shop:storeId});
      if(error)throw error;
      setConnections(data??[]);
    } catch {setLoadError(true);setNotice("Não foi possível consultar as integrações.");}
    finally{setLoading(false);}
  }, [db, storeId]);

  useEffect(() => { void load(); }, [load]);

  async function act(provider: CommerceProvider, disconnect: boolean) {
    if (busy) return;
    setBusy(provider);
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
        setNotice("Conta desconectada da sua loja.");toast("success","Conta desconectada da sua loja.");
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
      const msg=userErrorMessage(error, "Não foi possível concluir a conexão. Tente novamente.");setNotice(msg);toast("error",msg);
    } finally {
      setBusy(undefined);
    }
  }

  async function check(provider:CommerceProvider){
    if(busy)return;setBusy(provider);setNotice("");setChecks(current=>({...current,[provider]:undefined}));
    try{
      const {data:{session}}=await db.auth.getSession();if(!session)throw new UserError("Entre novamente para testar a conexão.");
      const response=await fetch("/api/integrations/start",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+session.access_token},body:JSON.stringify({provider,storeId,action:"check"})});
      const payload=await response.json();
      if(!response.ok||payload.connected!==true||!["sandbox","production"].includes(payload.environment))throw apiError(response.status,payload.message,{},"Não foi possível confirmar a conexão.");
      setChecks(current=>({...current,[provider]:{environment:payload.environment,checkedAt:payload.checkedAt}}));
      setNotice("Conexão validada. Nenhum pagamento ou frete foi comprado neste teste.");toast("success","Conexão validada.");
    }catch(error){const msg=userErrorMessage(error,"Não foi possível confirmar a conexão. Confira as permissões e tente novamente.");setNotice(msg);toast("error",msg);}finally{setBusy(undefined);}
  }

  return <section className="merchant-connections" aria-labelledby="merchant-integrations-title">
    <header className="merchant-connections-heading">
      <span className="merchant-connections-mark"><PlugZap size={22} aria-hidden="true" /></span>
      <div>
        <h2 id="merchant-integrations-title">Contas conectadas</h2>
        <p>Gerencie os serviços usados pela sua loja virtual. Cada conexão pertence exclusivamente à sua conta.</p>
      </div>
    </header>
    <div className="merchant-connections-list">
      {loading?<div className="products-skeleton" role="status" aria-label="Carregando integrações"><span/><span/></div>:loadError?<div className="products-empty"><p>Não foi possível consultar os serviços.</p><button type="button" onClick={()=>void load()}>Tentar novamente</button></div>:providers.filter(item=>!provider||item.id===provider).map(item => {
        const connected = connections.find(connection => connection.provider === item.id);
        return <motion.div className="merchant-connection" key={item.id} initial={reduce?false:{opacity:0,y:8}} animate={{opacity:1,y:0}}>
          <div className="merchant-connection-main">
            <span className="merchant-provider-symbol" aria-hidden="true">{item.id === "mercadopago" ? "MP" : "ME"}</span>
            <div className="merchant-provider-info">
              <h3>{item.label}</h3>
              <span className="merchant-provider-description">
                {item.id === "mercadopago" ? "Pagamentos dos pedidos da loja" : "Cotação e gestão de entregas"}
              </span>
              <span className="merchant-provider-status" data-connected={!!connected}>
                {connected ? <CheckCircle2 size={14} aria-hidden="true" /> : <Link2 size={14} aria-hidden="true" />}
                {connected ? "Conectada" : "Não conectada"}
              </span>
            </div>
          </div>
          {checks[item.id]&&<p className="merchant-provider-status" data-connected="true" role="status">Conexão verificada · {checks[item.id]?.environment==="sandbox"?"Teste":"Produção"}</p>}
          {connected&&<RippleButton type="button" className="merchant-connection-action" disabled={!!busy} onClick={()=>void check(item.id)}>{busy===item.id?"Verificando…":"Testar conexão"}</RippleButton>}
          <RippleButton type="button" className="merchant-connection-action"
            data-disconnect={!!connected} disabled={!!busy}
            onClick={() => connected?setDisconnecting(item.id):void act(item.id,false)}>
            {connected ? <Unplug size={16} aria-hidden="true" /> : <ArrowUpRight size={16} aria-hidden="true" />}
            {busy === item.id ? "Processando…" : connected ? "Desconectar" : "Conectar"}
          </RippleButton>
        </motion.div>;
      })}
    </div>
    {notice && <p className="merchant-connections-feedback" role="status">{notice}</p>}
    {disconnecting&&<WorkspaceDrawer title="Desconectar integração" description="Revise antes de remover o acesso a este serviço." busy={!!busy} onClose={()=>setDisconnecting(undefined)}>
      <div className="connection-review"><strong>{providers.find(p=>p.id===disconnecting)?.label}</strong><p>Os recursos que dependem desta integração podem ficar indisponíveis até você conectar novamente. Seus pedidos e produtos não serão excluídos.</p></div>
      {notice&&<p role="status">{notice}</p>}
      <footer><button type="button" className="vt-secondary" disabled={!!busy} onClick={()=>setDisconnecting(undefined)}>Voltar</button><RippleButton type="button" className="vt-danger" disabled={!!busy} onClick={()=>void act(disconnecting,true)}>{busy?"Desconectando…":"Desconectar serviço"}</RippleButton></footer>
    </WorkspaceDrawer>}
    <div className="merchant-connections-note">
      <ShieldCheck size={17} aria-hidden="true" />
      <p>Conecte sua conta e clique em Testar conexão para conferir o acesso sem movimentar dinheiro. Um teste de conexão não substitui uma compra completa em ambiente de testes.</p>
    </div>
  </section>;
}
