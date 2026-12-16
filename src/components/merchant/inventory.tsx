import { ResilientImage } from "../../features/storefront/shared/resilient-image";
import { Package } from "lucide-react";
import { UiIsland, Button, Badge, Card, DataList, Field, Input, PageHeader, State, Stack } from "../../ui";
import { EntityIdentity, WorkspaceActions } from "../../ui/patterns/layout";
import { productPhoto } from "../../lib/product-photo";
import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { InventoryMovement } from "./inventory-movement";
import type { MerchantProduct } from "./types";

type Adjustment = { id: string; variant_id: string; delta: number; balance: number; reason: string; created_at: string };

export function Inventory({ db, shop, products, refresh, notify }: {
  db: SupabaseClient; shop: string; products: MerchantProduct[];
  refresh: () => Promise<void>; notify: (message: string) => void;
}) {
  const [history, setHistory] = useState<Adjustment[]>([]);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState("");
  const [availability, setAvailability] = useState("all");
  const [visibleLimit, setVisibleLimit] = useState(100);
  const [historyError, setHistoryError] = useState("");
  const variants = products.flatMap(product => product.variants.map(variant => ({
    ...variant, thumbnail: productPhoto(product, variant), productName:product.name, variantName:variant.label, title: [product.name, variant.label, variant.sku].filter(Boolean).join(" · "),
  })));

  useEffect(() => {
    let active = true;
    void db.from("stock_adjustments").select("id,variant_id,delta,balance,reason,created_at")
      .eq("store_id", shop).order("created_at", { ascending: false }).limit(30).then(({ data, error }) => {
        if (active) {
          setHistory(data ?? []);
          setHistoryError(error ? "Não foi possível carregar as movimentações." : "");
        }
      });
    return () => { active = false; };
  }, [db, shop, busy]);

  const visible = variants.filter(variant => (availability === "all" || (variant.stock > 0) === (availability === "available")) && variant.title.toLocaleLowerCase("pt-BR").includes(filter.trim().toLocaleLowerCase("pt-BR")));
  const visiblePage = visible.slice(0, visibleLimit);
  const unavailable = variants.filter(variant => variant.stock === 0).length;
  const thumbnail=(src?:string|null)=><ResilientImage sources={src?[src]:[]} alt="" loading="lazy" className="pt-entity-image" fallback={<Package aria-hidden="true"/>}/>;
  return <UiIsland><Stack>
    <PageHeader title="Estoque" description={variants.length+" variações · "+unavailable+" sem estoque"} action={<Button variant="primary" disabled={!variants.length} onClick={()=>setOpen(true)}>Registrar movimentação</Button>}/>
    <Card title="Saldos por variação">
      <WorkspaceActions>{[["all","Todas"],["available","Em estoque"],["out","Sem estoque"]].map(([id,label])=><Button key={id} variant={availability===id?"primary":"secondary"} aria-pressed={availability===id} onClick={()=>{setAvailability(id);setVisibleLimit(100);}}>{label}</Button>)}</WorkspaceActions>
      <Field label="Buscar variações"><Input type="search" value={filter} onChange={event=>{setFilter(event.target.value);setVisibleLimit(100);}}/></Field>
      {visible.length?<><DataList caption="Saldos por variação" rows={visiblePage} rowKey={variant=>variant.id} columns={[
        {key:"product",label:"Produto e variação",render:variant=><EntityIdentity image={thumbnail(variant.thumbnail)} description={[variant.variantName,variant.sku].filter(Boolean).join(" · ")}>{variant.productName}</EntityIdentity>},
        {key:"stock",label:"Saldo",render:variant=><span className="pt-money">{variant.stock} un.</span>},
        {key:"status",label:"Disponibilidade",render:variant=><Badge tone={variant.stock>0?"success":"warning"}>{variant.stock>0?"Em estoque":"Sem estoque"}</Badge>}
      ]}/>{visible.length>visibleLimit&&<Button onClick={()=>setVisibleLimit(count=>count+100)}>Mostrar mais {Math.min(100,visible.length-visibleLimit)} de {visible.length} variações</Button>}</>:<State kind="empty" title={variants.length?"Nenhuma variação corresponde à busca.":"Nenhum produto cadastrado."} description="Cadastre um produto ou ajuste a busca para movimentar o estoque."/>}
    </Card>
    <InventoryMovement key={shop} db={db} shop={shop} variants={variants} open={open} busy={busy} setBusy={setBusy} onClose={()=>setOpen(false)} refresh={refresh} notify={notify}/>
    <Card title="Movimentações recentes">
      {historyError?<p role="alert" className="ui-field-error">{historyError}</p>:!history.length?<p className="ui-muted">Nenhuma movimentação registrada.</p>:<DataList caption="Movimentações recentes" rows={history} rowKey={entry=>entry.id} columns={[
       {key:"product",label:"Produto",render:entry=>{const variant=variants.find(item=>item.id===entry.variant_id);return <EntityIdentity image={thumbnail(variant?.thumbnail)} description={variant?.variantName}>{variant?.productName??"Variação removida"}</EntityIdentity>;}},
       {key:"date",label:"Data",render:entry=><time dateTime={entry.created_at}>{new Date(entry.created_at).toLocaleString("pt-BR")}</time>},
       {key:"delta",label:"Movimento",render:entry=><Badge tone={entry.delta>0?"success":"neutral"}>{entry.delta>0?"+":""}{entry.delta}</Badge>},
       {key:"balance",label:"Saldo",render:entry=>entry.balance},
       {key:"reason",label:"Motivo",render:entry=>entry.reason}
      ]}/>}
    </Card>
  </Stack></UiIsland>;
}
