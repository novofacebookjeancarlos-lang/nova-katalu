import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Image, Package, Store, Users } from "lucide-react";
import { AnimatedBackground } from "../../ui/vitrina/motion/animated-background";
import { Metric,LoadingState } from "../../ui/vitrina/dashboard";
import { Registry } from "./views";

export const detailHref = (slug: string) => "/control?" + new URLSearchParams({ secao: "lojas", loja: slug });
const number = new Intl.NumberFormat("pt-BR");

type AccountRank = { id: string; email: string | null; stores: number; products: number; photos: number };
type StoreRank = { slug: string; name: string; email: string | null; products: number; photos: number; categories: number };
type PlatformUsage = {
  clients: number; accounts: number; products: number; photos: number; published: number;
  byProducts: AccountRank[]; byPhotos: AccountRank[]; stores: StoreRank[];
};

export function PlatformInsights({ db, overview = false }: { db: SupabaseClient; overview?: boolean }) {
  const [usage, setUsage] = useState<PlatformUsage>();
  const [retry,setRetry]=useState(0);
  const [failed, setFailed] = useState(false);
  const [ranking, setRanking] = useState<"byProducts" | "byPhotos">("byProducts");
  useEffect(() => {
    let active = true;
    setFailed(false);setUsage(undefined);
    void Promise.resolve(db.rpc("control_usage")).then(({ data, error }) => {
      if (active && !error && data) setUsage(data);
      else if (active) setFailed(true);
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [db,retry]);
  if (failed) return <div className="ctrl-report-error"><p role="alert">Não foi possível consultar o uso da plataforma.</p><button type="button" className="control-secondary" onClick={()=>setRetry(n=>n+1)}>Tentar novamente</button></div>;
  if (!usage) return <LoadingState label="Consultando uso da plataforma"/>;

  return <div className="control-report">
    <div className="kd-metrics" data-columns="4">
      <Metric label="Clientes com loja" value={usage.clients} icon={<Users size={18}/>} detail={number.format(usage.accounts) + " contas cadastradas"} />
      <Metric label="Lojas publicadas" value={usage.published} icon={<Store size={18}/>} detail="Publicadas e sem suspensão" />
      <Metric label="Produtos" value={usage.products} icon={<Package size={18}/>} detail="Visíveis e ocultos" />
      <Metric label="Imagens em uso" value={usage.photos} icon={<Image size={18}/>} detail="URLs distintas dentro de cada loja" />
    </div>
    {overview ? <a href="/control?secao=uso">Ver os rankings de uso</a> : <>
      <section aria-labelledby="ranking-heading">
        <h2 id="ranking-heading">Clientes com maior uso</h2>
        <div className="ctrl-report-segments vitrina-segments" role="group" aria-label="Ordenar por"><AnimatedBackground activeId={ranking}>{(["byProducts","byPhotos"] as const).map(id=><button key={id} type="button" data-id={id} aria-pressed={ranking===id} onClick={()=>setRanking(id)}>{id==="byProducts"?"Quantidade de produtos":"Quantidade de imagens"}</button>)}</AnimatedBackground></div>
        <Registry label="Clientes com maior uso" key={ranking} columns={["Cliente", "Lojas", "Produtos", "Imagens"]} empty="Nenhum cliente com loja cadastrada."
          rows={usage[ranking].map(row => ({id: row.id, sortValues:[row.email??"",row.stores,row.products,row.photos], cells: [row.email ?? "Conta sem e-mail", number.format(row.stores), number.format(row.products), number.format(row.photos)]}))} />
      </section>
      <section aria-labelledby="stores-ranking">
        <h2 id="stores-ranking">Lojas com mais imagens</h2>
        <Registry label="Lojas com mais imagens" columns={["Loja", "Proprietário", "Produtos", "Imagens", "Categorias"]} empty="Nenhuma loja cadastrada."
          rows={usage.stores.map(row => ({id: row.slug, sortValues:[row.name,row.email??"",row.products,row.photos,row.categories], cells: [<a href={detailHref(row.slug)}>{row.name}</a>, row.email, number.format(row.products), number.format(row.photos), number.format(row.categories)]}))} />
      </section>
    </>}
  </div>;
}
