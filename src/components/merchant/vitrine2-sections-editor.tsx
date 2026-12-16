import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Image, LayoutTemplate, Trash2 } from "lucide-react";
import type { Catalog } from "../../lib/catalog";
import type { LayoutSettings } from "../../features/storefront/config/layout-settings";
import type { UpdateLayoutSettings } from "./layout-settings-patch";
import type { Category } from "./types";
import { getVitrine2SectionBanners, type V2BannerSection, type V2BannerDevice } from "../../features/storefront/config/banners";
import { categoryImageSources } from "../../features/storefront/shared/resilient-image";
import { PreviewImage } from "../../features/security-foundation/private-preview";
import { MediaField } from "../media-field";
import { Button, Input, Select } from "../../ui";

const bannerPositions: {id:V2BannerSection;title:string;hint:string}[] = [
  {id:"hero",title:"1. Banner principal (topo)",hint:"Primeira faixa da página, logo depois do cabeçalho."},
  {id:"middle",title:"2. Banner entre coleções",hint:"Aparece depois da quarta coleção de produtos, ou após as coleções disponíveis."},
  {id:"bottom",title:"3. Banner final da página",hint:"Aparece após as coleções, antes das informações finais."},
];
const devices: {id:V2BannerDevice;title:string;hint:string}[] = [
  {id:"desktop",title:"Computador",hint:"Horizontal · sugestão 1536 × 576 px"},
  {id:"mobile",title:"Celular",hint:"Vertical · sugestão 800 × 1000 px"},
];
const titles: {key:keyof LayoutSettings;title:string;placeholder:string;max:number}[] = [
  {key:"launchTitle",title:"Título dos produtos em destaque",placeholder:"Lançamentos",max:80},
  {key:"launchSubtitle",title:"Subtítulo dos produtos",placeholder:"Opcional",max:140},
  {key:"categoryTitle",title:"Título dos departamentos",placeholder:"Compre por categoria",max:80},
  {key:"collectionTitle",title:"Título das coleções",placeholder:"Coleções",max:80},
  {key:"collectionLinkLabel",title:"Texto do botão nas coleções",placeholder:"VER COLEÇÃO",max:40},
];
const switches: {key:keyof LayoutSettings;title:string;hint:string}[] = [
  {key:"showCollectionTiles",title:"Mostrar cartões grandes de coleções",hint:"Com imagens de categorias."},
  {key:"showCategoryRows",title:"Mostrar produtos divididos por categoria",hint:"Uma prateleira para cada categoria."},
  {key:"showShippingBlock",title:"Mostrar informações de entrega",hint:"Usa os dados de entrega cadastrados."},
  {key:"showFaqBlock",title:"Mostrar perguntas frequentes",hint:"Usa as respostas configuradas nos dados da loja."},
];

export function Vitrine2SectionsEditor({
  db, catalog, categories, updateLayout, refresh, overrides, onCoverChanged, onUploadChange,
  publish, saving=false, uploading=false,
}: {
  db:SupabaseClient;
  catalog:Catalog;
  categories:Category[];
  updateLayout:UpdateLayoutSettings;
  refresh:()=>Promise<void>;
  overrides:Record<string,string|null>;
  onCoverChanged:(name:string,photo:string|null)=>void;
  onUploadChange:(id:string,busy:boolean)=>void;
  publish:()=>Promise<boolean>;
  saving?:boolean;
  uploading?:boolean;
}) {
  const [savingCategory,setSavingCategory]=useState<string>();
  const [categoryError,setCategoryError]=useState<Record<string,string>>({});
  const [filter,setFilter]=useState("");
  const [availableCoupons,setAvailableCoupons]=useState<Array<{
    code:string;kind:"percent"|"fixed";value:number;minimum_cents:number;
    first_purchase_only:boolean;active:boolean;starts_at:string;ends_at:string|null;
  }>>([]);
  const [couponLoadError,setCouponLoadError]=useState(false);
  useEffect(()=>{
    if(catalog.sales_mode!=="storefront") {setAvailableCoupons([]);return;}
    let active=true;
    setCouponLoadError(false);
    void db.from("merchant_coupons")
      .select("code,kind,value,minimum_cents,first_purchase_only,active,starts_at,ends_at")
      .eq("store_id",catalog.id).order("created_at",{ascending:false}).limit(100)
      .then(({data,error})=>{
        if(!active)return;
        if(error){setCouponLoadError(true);setAvailableCoupons([]);return;}
        setAvailableCoupons((data??[]).filter(coupon=>coupon.active && Date.parse(coupon.starts_at)<=Date.now()
          && (!coupon.ends_at || Date.parse(coupon.ends_at)>Date.now())));
      });
    return ()=>{active=false;};
  },[db,catalog.id,catalog.sales_mode]);
  const {theme}=catalog;
  const current=theme.settingsByLayout?.vitrine2;
  function save(values:Partial<LayoutSettings>) {
    updateLayout("vitrine2", values);
  }
  function saveBanner(section:V2BannerSection,device:V2BannerDevice,url:string) {
    const key=`${section}${device==="desktop"?"Desktop":"Mobile"}` as keyof LayoutSettings;
    save({[key]:url});
  }
  async function saveCover(category:Category,photo:string|null) {
    if(savingCategory)return;
    setSavingCategory(category.id);
    onUploadChange("v2-category-save",true);
    setCategoryError(prev=>({...prev,[category.id]:""}));
    try {
      const {data,error}=await db.rpc("commercial_category_mutation_with_photo",{
        shop:catalog.id,mutation:"edit",category_id:category.id,category_name:null,category_photo:photo
      });
      if(error||!data)throw new Error("Não foi possível salvar a capa.");
      onCoverChanged(category.name,photo);
      await refresh();
    } catch {
      setCategoryError(prev=>({...prev,[category.id]:"Não foi possível salvar esta imagem. Tente novamente."}));
    } finally {
      setSavingCategory(undefined);
      onUploadChange("v2-category-save",false);
    }
  }
  const names=new Set(catalog.products.map(p=>p.category).filter(Boolean));
  const visible=categories.filter(c=>names.has(c.name)&&c.name.toLowerCase().includes(filter.trim().toLowerCase()));
  return <section className="pt-editor-panel" id="edit-v2-sections" aria-label="Editar seções da Vitrine V2">
    <h2 className="pt-editor-panel-title"><LayoutTemplate className="pt-editor-panel-icon" aria-hidden="true"/> Editar a página da Vitrine V2</h2>
    <p className="ui-muted">Esses campos aparecem apenas neste layout. Cada parte da loja tem suas próprias imagens e textos. As alterações são exibidas na prévia; clique em publicar para atualizar o site.</p>
    <div className="pt-editor-media-actions">
      <Button variant="primary" disabled={saving||uploading||!theme.name.trim()} onClick={()=>void publish()}>Salvar e publicar Vitrine V2</Button>
    </div>
    <h3 className="pt-editor-legend">Topo da loja — exclusivo da Vitrine V2</h3>
    <p className="ui-muted">Personalize o cabeçalho escuro, a mensagem superior e as informações de atendimento. Descontos, cupons, frete grátis e parcelamento financeiro serão configurados em Vendas, com validação no checkout; estes campos não criam promoções.</p>
    <div className="pt-editor-form-grid">
      <label className="pt-editor-label">Mensagem da faixa superior
        <Input type="text" maxLength={140}
          placeholder="Ex.: Conheça nossa nova coleção"
          value={current?.v2TopMessage??""}
          onChange={e=>save({v2TopMessage:e.target.value})}/>
      </label>
      <label className="pt-editor-label">Prazo de postagem (opcional)
        <Input type="text" maxLength={70} placeholder="Ex.: Postagem em até 24 horas"
          value={current?.v2DispatchMessage??""}
          onChange={e=>save({v2DispatchMessage:e.target.value})}/>
      </label>
      {([
        ["v2TopBackground","Fundo da faixa superior","#191b20"],
        ["v2HeaderBackground","Fundo do cabeçalho","#2d3139"],
        ["v2HeaderAccent","Destaques e botão de busca","#00df8b"],
      ] as const).map(([key,label,initial])=><label className="pt-editor-label" key={key}>{label}
        <Input className="pt-editor-color-input" type="color" value={current?.[key]??initial}
          onChange={e=>save({[key]:e.target.value})}/>
      </label>)}
    </div>
    <h3 className="pt-editor-legend">Informações exibidas abaixo da oferta</h3>
    <p className="ui-muted">Os indicadores de retirada, pagamento e trocas só aparecem quando a própria loja possui a respectiva configuração. O prazo de postagem é informado pelo lojista.</p>
    <div className="pt-editor-stack">
      {([
        ["v2ShowDispatch","Prazo de postagem","Exibe o prazo digitado acima."],
        ["v2ShowPickup","Retirada","Exibe se retirada estiver configurada."],
        ["v2ShowPayment","Pagamento","Exibe a informação de checkout na loja virtual."],
        ["v2ShowReturns","Trocas e devoluções","Exibe se a política estiver cadastrada."],
      ] as const).map(([key,label,hint])=><label key={key} className="pt-editor-switch">
        <input className="ui-choice-input" type="checkbox" checked={current?.[key]!==false}
          onChange={e=>save({[key]:e.target.checked})}/>
        <span><strong>{label}</strong><small className="pt-editor-note">{hint}</small></span>
      </label>)}
    </div>
    <h3 className="pt-editor-legend">Oferta e cupom do topo — valor real no checkout</h3>
    <p className="ui-muted">Escolha um cupom que já exista em Campanhas e cupons. Esta vitrine apenas divulga uma oferta ativa e verificada pelo servidor: descontos, condições e limites continuam calculados pelo checkout. Nenhum desconto é criado aqui.</p>
    {catalog.sales_mode==="storefront"?<div className="pt-editor-form-grid">
      <label className="pt-editor-label">Cupom em destaque na Vitrine V2
        <Select value={current?.v2FeaturedCoupon??""}
          onChange={event=>save({v2FeaturedCoupon:event.target.value})}>
          <option value="">Sem oferta de cupom no topo</option>
          {!!current?.v2FeaturedCoupon && !availableCoupons.some(item=>item.code===current.v2FeaturedCoupon) &&
            <option value={current.v2FeaturedCoupon} disabled>{current.v2FeaturedCoupon} — não disponível ou inativo</option>}
          {availableCoupons.map(item=><option key={item.code} value={item.code}>
            {item.code} · {item.kind==="percent"?item.value+"%":(item.value/100).toLocaleString("pt-BR",{style:"currency",currency:"BRL"})}
            {item.first_purchase_only?" · Primeira compra":""}
            {item.minimum_cents>0?" · Mínimo "+(item.minimum_cents/100).toLocaleString("pt-BR",{style:"currency",currency:"BRL"}):""}
          </option>)}
        </Select>
      </label>
      <p className="ui-muted">Se o cupom expirar, atingir o limite, for desativado ou perder validade, a divulgação é automaticamente ocultada. O comprador recebe a oferta somente quando elegível.</p>
      {couponLoadError&&<p className="ui-field-error" role="alert">Não foi possível carregar os cupons. Confira em Campanhas e cupons.</p>}
      {!couponLoadError&&!availableCoupons.length&&<p className="ui-muted">Não há cupons ativos disponíveis. Crie e ative um em Campanhas e cupons.</p>}
    </div>:<p className="ui-muted">Ofertas com cupom ficam disponíveis na Loja Virtual. O catálogo terá regras próprias de desconto para pedidos sem pagamento online, na próxima etapa.</p>}
    <h3 className="pt-editor-legend">Banners por posição da página</h3>
    <p className="ui-muted">Configure cada posição individualmente. Computador e celular nunca compartilham banner: se uma posição estiver vazia num dispositivo, ela não aparece nele. Até 5 MB por imagem.</p>
    <div className="pt-editor-stack">
      {bannerPositions.map(position=><section key={position.id} className="pt-editor-media-card" aria-label={position.title}>
        <header className="pt-editor-stack"><strong>{position.title}</strong><small className="pt-editor-note">{position.hint}</small></header>
        <div className="pt-editor-form-grid">
          {devices.map(device=>{
            const image=getVitrine2SectionBanners(theme,position.id,device.id)[0];
            return <div className="pt-editor-media-card" key={device.id} data-device={device.id}>
              <strong>{device.title}</strong><small className="pt-editor-note">{device.hint}</small>
              <div className="pt-editor-banner-thumb">
                {image?<PreviewImage className="pt-editor-media-image" src={image} alt={position.title+" para "+device.title}/>:
                  <span><Image size={21} aria-hidden="true"/> Sem banner para {device.title.toLowerCase()}</span>}
              </div>
              <div className="pt-editor-media-actions">
                <MediaField foundation db={db} shop={catalog.id} area="product"
                  label={image?"Trocar banner":"Adicionar banner"}
                  onUploadChange={busy=>onUploadChange("v2-"+position.id+"-"+device.id,busy)}
                  onUploaded={urls=>{if(urls[0])saveBanner(position.id,device.id,urls[0]);}}/>
                {image&&<Button type="button"
                  onClick={()=>saveBanner(position.id,device.id,"")}>
                  <Trash2 size={16} aria-hidden="true"/> Remover
                </Button>}
              </div>
            </div>;
          })}
        </div>
      </section>)}
    </div>
    <h3 className="pt-editor-legend">Textos e títulos de cada seção</h3>
    <div className="pt-editor-form-grid">
      {titles.filter(({key})=>catalog.sales_mode==="storefront"||!catalog.theme.settingsByLayout?.vitrine2?.builder?.home||!["launchTitle","categoryTitle"].includes(key)).map(({key,title,placeholder,max})=><label className="pt-editor-label" key={key}>{title}
        <Input maxLength={max} value={String(current?.[key]??"")} placeholder={placeholder}
          onChange={e=>save({[key]:e.target.value})}/>
      </label>)}
    </div>
    <h3 className="pt-editor-legend">Mostrar ou ocultar seções</h3>
    <p className="ui-muted">Para mudar a ordem dos blocos principais, utilize também “Configurações deste layout” mais abaixo.</p>
    <div className="pt-editor-stack">
      {switches.filter(({key})=>catalog.sales_mode==="storefront"||!catalog.theme.settingsByLayout?.vitrine2?.builder?.home||key==="showCollectionTiles").map(({key,title,hint})=><label key={key} className="pt-editor-switch">
        <input className="ui-choice-input" type="checkbox" checked={current?.[key]!==false}
          onChange={e=>save({[key]:e.target.checked})}/>
        <span><strong>{title}</strong><small className="pt-editor-note">{hint}</small></span>
      </label>)}
    </div>
    <h3 className="pt-editor-legend">Imagens dos departamentos e das coleções</h3>
    <p className="ui-muted">Escolha uma foto para cada categoria cadastrada. Quando não houver capa própria, a vitrine utiliza uma foto de produto da mesma categoria.</p>
    <label className="pt-editor-label">Buscar categoria
      <Input type="search" value={filter} onChange={e=>setFilter(e.target.value)}
        placeholder="Pesquisar departamento…"/>
    </label>
    <div className="pt-editor-stack">
      {visible.map(category=>{
        const overridden=Object.prototype.hasOwnProperty.call(overrides,category.name);
        const saved=overridden?overrides[category.name]:category.photo??null;
        const preview=categoryImageSources(catalog.products,category.name,saved)[0];
        const busy=savingCategory===category.id;
        return <div className="pt-editor-category" key={category.id} aria-busy={busy}>
          <div className="pt-editor-category-image">
            {preview?<PreviewImage className="pt-editor-media-image" src={preview} alt={"Capa de "+category.name}/>:<Image size={20} aria-hidden="true"/>}
          </div>
          <div className="pt-editor-stack">
            <strong>{category.name}</strong>
            <small className="pt-editor-note">{saved?"Capa personalizada":preview?"Imagem de produto (automática)":"Sem imagem"}</small>
            <div className="pt-editor-media-actions">
              <MediaField foundation db={db} shop={catalog.id} area="product"
                label={saved?"Trocar capa":"Enviar capa"}
                onUploadChange={active=>onUploadChange("v2-cover-"+category.id,active)}
                onUploaded={urls=>{if(urls[0])void saveCover(category,urls[0]);}}/>
              {saved&&<Button type="button" disabled={busy}
                onClick={()=>void saveCover(category,null)}>
                <Trash2 size={16} aria-hidden="true"/> Remover
              </Button>}
            </div>
            {categoryError[category.id]&&<small className="ui-field-error" role="alert">{categoryError[category.id]}</small>}
          </div>
        </div>;
      })}
      {visible.length===0&&<p className="ui-muted">Nenhuma categoria com produtos encontrada.</p>}
    </div>
    <div className="pt-editor-media-actions">
      <Button variant="primary" disabled={saving||uploading||!theme.name.trim()} onClick={()=>void publish()}>Salvar e publicar Vitrine V2</Button>
    </div>
  </section>;
}
