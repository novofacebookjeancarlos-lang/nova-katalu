import { useCallback, useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ArrowUpRight, Check, Copy, Globe, Link2Off, RefreshCw, Server, ShieldCheck } from "lucide-react";
import { ActionFeedback } from "../../ui/vitrina/action-feedback";
import "../platform-subscription/integration-workspace.css";

type Txt = { name: string; value: string };
type DomainState = {
  available: boolean; allowed?: boolean; target?: string; message?: string;
  domain: null | {
    hostname: string; hostnameStatus: string; sslStatus: string; dnsReady: boolean; detached: boolean; checking: boolean;
    details: { dns?: { message: string }; ownership?: Txt | null; certificates?: Txt[]; errors?: string[] };
  };
};

function DnsField({ label, value, fullName }: { label: string; value: string; fullName?: string }) {
  const [feedback, setFeedback] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setFeedback(label + " copiado.");
    } catch {
      setFeedback("Selecione o " + label.toLowerCase() + " para copiar manualmente.");
    }
  }

  return <div className="integration-dns-field">
    <dt>{label}</dt>
    <dd>
      <span className="integration-dns-value"><code>{value}</code><button type="button" className="upgrade-icon-button" aria-label={"Copiar " + label.toLowerCase() + " " + value} onClick={() => void copy()}><Copy size={16} aria-hidden="true"/></button></span>
      {fullName && <small className="integration-dns-full">Nome completo: {fullName}</small>}
      {feedback && <small role="status" className="integration-dns-full">{feedback}</small>}
    </dd>
  </div>;
}

function DnsRecord({ type, fullName, zone, value }: { type: "CNAME" | "TXT"; fullName: string; zone: string; value: string }) {
  const normalized = fullName.replace(/\.$/, "");
  const relative = normalized.toLowerCase().endsWith("." + zone.toLowerCase())
    ? normalized.slice(0, -(zone.length + 1))
    : normalized;
  return <dl className="integration-dns-record">
    <div><dt>Tipo</dt><dd className="integration-dns-type">{type}</dd></div>
    <DnsField key={relative} label="Nome" value={relative} fullName={relative === normalized ? undefined : normalized}/>
    <DnsField key={value} label="Valor" value={value}/>
  </dl>;
}

export function DomainSettings({ db }: { db: SupabaseClient }) {
  const [state, setState] = useState<DomainState | null>(null);
  const [hostname, setHostname] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [addressError, setAddressError] = useState("");
  const request = useCallback(async (body?: { action: "reserve" | "verify" | "detach"; hostname?: string; confirm?: boolean }) => {
    setBusy(true);
    setFailed(false);
    setMessage("");
    setAddressError("");
    try {
      const { data } = await db.auth.getSession();
      if (!data.session) throw Error("Entre novamente na sua conta.");
      const response = await fetch("/api/billing/account?domain=1", {
        method: body ? "POST" : "GET",
        headers: { Authorization: "Bearer " + data.session.access_token, "Content-Type": "application/json" },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      const result = await response.json() as DomainState;
      if (!response.ok) {
        const error = result.message || "Não foi possível verificar o domínio.";
        if (body?.action === "reserve" && response.status === 400) {
          setAddressError(error);
          return;
        }
        throw Error(error);
      }
      setState(result);
      setMessage(result.message ?? "");
      setConfirm(false);
    } catch (error) {
      setFailed(true);
      setMessage(error instanceof Error ? error.message : "Não foi possível verificar o domínio.");
    } finally {
      setBusy(false);
    }
  }, [db]);
  useEffect(() => { void request(); }, [request]);

  const domain = state?.domain;
  const verified = !!(domain?.dnsReady && domain.hostnameStatus === "active" && domain.sslStatus === "active");
  const ready = verified && !domain?.detached && !!state?.allowed;
  const step = !domain ? 0 : !domain.dnsReady ? 1 : 2;
  const zone = domain?.hostname.split(".").slice(1).join(".") ?? "";
  const txt = new Map<string, Txt>();
  for (const record of [domain?.details.ownership, ...domain?.details.certificates ?? []]) {
    if (record) txt.set(JSON.stringify([record.name.replace(/\.$/, "").toLowerCase(), record.value]), record);
  }

  return <section className="integration-workspace" aria-label="Conectar domínio">
    <header className="upgrade-surface integration-panel integration-hero">
      <div className="integration-heading">
        <span className="integration-icon"><Globe size={22} aria-hidden="true"/></span>
        <div><h2>Conectar domínio</h2><p>{domain?.hostname ?? "Conecte um domínio que você já possui para abrir a sua vitrine. A conexão está inclusa no plano; o registro e a renovação do domínio são por sua conta."}</p></div>
        {domain && <span className="integration-status" data-active={ready} role="status">
          {ready ? "Domínio ativo" : domain.detached ? "Desconectado" : !state?.allowed ? "Domínio indisponível no momento" : !domain.dnsReady ? "Aguardando CNAME" : "Aguardando HTTPS"}
        </span>}
      </div>
      {state?.available && <ol className="integration-steps" aria-label="Etapas de configuração">
        {["Informar endereço", "Configurar CNAME", "Validar HTTPS"].map((title, index) => {
          const done = verified || index < step;
          return <li key={title} data-done={done} aria-current={!verified && index === step ? "step" : undefined}><span className="integration-step-icon">{done ? <Check size={14} aria-label="Concluído"/> : index + 1}</span>{title}</li>;
        })}
      </ol>}
    </header>
    <ActionFeedback kind={failed ? "error" : "info"} message={message}/>
    {!state ? <section className="upgrade-surface integration-panel">
      {busy ? <p role="status">Consultando o domínio…</p> : <div className="integration-actions"><button type="button" className="upgrade-secondary" onClick={() => void request()}>Tentar novamente</button></div>}
    </section> : state.available && <>
      {!state.allowed && <div className="integration-note"><strong>O domínio próprio precisa de uma assinatura vigente ou de uma cortesia autorizada. Durante o teste gratuito, use o endereço da Katáluu.</strong></div>}
      {!domain ? <section className="upgrade-surface integration-panel">
        <h3>Qual endereço você quer usar?</h3>
        <form onSubmit={event => { event.preventDefault(); void request({ action: "reserve", hostname }); }}>
          <label className="integration-form-field">Endereço da vitrine
            <input required value={hostname} onChange={event => { setHostname(event.target.value); setAddressError(""); }} placeholder="www.sualoja.com.br" maxLength={253} autoCapitalize="none" spellCheck={false} aria-invalid={!!addressError} aria-describedby={addressError ? "domain-address-help domain-address-error" : "domain-address-help"}/>
            <small id="domain-address-help">Digite o endereço começando com www. ou loja. Exemplo: loja.sualoja.com.br.</small>
            {addressError && <small id="domain-address-error" role="alert" className="integration-field-error">{addressError}</small>}
          </label>
          <div className="integration-actions"><button className="upgrade-primary" disabled={busy || !state.allowed || !hostname.trim()} type="submit">{busy ? "Salvando…" : "Mostrar registros DNS"}</button></div>
        </form>
      </section> : <>
        <section className="upgrade-surface integration-panel">
          <div className="integration-heading"><span className="integration-icon"><Server size={20} aria-hidden="true"/></span><div>
            <h3>Registros DNS</h3>
            <p>Abra o painel onde você administra o domínio. No Registro.br, use o modo avançado da zona DNS.</p>
          </div></div>
          {!verified && !domain.detached && state.allowed && <div className="integration-note">
            <strong>{domain.dnsReady ? "Agora publique os TXT para ativar o HTTPS" : "Comece pelo CNAME"}</strong>
            <p>{domain.dnsReady
              ? txt.size ? "Crie uma entrada para cada valor TXT abaixo. Se dois registros tiverem o mesmo nome, salve cada valor em uma entrada separada." : "Clique em Verificar DNS e HTTPS para consultar os registros TXT da Cloudflare. Se ainda não aparecerem, aguarde alguns minutos e verifique novamente."
              : "Salve o CNAME e volte aqui para verificar. Quando a Katálu confirmar o CNAME, esta tela mostrará os TXT necessários para emitir o certificado."}</p>
            {!domain.dnsReady && <p>Se já existir um CNAME para este mesmo nome, confira para onde ele aponta antes de substituí-lo.</p>}
          </div>}
          <div className="integration-dns-list">
            {state.target && <DnsRecord type="CNAME" fullName={domain.hostname} zone={zone} value={state.target}/>}
            {[...txt.values()].map(record => <DnsRecord key={JSON.stringify(record)} type="TXT" fullName={record.name} zone={zone} value={record.value}/>)}
          </div>
        </section>
        <section className="upgrade-surface integration-panel">
          <div className="integration-heading"><span className="integration-icon"><ShieldCheck size={20} aria-hidden="true"/></span><div>
            <h3>{ready ? "Sua vitrine está no ar" : domain.detached ? "Reconecte seu domínio" : "Confira a conexão"}</h3>
            <p>DNS {domain.dnsReady ? "confirmado" : "pendente"} · Propriedade {domain.hostnameStatus === "active" ? "confirmada" : "pendente"} · HTTPS {domain.sslStatus === "active" ? "ativo" : "pendente"}</p>
            {!domain.dnsReady && domain.details.dns?.message && <p>{domain.details.dns.message}</p>}
            {!ready && !!domain.details.errors?.length && <p>A Cloudflare ainda não confirmou a validação. Confira os nomes e valores que você salvou no DNS.</p>}
          </div></div>
          <div className="integration-actions">
            {ready && <a className="upgrade-primary" href={"https://" + domain.hostname} target="_blank" rel="noopener noreferrer">Abrir vitrine <ArrowUpRight size={16} aria-hidden="true"/></a>}
            <button type="button" className={ready ? "upgrade-secondary" : "upgrade-primary"} disabled={busy || !state.allowed} onClick={() => void request({ action: "verify" })}><RefreshCw size={16} aria-hidden="true"/>{busy ? "Verificando…" : domain.detached ? "Reconectar e verificar" : "Verificar DNS e HTTPS"}</button>
          </div>
          {!domain.detached && <div className="integration-danger integration-actions">
            {confirm ? <><p role="status">A vitrine voltará ao endereço padrão da Katálu. Sua assinatura continua ativa.</p><button type="button" className="upgrade-secondary" disabled={busy} onClick={() => void request({ action: "detach", confirm: true })}>Confirmar desconexão</button><button type="button" className="upgrade-secondary" disabled={busy} onClick={() => setConfirm(false)}>Voltar</button></> : <button type="button" className="upgrade-secondary" disabled={busy} onClick={() => setConfirm(true)}><Link2Off size={16} aria-hidden="true"/>Desconectar domínio</button>}
          </div>}
        </section>
      </>}
    </>}
  </section>;
}
