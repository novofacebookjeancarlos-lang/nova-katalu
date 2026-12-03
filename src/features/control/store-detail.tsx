import { StoreUpgrades } from "./store-upgrades";
import { ProductThumbnailLabel } from "../../ui/vitrina/product-thumbnail";
import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Layers, Image, Package, Store as StoreIcon } from "lucide-react";
import { AnimatedBackground } from "../../ui/vitrina/motion/animated-background";
import { Metric,LoadingState } from "../../ui/vitrina/dashboard";
import { money } from "../../lib/brand";
import { publicStoreDomain, storeAddress } from "../../lib/host-routing";
import { Charges, History, Registry } from "./views";
import type { AuditEvent, Charge } from "./repository";

type Detail = {
  id: string; slug: string; name: string; email: string; createdAt: string; published: boolean;
  suspendedAt: string | null; step: number; mode: string;
  usage: { products: number; visible_products: number; photos: number; categories: number };
  subscription: { status: string; paidUntil: string | null; monthlyCents: number | null; environment: string } | null;
  products: { id: string; name: string; price_cents: number; sale_price_cents: number | null; photos: number; photo_url?: string | null; visible: boolean }[];
  charges: Charge[]; events: AuditEvent[];
};
const subscriptions: Record<string,string> = { active: "Ativa", pending: "Pendente", late: "Em atraso", suspended: "Suspensa", canceled: "Cancelada" };
const panelLabels = { products: "Produtos", charges: "Mensalidades", events: "Auditoria", upgrades:"Upgrades" };
const date = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC" });

export function StoreDetail({ db, slug }: { db: SupabaseClient; slug: string }) {
  const [detail, setDetail] = useState<Detail | null>();
  const [retry,setRetry]=useState(0);
  const [error, setError] = useState(false);
  const [panel, setPanel] = useState<keyof typeof panelLabels>("products");
  useEffect(() => {
    let active = true;
    setError(false);setDetail(undefined);
    void Promise.resolve(db.rpc("control_store_detail", { store_slug: slug })).then(result => {
      if (!active) return;
      if (result.error) throw result.error;
      setDetail(result.data);
    }).catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [db, slug,retry]);

  const back = <a href="/control?secao=lojas">← Todas as lojas</a>;
  if (error) return <>{back}<div className="ctrl-report-error"><p role="alert">Não foi possível carregar esta loja.</p><button type="button" className="control-secondary" onClick={()=>setRetry(n=>n+1)}>Tentar novamente</button></div></>;
  if (detail === undefined) return <>{back}<LoadingState label="Carregando detalhes da loja"/></>;
  if (!detail) return <>{back}<p>Loja não encontrada.</p></>;
  const store = {
    id: detail.id, slug, email: detail.email, suspended_at: detail.suspendedAt,
    subscription: detail.subscription?.status ?? null, paid_until: detail.subscription?.paidUntil ?? null,
  };
  const address = storeAddress(slug, import.meta.env.VITE_USELINK_BASE_DOMAIN?.trim() || publicStoreDomain);
  return <div className="control-report">
    {back}
    <section className="control-report-heading">
      <div><h2>{detail.name}</h2><p>{detail.email} · {slug}</p></div>
      {detail.published && !detail.suspendedAt && <a href={address} target="_blank" rel="noopener noreferrer">Abrir vitrine ↗</a>}
    </section>
    <div className="kd-metrics" data-columns="4">
      <Metric label="Produtos" value={detail.usage.products} icon={<Package size={18}/>} detail={detail.usage.visible_products + " visíveis"} />
      <Metric label="Categorias" value={detail.usage.categories} icon={<Layers size={18}/>} />
      <Metric label="Imagens em uso" value={detail.usage.photos} icon={<Image size={18}/>} />
      <Metric label="Vitrine" value={detail.suspendedAt ? "Suspensa" : detail.published ? "Publicada" : "Não publicada"} icon={<StoreIcon size={18}/>} />
    </div>
    <section className="kd-panel control-report-summary">
      <h3>Conta e assinatura</h3>
      <dl className="control-detail-list">
        <div><dt>Modalidade</dt><dd>{detail.mode === "storefront" ? "Loja virtual" : "Catálogo"}</dd></div>
        <div><dt>Conta criada em</dt><dd>{date.format(new Date(detail.createdAt))}</dd></div>
        <div><dt>Assinatura</dt><dd>{detail.subscription ? subscriptions[detail.subscription.status] ?? detail.subscription.status : "Sem assinatura"}</dd></div>
        <div><dt>Valor mensal</dt><dd>{detail.subscription?.monthlyCents != null ? money(detail.subscription.monthlyCents) : "—"}</dd></div>
        <div><dt>Vigência registrada</dt><dd>{detail.subscription?.paidUntil ? date.format(new Date(detail.subscription.paidUntil)) : "—"}</dd></div>
      </dl>
    </section>
    <nav className="ctrl-report-segments vitrina-segments" aria-label="Seções da loja"><AnimatedBackground activeId={panel}>{(Object.keys(panelLabels) as (keyof typeof panelLabels)[]).map(key =>
      <button key={key} data-id={key} type="button" aria-pressed={panel === key} onClick={() => setPanel(key)}>{panelLabels[key]}</button>)}</AnimatedBackground></nav>
    {panel === "products" && <section><h3>Produtos</h3>
      {detail.usage.products > detail.products.length && <p>Exibindo os primeiros {detail.products.length} produtos por nome.</p>}
      <Registry columns={["Produto","Preço","Fotos","Visibilidade"]} empty="Nenhum produto cadastrado."
        rows={detail.products.map(p => ({id:p.id,sortValues:[p.name,p.sale_price_cents??p.price_cents,p.photos,p.visible?"Visível":"Oculto"],cells:[<ProductThumbnailLabel src={p.photo_url}>{p.name}</ProductThumbnailLabel>,money(p.sale_price_cents ?? p.price_cents),p.photos,p.visible ? "Visível" : "Oculto"]}))} />
    </section>}
    {panel === "charges" && <section><h3>Mensalidades recentes</h3><Charges stores={[store]} charges={detail.charges} /></section>}
    {panel === "upgrades" && <StoreUpgrades db={db} shop={detail.id}/>}
    {panel === "events" && <section><h3>Auditoria recente</h3><History stores={[store]} events={detail.events} /></section>}
  </div>;
}
