import {useActionLock} from "../../lib/action-lock";
import {ActionFeedback} from "../../ui/primitives/surface";
import {useActionNotification as useFeedbackNotification} from "../../lib/action-feedback-state";
import { useMemo, useState, type FormEvent } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Pencil, Trash2, Tags } from "lucide-react";
import type { Category, MerchantProduct } from "./types";
import { ResilientImage } from "../../features/storefront/shared/resilient-image";
import { UiIsland, Button, Card, DataList, Field, Input, PageHeader, State, Dialog, Stack } from "../../ui";
import { EntityIdentity, WorkspaceActions, WorkspaceForm, ActionMenu } from "../../ui/patterns/layout";
import { Subcategories } from "./subcategories";
import { productPhotoSources } from "../../lib/product-photo";
import { MediaField } from "../media-field";
import { PreviewImage } from "../../features/security-foundation/private-preview";

export function Categories({ db, shop, categories, products, productCountsReady, removeCategory, refresh, notify }: {
  db: SupabaseClient; shop: string; categories: Category[]; products: (Pick<MerchantProduct,"category_id"|"photos"> & { variants: Pick<MerchantProduct["variants"][number],"photo">[] })[]; productCountsReady: boolean;
  removeCategory:(id:string)=>void; refresh: () => Promise<boolean>; notify: (message: string) => void;
}) {
  const feedbackNotify=useFeedbackNotification();
  const [search, setSearch] = useState("");
  const [action, setAction] = useState<{ type: "new" } | { type: "edit" | "delete"; category: Category }>();
  const [busy, setBusy] = useState(false);
  const [photo, setPhoto] = useState<string|null>(null);
  const [uploading, setUploading] = useState(false);
  const lock=useActionLock();
  const [error, setError] = useState("");
  const filtered = categories.filter(item => item.name.toLocaleLowerCase("pt-BR").includes(search.trim().toLocaleLowerCase("pt-BR")));
  const name = action && "category" in action ? action.category.name : "";
  const covers=useMemo(()=>{
    const photos=new Map<string,string[]>();
    for (const category of categories) if (category.photo) photos.set(category.id, [category.photo]);
    for (const product of products) {
      if (!product.category_id) continue;
      const sources = photos.get(product.category_id) ?? [];
      if (sources.length >= 4) continue;
      const candidates = [...new Set([...sources, ...productPhotoSources(product)])].slice(0, 4);
      if (candidates.length) photos.set(product.category_id, candidates);
    }
    return photos;
  },[categories,products]);
  const counts=useMemo(()=>{
    const amounts=new Map<string,number>();
    for(const product of products)if(product.category_id)amounts.set(product.category_id,(amounts.get(product.category_id)??0)+1);
    return amounts;
  },[products]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!action || busy || uploading) return;
    const newName = String(new FormData(event.currentTarget).get("name") ?? "").trim();
    if (action.type !== "delete" && !newName) { setError("Informe o nome da categoria."); return; }
    if(!lock.acquire())return;
    setBusy(true);
    setError("");
    try {
      // This one store-locked SQL writer performs the current Adão entitlement
      // check and the category mutation in the SAME transaction.
      // Deleting is permitted even after a legitimate capacity downgrade.
      const args={
        shop,mutation:action.type,
        category_id:action.type==="new"?null:action.category.id,
        category_name:action.type==="delete"?null:newName,
      };
      const photoChanged=action.type!=="delete"&&photo!==(action.type==="new"?null:action.category.photo??null);
      const {error}=photoChanged
        ? await db.rpc("commercial_category_mutation_with_photo",{...args,category_photo:photo})
        : await db.rpc("commercial_category_mutation",args);
      if (error) {
        setError(error.code === "23503" ? "Não foi possível excluir a categoria. Atualize a página e tente novamente." :
          error.message?.startsWith("COMMERCIAL_CATEGORY_RIGHT_DENIED")?
          "O contrato da loja não permite aumentar ou editar categorias neste momento.":
          "Não foi possível salvar a alteração.");
        return;
      }
      if(action.type==="delete")removeCategory(action.category.id);
      setAction(undefined);
      notify(action.type === "delete" ? "Categoria excluída." : "Categoria salva.");
      await refresh();
    } catch { setError("Não foi possível salvar a alteração. Tente novamente."); } finally { lock.release();setBusy(false); }
  }

  return <UiIsland><Stack>
    <PageHeader title="Categorias" description="Encontre e organize os produtos de cada categoria." action={<Button variant="primary" onClick={()=>{setError("");setPhoto(null);setAction({type:"new"});}}>Nova categoria</Button>}/>
    <Card><Field label="Buscar categorias"><Input type="search" value={search} onChange={event=>setSearch(event.target.value)}/></Field>
      {filtered.length?<DataList caption="Lista de categorias" rows={filtered} rowKey={category=>category.id} columns={[
        {key:"name",label:"Categoria",render:category=><EntityIdentity image={<ResilientImage sources={covers.get(category.id)??[]} alt="" loading="lazy" className="pt-entity-image" fallback={<Tags aria-hidden="true"/>}/>} description={category.photo?"Foto da categoria":covers.has(category.id)?"Foto de produto relacionado":"Sem imagem disponível"}>{category.name}</EntityIdentity>},
        {key:"products",label:"Produtos",render:category=>productCountsReady?counts.get(category.id)??0:<span aria-label="Contagem indisponível">—</span>},
        {key:"actions",label:"Ações",render:category=><ActionMenu label={"Gerenciar "+category.name}><Button onClick={()=>{setError("");setPhoto(category.photo??null);setAction({type:"edit",category});}}><Pencil aria-hidden="true"/>Editar</Button><Button variant="danger" onClick={()=>{setError("");setAction({type:"delete",category});}}><Trash2 aria-hidden="true"/>Excluir</Button></ActionMenu>}
      ]}/>:<State kind="empty" title={search.trim()?"Nenhuma categoria corresponde à busca.":"Nenhuma categoria cadastrada"} description={search.trim()?"Experimente outro termo de busca.":"Crie uma categoria para organizar os produtos da loja."}/>}
    </Card>
    <Subcategories db={db} shop={shop} categories={categories} refresh={refresh} notify={notify}/>
    {action&&<Dialog open description={action.type==="delete"?"Revise a categoria antes de excluir.":"Organize os produtos da loja por categoria."} title={action.type==="new"?"Nova categoria":action.type==="edit"?"Editar categoria":"Excluir categoria"} busy={busy||uploading} onClose={()=>{if(!busy&&!uploading)setAction(undefined);}}>
      <WorkspaceForm onSubmit={submit}>{action.type==="delete"?<p>Excluir a categoria <strong>{name}</strong>? As subcategorias serão removidas; os produtos permanecerão cadastrados, sem categoria.</p>:<>
          <Field label="Nome"><Input name="name" required maxLength={100} defaultValue={name} disabled={busy}/></Field>
          <div className="pt-editor-stack">
            <strong>Foto da categoria (opcional)</strong>
            <div className="pt-editor-category">
              <div className="pt-editor-category-image">{photo?<PreviewImage className="pt-editor-media-image" src={photo} alt="Foto selecionada da categoria"/>:<Tags aria-hidden="true"/>}</div>
              <div className="pt-editor-stack">
                <small className="pt-editor-note">A foto acompanha a categoria nos layouts da loja.</small>
                {busy?<span role="status">Salvando categoria…</span>:<MediaField foundation db={db} shop={shop} area="product" count={1} label={photo?"Trocar foto":"Adicionar foto"} onUploadChange={setUploading} onUploaded={urls=>{if(urls[0])setPhoto(urls[0]);}}/>}
                {photo&&<Button disabled={busy||uploading} onClick={()=>setPhoto(null)}><Trash2 size={16} aria-hidden="true"/>Remover foto</Button>}
              </div>
            </div>
          </div>
        </>}
        <ActionFeedback notify={feedbackNotify} kind="error" className="ui-field-error" message={error}/>
        <WorkspaceActions><Button disabled={busy||uploading} onClick={()=>setAction(undefined)}>Cancelar</Button><Button type="submit" variant={action.type==="delete"?"danger":"primary"} busy={busy} disabled={uploading}>{busy?(action.type==="delete"?"Excluindo…":"Salvando…"):action.type==="delete"?"Excluir":"Salvar categoria"}</Button></WorkspaceActions>
      </WorkspaceForm>
    </Dialog>}
  </Stack></UiIsland>;
}
