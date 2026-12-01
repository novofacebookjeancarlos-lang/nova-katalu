import { useCallback, useEffect, useState } from "react";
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
        const allowed = provider === "mercadopago" ? "auth.mercadopago.com" : "sandbox.melhorenvio.com.br";
        if (url.protocol !== "https:" || url.host !== allowed) throw new Error("Destino OAuth inválido.");
        window.location.assign(url.toString());
      }
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Conexão indisponível.");
    } finally {
      setBusy(undefined);
    }
  }

  return <section className="card" aria-labelledby="merchant-integrations-title">
    <h2 id="merchant-integrations-title">Integrações da loja virtual</h2>
    <p>Conecte somente suas próprias contas. O acesso é autorizado no site do provedor; tokens e segredos nunca aparecem no painel.</p>
    {providers.map(item => {
      const connected = connections.find(connection => connection.provider === item.id);
      return <div className="row" key={item.id}>
        <strong>{item.label}</strong>
        <span>{connected ? "Conta conectada" : "Não conectada"}</span>
        <button type="button" disabled={!!busy}
          onClick={() => void act(item.id, !!connected)}>
          {busy === item.id ? "Processando…" : connected ? "Desconectar" : "Conectar conta"}
        </button>
      </div>;
    })}
    <p role="status">{notice}</p>
    <small>Conexões em ambiente de testes. Checkout e frete reais só serão liberados após homologação.</small>
  </section>;
}
