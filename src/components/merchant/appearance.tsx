import { Link } from "@tanstack/react-router";
import { PreviewImage } from "../../features/security-foundation/private-preview";
import { LayoutOptions } from "./layout-options";
import { CatalogBuilderEditor } from "./catalog-builder";
import { builderTheme, type BuilderAppearance } from "../../features/storefront/config/builder";
import { StorefrontTypePicker } from "./storefront-type-picker";
import { StorefrontPreview } from "./storefront-preview";
import { getStoreDemo } from "../../features/storefront/demo/catalogs";
import { PremiumHomeEditor, PremiumCategoriesEditor } from "./premium-curation-editor";
import { isPremiumLayout } from "../../features/storefront/config/premium-curation";
import { ThemePicker } from "./theme-picker";
import { StorefrontSettingsEditor } from "./storefront-settings";
import { useState, useRef, useEffect, type ReactNode } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Eye, Image, LayoutGrid, Palette, Store, Upload, Monitor, Smartphone, Settings2, Type, ChevronRight, Save, Send, Layers, Tags } from "lucide-react";
import { type Catalog, type Theme } from "../../lib/catalog";
import { MediaField } from "../media-field";
import { PaletteEditor } from "./palette-editor";
import { BannerManager } from "./banner-manager";
import { Vitrine2SectionsEditor } from "./vitrine2-sections-editor";
import { ClassicoSectionsEditor } from "./classico-sections-editor";
import type { Category } from "./types";
import type { UpdateLayoutSettings } from "./layout-settings-patch";
import { UiIsland, Button, Badge, Card, Field, Input, PageHeader, Dialog, Notice, Skeleton, State } from "../../ui";


const sections=[
 {id:"layout",label:"Modelo",description:"Escolha o visual",Icon:LayoutGrid},
 {id:"structure",label:"Página inicial",description:"Monte sua página",Icon:Layers},
 {id:"categories",label:"Categorias",description:"Organize o menu da arara",Icon:Tags},
 {id:"brand",label:"Imagens",description:"Logo e banners",Icon:Image},
 {id:"colors",label:"Cores",description:"Cores da loja",Icon:Palette},
 {id:"fonts",label:"Letras e estilo",description:"Letras e botões",Icon:Type},
 {id:"content",label:"Mais detalhes",description:"Textos e fotos",Icon:Settings2},
 {id:"display",label:"O que mostrar",description:"Opções de compra",Icon:Eye},
 {id:"identity",label:"Minha marca",description:"Nome da loja",Icon:Store},
] as const;
type Group=typeof sections[number]["id"];

export function Appearance({db,catalog,categories=[],refresh=async()=>{},update,updateLayout,publish,save,dirty,loading,loadFailed,revision,saving=false,premiumOnly=false}:{
 db:SupabaseClient;catalog:Catalog;update:(values:Partial<Theme>)=>void;updateLayout:UpdateLayoutSettings;
 publish:()=>Promise<boolean>;save:()=>Promise<boolean>;dirty:boolean;loading:boolean;loadFailed:boolean;
 premiumOnly?:boolean;revision?:string;saving?:boolean;categories?:Category[];refresh?:()=>Promise<void>;
}){
 const {theme}=catalog;
 const isCatalog=catalog.sales_mode!=="storefront";
 const premium=isPremiumLayout(theme.layoutId);
 const effectiveTheme=builderTheme(theme,catalog.sales_mode);
 const updateAppearance=(values:Partial<Theme>)=>{if(!isCatalog){update(values);return;}const current=theme.settingsByLayout?.[theme.layoutId]?.builder??{};const patch:BuilderAppearance={...current.appearance};if(values.font!==undefined)patch.font=values.font;if(values.radius!==undefined)patch.radius=values.radius;if(values.buttonStyle!==undefined)patch.buttonStyle=values.buttonStyle;updateLayout(theme.layoutId,{builder:{...current,appearance:patch}});};
 const [loaded,setLoaded]=useState(false);
 useEffect(()=>{if(!loading&&!loadFailed)setLoaded(true);},[loading,loadFailed]);
 const waiting=loading&&!loaded,unavailable=loadFailed&&!loaded;
 const [uploading,setUploading]=useState<string[]>([]);
 const [categoryOverrides,setCategoryOverrides]=useState<Record<string,string|null>>({});
 const [view,setView]=useState<"desktop"|"mobile">("mobile");
 const [visualArea,setVisualArea]=useState("header"),[selecting,setSelecting]=useState(false);
 const [group,setGroup]=useState<Group>("layout"),[sheet,setSheet]=useState(false);
 const [builderTab,setBuilderTab]=useState<"home"|"style">("home");
 const [result,setResult]=useState<{kind:"saved"|"published"|"error";revision:string}>();
 const [operation,setOperation]=useState<"save"|"publish">();
 const running=useRef(false),previewRef=useRef<HTMLElement>(null),controlsRef=useRef<HTMLDivElement>(null);
 const currentRevision=revision??JSON.stringify(theme);
 const updateUpload=(area:string,busy:boolean)=>setUploading(current=>busy?[...new Set([...current,area])]:current.filter(item=>item!==area));
 const previewCovers:Record<string,string>={...catalog.categoryPhotos};
 for(const [name,cover] of Object.entries(categoryOverrides)){if(cover)previewCovers[name]=cover;else delete previewCovers[name];}
 const previewCatalog={...catalog,categoryPhotos:previewCovers,products:catalog.products.length?catalog.products:getStoreDemo(`~${theme.layoutId}`)?.products??[]};
 const blocked=(premiumOnly&&!premium)||saving||!!operation||uploading.length>0||!theme.name.trim()||loading||loadFailed;
 const choose=(id:Group)=>{setGroup(id);setSheet(false);};
 const openPreview=()=>previewRef.current?.scrollIntoView({block:"start",behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth"});
 async function perform(requested:"save"|"publish"){
  // Premium changes are live only after publishing the persisted theme.
  // The single save action must never leave the logo or rail in draft only.
  const kind=premium?"publish":requested;
  if(running.current||blocked)return false;
  running.current=true;setOperation(kind);
  try{const ok=await(kind==="save"?save():publish());setResult({kind:ok?(kind==="save"?"saved":"published"):"error",revision:currentRevision});return ok;}
  catch{setResult({kind:"error",revision:currentRevision});return false;}
  finally{running.current=false;setOperation(undefined);}
 }
 const premiumPublishAction=()=> <Button type="button" variant="primary" disabled={blocked} busy={operation==="publish"} onClick={()=>void perform("publish")}><Send aria-hidden="true"/>Salvar e publicar</Button>;
 const availableSections=sections.filter(item=>{
  if(premiumOnly&&!premium)return item.id==="layout";
  if(item.id==="categories")return premiumOnly&&premium;
  if(item.id==="content")return !premium&&theme.layoutId!=="colecoes";
  return true;
 });
 const selected=availableSections.find(item=>item.id===group)??availableSections[0]!;
 const navigation=(label:string)=><nav className="pt-editor-nav" aria-label={label}>{availableSections.map(({id,label,description,Icon})=><Button key={id} className="pt-editor-nav-item" aria-current={selected.id===id?"page":undefined} onClick={()=>choose(id)}><Icon className="pt-editor-icon" aria-hidden="true"/><span className="pt-editor-nav-copy"><strong>{label}</strong><small className="pt-editor-note">{description}</small></span><ChevronRight className="pt-editor-chevron" aria-hidden="true"/></Button>)}</nav>;
 const panel=(id:Group,children:ReactNode)=><section className="sc-editor-group" hidden={selected.id!==id} aria-label={sections.find(item=>item.id===id)!.label}>{children}</section>;
 return <UiIsland publicPreview={!waiting&&!unavailable&&(!premiumOnly||premium)?<StorefrontPreview key={theme.layoutId} catalog={previewCatalog} device={view} onVisualSelect={isCatalog&&!premium&&selecting?area=>{setVisualArea(area);setBuilderTab("style");choose("structure");setSelecting(false);requestAnimationFrame(()=>controlsRef.current?.scrollIntoView({block:"start",behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth"}));}:undefined}/>:undefined}>
 <div className="sc-editor" id="configuracao">
  <PageHeader title={premiumOnly?"Configurar Layout Premium":"Personalizar loja"} description={premiumOnly?"Escolha seu modelo, organize os produtos e categorias e personalize a marca.":"Escolha o que quer mudar e veja o resultado na prévia."} action={<div className="pt-editor-toolbar"><Badge tone={dirty?"warning":"neutral"}>{dirty?"Alterações pendentes":premium?(result?.kind==="published"&&result.revision===currentRevision?"Publicado":"Sem edições novas"):"Salvo"}</Badge>{premium?premiumPublishAction():<><Button disabled={blocked||!dirty} busy={operation==="save"} onClick={()=>void perform("save")}><Save aria-hidden="true"/>Salvar rascunho</Button><Button variant="primary" disabled={blocked} busy={operation==="publish"} onClick={()=>void perform("publish")}><Send aria-hidden="true"/>Publicar na loja</Button></>}</div>}/>
  {uploading.length>0&&<Notice announce title="Enviando imagens">Aguarde a conclusão dos uploads para salvar ou publicar.</Notice>}
  {result?.revision===currentRevision&&<Notice announce tone={result.kind==="error"?"danger":"success"} title={result.kind==="error"?"Não foi possível concluir. Confira o aviso e tente novamente.":result.kind==="published"?"Publicado com sucesso":"Rascunho salvo com sucesso"}>{result.kind==="saved"?"A loja pública não foi alterada. Publique quando estiver pronta.":result.kind==="published"?"A publicação foi confirmada no servidor.":undefined}</Notice>}
  {loaded&&loadFailed&&<Notice tone="danger" announce title="Não foi possível atualizar todos os dados"><Button onClick={()=>void refresh()}>Tentar novamente</Button></Notice>}
  {waiting?<Card><Skeleton label="Carregando configurações e produtos"/></Card>:unavailable?<State kind="error" title="Não foi possível carregar a vitrine" description="Tente novamente antes de editar a aparência." action={<Button onClick={()=>void refresh()}>Tentar novamente</Button>}/>:<div className="sc-editor-grid">
   <div className="sc-editor-sidebar">{navigation("Seções de aparência")}</div>
   <div className="sc-editor-controls" ref={controlsRef}>
    <div className="sc-editor-mobile-nav"><Button className="pt-editor-group-trigger" onClick={()=>setSheet(true)} aria-expanded={sheet}><selected.Icon aria-hidden="true"/>{selected.label}<ChevronRight aria-hidden="true"/></Button>{(!premiumOnly||premium)&&<Button onClick={openPreview}><Eye aria-hidden="true"/>Prévia</Button>}</div>
    <Dialog title="Seções de aparência" variant="sheet" open={sheet} onClose={()=>setSheet(false)}>{navigation("Escolher configuração")}</Dialog>
    <fieldset className="pt-editor-fields" disabled={!!operation||saving}><legend className="ui-sr-only">Editar aparência da loja</legend>
    {panel("layout",<Card title="Escolha o modelo da sua loja" description="Você pode trocar de modelo sem perder suas personalizações."><ThemePicker theme={theme} update={update} scope={premiumOnly?"premium":"legacy"}/>
    {!premiumOnly&&<Link className="pt-editor-demo" to="/painel" search={{secao:"layout-premium"}}>Configurar layouts Premium<ChevronRight aria-hidden="true"/></Link>}
    {(!premiumOnly||premium)&&<><Button onClick={openPreview}><Eye aria-hidden="true"/>Ver prévia na minha vitrine</Button><Button variant={premiumOnly?"primary":"secondary"} onClick={()=>choose("structure")}>Montar página inicial<ChevronRight aria-hidden="true"/></Button></>}</Card>)}
    {panel("brand",<Card title="Imagens da sua loja" description="Troque sua marca e as fotos grandes que aparecem na vitrine."><div className="pt-editor-media"><div className="pt-editor-logo">{theme.logo?<PreviewImage src={theme.logo} alt="Logo atual" className="pt-editor-media-image"/>:<Image aria-hidden="true"/>}</div><MediaField foundation db={db} shop={catalog.id} area="logo" label={<><Upload aria-hidden="true"/>Enviar logo</>} onUploadChange={busy=>updateUpload("logo",busy)} onUploaded={([url])=>update({logo:url})}/>{theme.logo&&<Button onClick={()=>update({logo:undefined})}>Remover logo</Button>}</div>{theme.layoutId==="vitrine2"?<Button onClick={()=>choose("content")}>Trocar imagens dos banners <ChevronRight aria-hidden="true"/></Button>:<BannerManager key={theme.layoutId} db={db} shop={catalog.id} theme={theme} update={update} updateLayout={updateLayout} independent={isCatalog||premium} onUploadChange={busy=>updateUpload("banners",busy)}/>}<p className="pt-editor-note">{premium?"Use Salvar e publicar para atualizar a logo e as imagens na loja pública.":"As imagens mudam na prévia. Use Publicar na loja quando terminar."}</p>{premium&&premiumPublishAction()}</Card>)}
    {panel("colors",<Card title="Cores da loja" description="Escolha uma combinação pronta ou crie a sua."><PaletteEditor theme={theme} update={update}/></Card>)}
    {panel("fonts",<Card title="Letras e estilo" description="Escolha a aparência dos textos, produtos e botões."><StorefrontTypePicker theme={effectiveTheme} update={updateAppearance}/></Card>)}
    {panel("categories",premium&&premiumOnly?<PremiumCategoriesEditor catalog={catalog} categories={categories} updateLayout={updateLayout}/>:null)}
    {panel("structure",<>{premiumOnly&&premium?<><PremiumHomeEditor catalog={catalog} categories={categories} updateLayout={updateLayout}/>{premiumPublishAction()}</>:premium?<Card title="Vitrine Premium" description="Organize a arara na página exclusiva de layouts Premium."><Link className="pt-editor-demo" to="/painel" search={{secao:"layout-premium"}}>Configurar página inicial e categorias <ChevronRight aria-hidden="true"/></Link></Card>:isCatalog?<CatalogBuilderEditor key={theme.layoutId} theme={theme} updateLayout={updateLayout} selectedElement={visualArea} onElementChange={setVisualArea} previewDevice={view} onPreviewDeviceChange={setView} tab={builderTab} onTabChange={setBuilderTab}/>:<LayoutOptions theme={theme} updateLayout={updateLayout}/>} {isCatalog&&!premium&&<details className="pt-editor-disclosure"><summary>Mais opções de produtos</summary><LayoutOptions theme={theme} updateLayout={updateLayout} builderEnabled/></details>}</>)}
    {panel("content",<>{theme.layoutId==="classico"&&<ClassicoSectionsEditor db={db} catalog={catalog} categories={categories} updateLayout={updateLayout} refresh={refresh} overrides={categoryOverrides} onCoverChanged={(name,photo)=>setCategoryOverrides(previous=>({...previous,[name]:photo}))} onUploadChange={updateUpload}/>}
    {theme.layoutId==="vitrine2"&&<Vitrine2SectionsEditor db={db} catalog={catalog} categories={categories} updateLayout={updateLayout} refresh={refresh} overrides={categoryOverrides} onCoverChanged={(name,photo)=>setCategoryOverrides(previous=>({...previous,[name]:photo}))} onUploadChange={updateUpload} publish={()=>perform("publish")} saving={saving||!!operation} uploading={uploading.length>0}/>}</>)}
    {panel("display",<StorefrontSettingsEditor mode={catalog.sales_mode} settings={theme.settings} onChange={settings=>update({settings})}/>)}
    {panel("identity",<Card title="Dados da sua marca" description="O nome e o tipo de produto que você vende."><Field label="Nome"><Input value={theme.name} onChange={e=>update({name:e.target.value})}/></Field><Field label="O que você vende?"><Input value={theme.segment??""} onChange={e=>update({segment:e.target.value})}/></Field></Card>)}
    </fieldset>
   </div>
   <aside className="sc-editor-preview" ref={previewRef} aria-label="Prévia da vitrine"><Card title="Prévia da vitrine" description={premium?"Confira as alterações e use Salvar e publicar para atualizar a loja.":"Alterações em tempo real. Não publica automaticamente."}>
    <div className="pt-editor-device-group" role="group" aria-label="Formato da prévia">{(["mobile","desktop"] as const).map(device=><Button key={device} className="pt-editor-device" aria-pressed={view===device} onClick={()=>setView(device)}>{device==="mobile"?<Smartphone aria-hidden="true"/>:<Monitor aria-hidden="true"/>}{device==="mobile"?"Celular":"Computador"}</Button>)}</div>
    {isCatalog&&!premium&&!premiumOnly&&<><Button type="button" aria-pressed={selecting} onClick={()=>setSelecting(value=>!value)}>{selecting?"Cancelar":"Clique na prévia para editar"}</Button>{selecting&&<p className="ui-muted">Toque ou clique na parte da loja que deseja mudar.</p>}</>}
    {premiumOnly&&!premium?<Notice title="Escolha um modelo Premium">A prévia da sua loja aparecerá aqui após a seleção.</Notice>:null}
    {(!premiumOnly||premium)&&!catalog.products.length&&<Notice title="Exemplo de produtos">A prévia usa produtos de demonstração, pois sua vitrine ainda não possui produtos visíveis.</Notice>}
    {(!premiumOnly||premium)&&<div className="pt-editor-preview-window" data-view={view} role="region" tabIndex={0} aria-label="Prévia do layout selecionado"><slot name="public-preview"/></div>}
   </Card></aside>
  </div>}
 </div></UiIsland>;
}
