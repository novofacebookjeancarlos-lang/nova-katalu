import { PreviewImage } from "../../../../features/security-foundation/private-preview";
import { useStorefrontCategory } from "../../shared/category-navigation";
import { storefrontPaletteStyle } from "../../config/palette";
import { quantityDraft,quantityValue } from "../../../../lib/numeric-input";
import { MultiVariantPicker } from "../../shared/multi-variant-picker";
import type { AddVariants } from "../../shared/multi-variant";
import {selectedFeedVariant} from "../../../google-feed/feed-format";
import { ProductPhotoContent, ProductThumbnail } from "../../../../ui/vitrina/product-thumbnail";
import { productPhoto } from "../../../../lib/product-photo";
import { BrandIcon, ProductInformation } from "../../shared/store-footer";
import type { FooterSettings } from "../../config/footer";
import { Link, useRouterState } from "@tanstack/react-router";
import { ArrowLeft, CheckCircle, Heart, ImageIcon, Menu, Minus, Plus, Search, ShoppingCart } from "lucide-react";
import { motion,useReducedMotion } from "motion/react";
import { ProductPhotoZoom } from "../../shared/photo-zoom";
import { RippleButton } from "../../../../ui/vitrina/motion/ripple-button";
import { useState, type CSSProperties, type ReactNode } from "react";
import { money } from "../../../../lib/brand";
import type { Catalog, Product } from "../../../../lib/catalog";
import type { StorefrontSettings } from "../../config/defaults";
import { resolveStorefront } from "../../config/resolve";
import { whatsappContact, productInquiry } from "../../shared/contact";
import type { AddProduct } from "../../shared/product";
import "./retail.css";
import { BannerCarousel } from "../../shared/banner-carousel";
import { getBanners } from "../../config/banners";

type Props = { catalog: Catalog; productId?: string; onAdd?: AddProduct; onAddMany?:AddVariants; onOpenBag?: () => void; cartCount?: number; preview?: boolean };
type ItemProps = { product: Product; pricing?: StorefrontSettings; demo: boolean; onAdd?: AddProduct; onAddMany?:AddVariants; phone?: string };
function Photo({ src, alt, eager, children }: { src?: string | null; alt: string; eager?: boolean; children?:ReactNode }) {
  return <span className="fit-image-frame"><ProductPhotoContent src={src} alt={alt} eager={eager} fallbackSize={38} />{children}</span>;
}
function basePrice(product: Product) { return product.sale_price_cents ?? product.price_cents; }
function displayPrice(product: Product) {
  const prices = product.variants.filter(v => v.stock > 0).map(v => v.price_cents ?? basePrice(product)).filter((p): p is number => p != null);
  return prices.length ? Math.min(...prices) : basePrice(product);
}
function Discount({ product, pricing }: Pick<ItemProps, "product" | "pricing">) {
  const amount = displayPrice(product);
  if (!pricing || pricing.showPromotion === false || amount == null || !product.price_cents || amount >= product.price_cents) return null;
  return <span className="fit-discount">-{Math.floor((product.price_cents - amount) * 100 / product.price_cents)}%</span>;
}
function Prices({ product, pricing, override, demo }: Pick<ItemProps, "product" | "pricing" | "demo"> & { override?: number | null }) {
  const amount = override ?? displayPrice(product);
  if (!pricing || amount == null) return null;
  const pix = pricing.pixPercent ?? 0;
  const count = pricing.installments ?? 1;
  return <div className="fit-prices">
    {pricing.showPromotion !== false && product.price_cents != null && product.price_cents > amount ? <del>{money(product.price_cents)}</del> : <span aria-hidden="true" style={{minHeight:18}} />}
    <div className="fit-price-main"><strong>{money(pix > 0 ? Math.round(amount * (100 - pix) / 100) : amount)}</strong>
      {pix > 0 && <small>{pix}% de desconto no Pix</small>}</div>
    <p className="fit-payment">{pix > 0 ? <><b>{money(amount)}</b> no cartão{count > 1 && " · "}</> : null}
      {count > 1 && (demo ? <>até {count}x de <b>{money(Math.ceil(amount / count))}</b></> : <>até {count}x no cartão</>)}
      {count <= 1 && pix <= 0 && "Preço do produto"}</p>
  </div>;
}
function Ribbon({ product, pricing }: Pick<ItemProps, "product" | "pricing">) {
  const sale = pricing?.showPromotion !== false && !!pricing && product.sale_price_cents != null && product.price_cents != null && product.sale_price_cents < product.price_cents;
  return <div className={sale ? "fit-ribbon" : "fit-ribbon normal"}>{sale ? "OFERTA ESPECIAL" : product.category ?? "PRODUTO"}</div>;
}
function RetailCard({ product, pricing, demo, onAdd, phone, slug, preview, open, favorite, toggleFavorite }: ItemProps & {
  slug: string; preview?: boolean; open: () => void; favorite: boolean; toggleFavorite: () => void;
}) {
  const available = product.variants.filter(v => v.stock > 0);
  const params = { slug, product: product.id };
  const contact = productInquiry(phone,slug,product,undefined,!!pricing);
  const image = <Photo src={productPhoto(product)} alt={product.name} />;
  const title = preview ? <button type="button" onClick={open}>{product.name}</button> : <Link to="/loja/$slug/produto/$product" params={params}>{product.name}</Link>;
  const label = pricing?.addLabel || "Comprar";
  return <article className="fit-card">
    {preview ? <button type="button" className="fit-photo-link" onClick={open}>{image}</button> :
      <Link className="fit-photo-link" to="/loja/$slug/produto/$product" params={params} aria-label={"Ver " + product.name}>{image}</Link>}
    <Discount product={product} pricing={pricing} />
    <button type="button" className="fit-favorite" aria-pressed={favorite} aria-label={favorite ? "Remover dos favoritos" : "Favoritar " + product.name} onClick={toggleFavorite}><Heart size={20} /></button>
    <Ribbon product={product} pricing={pricing} />
    <div className="fit-card-body">
      <h3 className="fit-title">{title}</h3>
      {demo && <span className="fit-demo-rating" aria-label="Avaliação ilustrativa da demonstração">★★★★★ <small>(demo)</small></span>}
      <Prices product={product} pricing={pricing} demo={demo} />
      <div className="fit-actions">
        {!available.length ? <button type="button" disabled className="fit-buy">Esgotado</button> :
          onAdd && product.variants.length === 1 ? <button type="button" className="fit-buy" onClick={() => onAdd(available[0]!.id)}>{label}</button> :
          onAdd && (preview ? <button type="button" className="fit-buy" onClick={open}>{label}</button> : <Link className="fit-buy" to="/loja/$slug/produto/$product" params={params}>{label}</Link>)}
        {contact && <a className="fit-contact" href={contact} target="_blank" rel="noopener noreferrer"><BrandIcon name="whatsapp"/> Consultar no WhatsApp</a>}
      </div>
    </div>
  </article>;
}

function RetailDetail({ product, pricing, demo, onAdd, onAddMany, phone, footer, slug }: ItemProps & {footer?:FooterSettings;slug:string}) {
  const reduce=useReducedMotion();
  const requested=useRouterState({select:s=>s.location.searchStr});
  const [choice, setChoice] = useState(() => selectedFeedVariant(requested,product.variants) ?? (product.variants.find(v => v.stock > 0) ?? product.variants[0])?.id);
  const [photo, setPhoto] = useState<string>();
  const [quantityInput,setQuantityInput]=useState("");
  const variant = product.variants.find(v => v.id === choice);
  const photos = [...new Set([...product.photos, ...product.variants.flatMap(v => v.photo ? [v.photo] : [])])];
  const active = photo || variant?.photo || photos[0];
  const stock = variant?.stock ?? 0;
  const quantity=quantityValue(quantityInput,Math.min(stock,999));
  const contact = productInquiry(phone,slug,product,variant,!!pricing,quantity);
  const label = pricing?.addLabel || "Comprar";
  return <article className="fit-detail">
    <div className={"fit-gallery" + (photos.length < 2 ? " single" : "")}>
      <Photo src={active} alt={product.name} eager>{active&&<ProductPhotoZoom photos={photos} active={active} name={product.name} onSelect={setPhoto}/>}</Photo>
      {photos.length > 1 && <div className="fit-thumbs" aria-label="Fotos do produto">{photos.map((url, index) => <motion.button whileTap={reduce?undefined:{scale:.94}} type="button" key={url} onClick={() => setPhoto(url)} aria-label={"Foto " + (index + 1)} aria-pressed={active === url}><PreviewImage src={url} alt="" /></motion.button>)}</div>}
    </div>
    <div className="fit-purchase">
      <h1>{product.name}</h1>
      <Prices product={product} override={variant?.price_cents ?? basePrice(product)} pricing={pricing} demo={demo} />
      <Ribbon product={product} pricing={pricing} />
      {(product.variants.length > 1 || variant?.label !== "Padrão") && !!product.variants.length && <fieldset className="fit-options"><legend>Sabor ou formato</legend>
        {product.variants.map(v => <button type="button" key={v.id} disabled={!v.stock} aria-pressed={v.id === choice}
          onClick={() => { setChoice(v.id); setPhoto(undefined); setQuantityInput(""); }}>{v.photo && <ProductThumbnail src={productPhoto(product,v)} size={28}/>} {v.label}</button>)}</fieldset>}
      {onAdd && stock > 0 && <>
        <div className="fit-quantity"><span>Quantidade</span>
          <button type="button" aria-label="Diminuir quantidade" disabled={quantity <= 1} onClick={() => setQuantityInput(String(Math.max(1,quantity-1)))}><Minus size={16}/></button>
          <input aria-label="Quantidade" type="number" min={1} max={stock} placeholder="1" value={quantityInput} onChange={e=>setQuantityInput(quantityDraft(e.target.value,Math.min(stock,999),1))} />
          <button type="button" aria-label="Aumentar quantidade" disabled={quantity >= Math.min(stock,999)} onClick={() => setQuantityInput(String(Math.min(stock,999,quantity+1)))}><Plus size={16}/></button>
        </div>
        <RippleButton type="button" className="fit-buy" onClick={() => variant && onAdd(variant.id,quantity)}>{label} <ShoppingCart size={24}/></RippleButton>
      </>}
      <MultiVariantPicker product={product} onAddMany={onAddMany} showPrice={!!pricing} phone={phone} slug={slug}/>
      {contact && <a className="fit-contact" href={contact} target="_blank" rel="noopener noreferrer"><BrandIcon name="whatsapp"/> Consultar no WhatsApp</a>}
      <p className="fit-stock" role="status">{stock > 0 ? <><CheckCircle size={20}/><b>EM ESTOQUE.</b></> : <b>ESGOTADO.</b>}</p>
      <ProductInformation product={product} variant={variant} footer={footer}/>
    </div>
  </article>;
}

export function SupplementStorefront({ catalog, productId, preview, onAdd, onAddMany, onOpenBag, cartCount = 0 }: Props) {
  const [query,setQuery] = useState("");
  const [previewProduct,setPreviewProduct] = useState<string>();
  const [favorites,setFavorites] = useState<string[]>([]);
  const [onlyFavorites,setOnlyFavorites] = useState(false);
  const { theme,slug } = catalog;
  const [category, setCategory] = useStorefrontCategory(slug, preview);
  const paletteStyle = storefrontPaletteStyle(theme.palette);
  const model = resolveStorefront(catalog,query,category);
  const { settings } = model;
  const demo = catalog.id === "demo";
  const pricing = model.purchase.showPrice ? { ...settings, pixPercent: catalog.sales_mode === "storefront" && !demo ? undefined : settings?.pixPercent } : undefined;
  const currentId = preview ? previewProduct : productId;
  const selected = model.products.find(p => p.id === currentId);
  const canAdd = model.purchase.showAddButton ? onAdd : undefined;
  const phone = model.purchase.showWhatsappButton && !preview ? theme.whatsapp : undefined;
  const contact = !preview ? whatsappContact(theme.whatsapp) : undefined;
  const results = onlyFavorites ? model.results.filter(p => favorites.includes(p.id)) : model.results;
  const browsing = !!query || !!category || onlyFavorites;
  const sectionEnabled = (id: "banner"|"categories"|"products") => !model.sectionOrder || model.sectionOrder.includes(id);
  function toggleFavorite(id: string) { setFavorites(old => old.includes(id) ? old.filter(x => x !== id) : [...old,id]); }
  const card = (product: Product) => <RetailCard key={product.id} product={product} pricing={pricing} demo={demo} phone={phone} onAdd={canAdd}
    slug={slug} preview={preview} open={() => setPreviewProduct(product.id)} favorite={favorites.includes(product.id)} toggleFavorite={() => toggleFavorite(product.id)} />;
  const logo = <>{theme.logo ? <PreviewImage src={theme.logo} alt={theme.name}/> : <><span className="fit-logo-name">{theme.name}</span>{demo && <small>SUPLEMENTOS</small>}</>}</>;
  return <section className="fit-store" data-storefront-palette={paletteStyle ? "" : undefined} style={{...paletteStyle,"--fit-columns":model.columns} as CSSProperties}>
    {!preview && !currentId && <h1 className="sr-only">{theme.name}</h1>}
    {settings?.announcement && <p className="fit-announcement">{settings.announcement}</p>}
    <header className="fit-header"><div className="fit-header-inner">
      {preview ? <span className="fit-logo">{logo}</span> : <Link className="fit-logo" to="/loja/$slug" params={{slug}}>{logo}</Link>}
      {!currentId && settings?.showSearch !== false && <label className="fit-search"><input type="search" aria-label="Buscar produtos" placeholder="Encontre o suplemento ideal para você" value={query} onChange={e => setQuery(e.target.value)}/><Search size={22}/></label>}
      <div className="fit-header-actions">
        {!currentId && <button type="button" aria-label={favorites.length ? "Favoritos ("+favorites.length+")" : "Favoritos"} aria-pressed={onlyFavorites} onClick={() => {setOnlyFavorites(v => !v); setCategory(""); setQuery("");}}><Heart size={23}/><span>Favoritos{favorites.length ? " ("+favorites.length+")" : ""}</span></button>}
        {contact && <a href={contact} aria-label="Fale Conosco" target="_blank" rel="noopener noreferrer"><BrandIcon name="whatsapp"/><span>Fale Conosco</span></a>}
        {model.purchase.showBag && onOpenBag && <button type="button" className="fit-bag-button" onClick={onOpenBag} aria-label={"Carrinho, "+cartCount+" itens"}><ShoppingCart size={29}/><span className="fit-bag-count">{cartCount}</span></button>}
      </div>
    </div></header>
    {!currentId && settings?.showCategories !== false && sectionEnabled("categories") && !!model.categories.length && <nav className="fit-nav" aria-label="Categorias"><div className="fit-nav-inner">
      <button type="button" className="fit-all" aria-pressed={!category && !onlyFavorites} onClick={() => {setCategory("");setOnlyFavorites(false);}}><Menu size={23}/> CATEGORIAS</button>
      {model.categories.map(name => <button type="button" key={name} aria-pressed={category===name} onClick={() => {setCategory(name);setOnlyFavorites(false);}}>{name}</button>)}
    </div></nav>}
    {!currentId && !browsing && sectionEnabled("banner") && (Array.isArray(theme.banners) && getBanners(theme).length > 0 ? <BannerCarousel urls={getBanners(theme)} title={theme.headline || theme.name} /> : theme.banner ? <div className="fit-banner"><PreviewImage src={theme.banner} alt={theme.headline || theme.name} fetchPriority="high"/></div> : <div className="fit-banner-fallback"><h2>{theme.headline || theme.name}</h2></div>)}
    <div className="fit-content" id="produtos">
      {currentId ? <>
        {preview ? <button type="button" className="fit-back" onClick={() => setPreviewProduct(undefined)}><ArrowLeft size={16}/> Voltar à vitrine</button> : <Link className="fit-back" to="/loja/$slug" params={{slug}}><ArrowLeft size={16}/> Voltar à vitrine</Link>}
        {selected ? <RetailDetail key={selected.id} slug={slug} product={selected} pricing={pricing} footer={settings?.footer} demo={demo} phone={phone} onAdd={canAdd} onAddMany={canAdd?onAddMany:undefined}/> : <h1>Produto indisponível</h1>}
        {selected && model.showRelated && <><div className="fit-section-title"><h2>Você também pode gostar</h2></div><div className="fit-grid">{model.products.filter(p => p.id !== selected.id && p.category === selected.category).slice(0,4).map(card)}</div></>}
      </> : (sectionEnabled("products") || browsing) && <>
        <div className="fit-section-title"><h2>{onlyFavorites ? "Favoritos" : category || "Produtos"}</h2><small role="status">{results.length} produtos</small></div>
        {results.length ? <div className="fit-grid">{results.map(card)}</div> : <p className="fit-empty">Nenhum produto encontrado.</p>}
      </>}
    </div>
  </section>;
}
