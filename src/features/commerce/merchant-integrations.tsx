import { useCallback, useEffect, useState } from "react";
import { ArrowUpRight, CheckCircle2, Link2, PlugZap, ShieldCheck, Unplug } from "lucide-react";
import "./merchant-integrations.css";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { CommerceProvider } from "./oauth-crypto.server";

type Connection = { provider: CommerceProvider; connected_at: string; expires_at: string };
const providers: { id: CommerceProvider; label: string }[] = [
  { id: "mercadopago", label: "Mercado Pago" },
  { id: "melhorenvio", label: "Melhor Envio" },
];

export function MerchantIntegrations({ db, storeId }: {
  db: SupabaseClient; storeId: string;
}) {
  const [connections, setConnections] = useState<Connection[]>([]);
  const [busy, setBusy] = useState<CommerceProvider>();
  const [notice, setNotice] = useState("");
  const load = useCallback(async () => {
    const { data, error } = await db.rpc("commerce_connection_status", { shop: storeId });
    if (error) setNotice("Não foi possível consultar as integrações.");
    else setConnections(data ?? []);
  }, [db, storeId]);

  useEffect(() => { void load(); }, [load]);

  async function act(provider: CommerceProvider, disconnect: boolean) {
    if (busy) return;
    setBusy(provider);
    setNotice("");
    try {
      const { data } = await db.auth.getSession();
      if (!data.session) throw new Error("Entre na sua conta novamente.");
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
      if (!response.ok) throw new Error(payload.message || "A integração está indisponível.");
      if (disconnect) {
        setNotice("Credenciais locais desconectadas.");
        await load();
      } else if (payload.authorizeUrl) {
        const url = new URL(payload.authorizeUrl);
        const allowed = provider === "mercadopago" ? ["auth.mercadopago.com"] :
          ["sandbox.melhorenvio.com.br","www.melhorenvio.com.br"];
        if (url.protocol !== "https:" || !allowed.includes(url.host)) throw new Error("Destino OAuth inválido.");
        window.location.assign(url.toString());
      }
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Conexão indisponível.");
    } finally {
      setBusy(undefined);
    }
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
      {providers.map(item => {
        const connected = connections.find(connection => connection.provider === item.id);
        return <div className="merchant-connection" key={item.id}>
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
          <button type="button" className="merchant-connection-action"
            data-disconnect={!!connected} disabled={!!busy}
            onClick={() => void act(item.id, !!connected)}>
            {connected ? <Unplug size={16} aria-hidden="true" /> : <ArrowUpRight size={16} aria-hidden="true" />}
            {busy === item.id ? "Processando…" : connected ? "Desconectar" : "Conectar"}
          </button>
        </div>;
      })}
    </div>
    {notice && <p className="merchant-connections-feedback" role="status">{notice}</p>}
    <div className="merchant-connections-note">
      <ShieldCheck size={17} aria-hidden="true" />
      <p>Conexões em ambiente de testes. Pagamentos e fretes reais dependem da homologação.</p>
    </div>
  </section>;
}
