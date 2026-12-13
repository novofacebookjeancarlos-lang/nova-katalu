import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import {
  ChevronLeft,
  ChevronRight,
  Menu,
  Search,
  ShoppingBag,
  X,
} from "lucide-react";
import type { Catalog, Product } from "../../../../lib/catalog";
import { money } from "../../../../lib/brand";
import { productPhotoSources } from "../../../../lib/product-photo";
import { getVitrine2SectionBanners, type V2BannerSection } from "../../config/banners";
import { typePair } from "../../config/identity";
import { storefrontPaletteStyle } from "../../config/palette";
import { resolveStorefront } from "../../config/resolve";
import { useStorefrontCategory } from "../../shared/category-navigation";
import { ProductImage } from "../../shared/product";
import { StoreFooter } from "../../shared/store-footer";
import { BannerCarousel } from "../../shared/banner-carousel";
import { ResilientImage } from "../../shared/resilient-image";
import { Vitrine2ProductDetail } from "./detail";
import { Vitrine2TopBars, v2HeaderPalette } from "./header-bars";
import { launchProducts } from "./launch-products";
import type { PublicCheckoutStatus } from "../../../storefront-checkout/status-contract";
import "./detail.css";
import type { ClassicStorefront } from "../classico/storefront";
import "./home.css";

type HorizontalRailProps = {
  label: string;
  className: string;
  children: ReactNode;
};

/** Scrollable by touch, keyboard and accessible side arrows, with no scrollbar. */
function HorizontalRail({ label, className, children }: HorizontalRailProps) {
  const list = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ previous: false, next: false });

  useEffect(() => {
    const element = list.current;
    if (!element) return;
    const sync = () => {
      const limit = Math.max(0, element.scrollWidth - element.clientWidth);
      setEdges((old) => {
        const previous = element.scrollLeft > 2;
        const next = element.scrollLeft < limit - 2;
        return old.previous === previous && old.next === next
          ? old
          : { previous, next };
      });
    };
    const observer = new ResizeObserver(sync);
    observer.observe(element);
    if (element.firstElementChild) observer.observe(element.firstElementChild);
    element.addEventListener("scroll", sync, { passive: true });
    sync();
    return () => {
      observer.disconnect();
      element.removeEventListener("scroll", sync);
    };
  }, [children]);

  function move(direction: number) {
    const element = list.current;
    if (!element) return;
    const distance = Math.max(
      element.clientWidth * 0.8,
      (element.firstElementChild?.getBoundingClientRect().width ?? 0) +
        (Number.parseFloat(getComputedStyle(element).columnGap) || 0),
    );
    element.scrollBy({
      left: direction * distance,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
  }

  return (
    <div className="v2-scroll-wrap">
      <div
        ref={list}
        className={className}
        data-scroll-rail
        tabIndex={0}
        role="group"
        aria-label={label}
        onKeyDown={(event) => {
          if (event.target !== event.currentTarget) return;
          if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
            event.preventDefault();
            move(event.key === "ArrowLeft" ? -1 : 1);
          }
        }}
      >
        {children}
      </div>
      {edges.previous && (
        <button
          type="button"
          className="v2-scroll-nav v2-scroll-prev"
          aria-label={`Voltar em ${label}`}
          onClick={() => move(-1)}
        >
          <ChevronLeft aria-hidden="true" />
        </button>
      )}
      {edges.next && (
        <button
          type="button"
          className="v2-scroll-nav v2-scroll-next"
          aria-label={`Avançar em ${label}`}
          onClick={() => move(1)}
        >
          <ChevronRight aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

function Rail({
  title,
  subtitle,
  children,
  more,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  more?: () => void;
}) {
  return (
    <section className="v2-section" aria-label={title}>
      <div className="v2-title">
        <h2>{title}</h2>
        {more && <button type="button" onClick={more}>Ver tudo</button>}
      </div>
      {subtitle && <p>{subtitle}</p>}
      <HorizontalRail label={title} className="v2-rail">
        {children}
      </HorizontalRail>
    </section>
  );
}

export function VitrineHome(props: Parameters<typeof ClassicStorefront>[0] & { checkoutStatus?: PublicCheckoutStatus }) {
  const { catalog, preview, cartCount, onOpenBag, onAdd, productId, checkoutStatus } = props;
  const { theme, slug } = catalog;
  const fonts = typePair(theme.font);
  const [category, select] = useStorefrontCategory(slug, preview);
  const [query, setQuery] = useState("");
  const [panel, setPanel] = useState<"menu" | "search">();
  const [all, setAll] = useState(false);
  const [detail, setDetail] = useState<string>();
  const {
    products,
    results,
    categories,
    settings,
    purchase,
    columns,
    sectionOrder,
  } = resolveStorefront(catalog, query, category);
  const order = sectionOrder ?? ["banner", "products", "categories"];
  const groups =
    settings?.showCategories === false || !order.includes("categories")
      ? []
      : categories;
  const v2 = theme.settingsByLayout?.vitrine2;
  const title = (text:string|undefined, fallback:string) => text?.trim()||fallback;
  const info = settings?.footer;
  const phone = info?.phone?.trim();
  const phoneDigits = phone?.replace(/[^+\d]/g, "");
  const sizeOf = (v: Product["variants"][number]) =>
    v.attributes?.["Tamanho"] ?? v.label;
  const hasSize = (p: Product, value: string) =>
    p.variants.some((v) => v.stock > 0 && sizeOf(v) === value);
  const sizes = [
    ...new Set(
      products.flatMap((p) =>
        p.variants
          .filter((v) => v.stock > 0)
          .map(sizeOf)
          .filter((value) => /^\d{2}([.,]5)?$/.test(value)),
      ),
    ),
  ].sort();
  const [size, setSize] = useState("");
  const filtered = size ? results.filter((p) => hasSize(p, size)) : results;
  const demo = catalog.id === "demo" && slug === "~vitrine2";
  const launches=launchProducts(products,demo);
  const faqs = [
    ["Como funciona a entrega?", info?.shipping],
    ["Como escolher o tamanho?", info?.measures],
    ["Como solicitar uma troca?", info?.returns],
    ["Outras dúvidas", info?.faq],
  ].filter(([, answer]) => answer);
  function choose(name = "", list = false) {
    setSize("");
    select(name);
    setPanel(undefined);
    setQuery("");
    setAll(list);
    if (!preview) window.scrollTo(0, 0);
  }
  function card(item: Product) {
    const value = item.sale_price_cents ?? item.price_cents;
    const body = (
      <>
        <ProductImage sources={productPhotoSources(item)} alt="">
          {!item.variants.some((v) => v.stock > 0) ? (
            <small>Esgotado</small>
          ) : (
            item.category && <small>{item.category}</small>
          )}
        </ProductImage>
        <span className="v2-name">{item.name}</span>
        {purchase.showPrice && value != null && (
          <strong>
            {money(value)}
            {settings?.showPromotion !== false &&
              item.price_cents != null &&
              item.price_cents > value && <del>{money(item.price_cents)}</del>}
          </strong>
        )}
      </>
    );
    return preview ? (
      <button
        className="v2-card"
        key={item.id}
        onClick={() => setDetail(item.id)}
      >
        {body}
      </button>
    ) : (
      <Link
        key={item.id}
        className="v2-card"
        to="/loja/$slug/produto/$product"
        params={{ slug, product: item.id }}
      >
        {body}
      </Link>
    );
  }
  const currentId = preview ? detail : productId;
  const selected = currentId ? products.find((item) => item.id === currentId) : undefined;
  if (currentId) {
    const branding = theme.logo
      ? <ResilientImage sources={[theme.logo]} alt={theme.name} fallback={<span>{theme.name}</span>} />
      : theme.name;
    return (
      <div className="v2-shell" style={{ ...storefrontPaletteStyle(theme.palette), ...v2HeaderPalette(catalog), "--v2-font-heading": fonts.heading, "--v2-font-body": fonts.body } as CSSProperties}>
        <Vitrine2TopBars catalog={catalog} checkoutStatus={checkoutStatus}/>
        <div className="v2-product-view" data-storefront="vitrine2">
          <header className="v2-product-header">
            {preview
              ? <button className="v2-product-brand" type="button" onClick={() => setDetail(undefined)}>{branding}</button>
              : <Link className="v2-product-brand" to="/loja/$slug" params={{ slug }}>{branding}</Link>}
            <Link className="v2-product-return-search" to="/loja/$slug" params={{slug}}><Search size={18} aria-hidden="true"/> Ver produtos</Link>
            {purchase.showBag && onOpenBag && (
              <button type="button" className="v2-product-bag" onClick={onOpenBag}
                aria-label={"Abrir sacola, " + cartCount + " itens"}>
                <ShoppingBag size={20} aria-hidden="true" /> {cartCount}
              </button>
            )}
          </header>
          <main className="v2-product-content">
            {preview
              ? <button className="v2-product-back" type="button" onClick={() => setDetail(undefined)}><ChevronLeft aria-hidden="true" /> Voltar à vitrine</button>
              : <Link className="v2-product-back" to="/loja/$slug" params={{ slug }}><ChevronLeft aria-hidden="true" /> Voltar à vitrine</Link>}
            {selected
              ? <Vitrine2ProductDetail key={selected.id} catalog={catalog} product={selected}
                  settings={settings} showPrice={purchase.showPrice}
                  onAdd={purchase.showAddButton ? onAdd : undefined} />
              : <h1>Produto indisponível</h1>}
          </main>
        </div>
        <StoreFooter catalog={catalog} preview={preview} />
      </div>
    );
  }
  const cover = (name: string) =>
    catalog.categoryPhotos?.[name] ??
    productPhotoSources(products.find((p) => p.category === name))[0];
  function responsiveBanner(section:V2BannerSection){
    const desktop=getVitrine2SectionBanners(theme,section,"desktop");
    const mobile=getVitrine2SectionBanners(theme,section,"mobile");
    if(!desktop.length&&!mobile.length)return null;
    return <div className="v2-device-banners">
      {desktop.length>0&&<div className="v2-device-banner-desktop"><BannerCarousel urls={desktop} title={theme.headline||theme.name}/></div>}
      {mobile.length>0&&<div className="v2-device-banner-mobile"><BannerCarousel urls={mobile} title={theme.headline||theme.name}/></div>}
    </div>;
  }
  const hero = demo ? (
    <a href="#produtos" className="v2-demo">
      <span>
        SEJA
        <br />
        <b>BEM-VINDO</b>
        <em>VER LANÇAMENTOS</em>
      </span>
    </a>
  ) : responsiveBanner("hero");
  const sections = {
    banner: <div key="banner">{hero}</div>,
    products: (
      <div id="produtos" key="products">
        {launches.length > 0 && <Rail title={title(v2?.launchTitle,"Lançamentos")} subtitle={v2?.launchSubtitle??theme.headline??undefined}>
          {launches.map(card)}
        </Rail>}
      </div>
    ),
    categories: groups.length > 0 && (
      <div key="categories" className="v2-collections">
        {v2?.showSizePicker!==false && sizes.length > 1 && (
          <>
            <h2>{title(v2?.sizeTitle,"Compre por tamanho")}</h2>
            <p>Escolha a numeração para ver os modelos disponíveis.</p>
            <div className="v2-sizes" role="group" aria-label="Selecione um tamanho">
              {sizes.map((value) => (
                <button
                  key={value}
                  onClick={() => {
                    choose("", true);
                    setSize(value);
                  }}
                >
                  {value}
                </button>
              ))}
            </div>
          </>
        )}
        <h2>{title(v2?.categoryTitle,"Compre por categoria")}</h2>
        <HorizontalRail label="Compre por categoria" className="v2-icons">
          {groups.map((name) => (
            <button type="button" key={name} onClick={() => choose(name)}>
              <ProductImage src={cover(name)} alt="" />
              {name}
            </button>
          ))}
        </HorizontalRail>
        {v2?.showCollectionTiles!==false && <><h2>{title(v2?.collectionTitle,"Coleções")}</h2>
        <HorizontalRail label="Coleções" className="v2-tiles">
          {groups.map((name) => (
            <button type="button" key={name} onClick={() => choose(name)}>
              <ProductImage src={cover(name)} alt="" />
              <span>
                {name}
                <small>{title(v2?.collectionLinkLabel,"VER COLEÇÃO")}</small>
              </span>
            </button>
          ))}
        </HorizontalRail></>}
      </div>
    ),
  };
  return (
    <div className="v2-shell" style={{...storefrontPaletteStyle(theme.palette), ...v2HeaderPalette(catalog), "--v2-font-heading":fonts.heading, "--v2-font-body":fonts.body} as CSSProperties}>
      <div
        data-storefront="vitrine2"
        className="v2-home"
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            setPanel(undefined);
            setQuery("");
          }
        }}
        style={{ "--v2-width": 100 / (columns + 0.48) + "%" } as CSSProperties}
      >
        <Vitrine2TopBars catalog={catalog} checkoutStatus={checkoutStatus}/>
        <header className="v2-header">
          <button
            className="v2-menu"
            aria-label="Menu"
            aria-expanded={panel === "menu"}
            onClick={() => {
              setQuery("");
              setPanel(panel === "menu" ? undefined : "menu");
            }}
          >
            <Menu />
          </button>
          <button className="v2-logo" onClick={() => choose()}>
            {theme.logo ? (
              <ResilientImage sources={[theme.logo]} alt={theme.name} fallback={<span>{theme.name}</span>}/>
            ) : (
              theme.name
            )}
          </button>
          <nav aria-label="Categorias e navegação" data-open={panel === "menu"}>
            <button onClick={() => choose()}>Início</button>
            {groups.map((name) => (
              <button key={name} onClick={() => choose(name)}>
                {name}
              </button>
            ))}
            <button onClick={() => choose("", true)}>Produtos</button>
          </nav>
          {settings?.showSearch !== false && (
            <form className="v2-header-search" role="search" onSubmit={e=>{e.preventDefault();setPanel(undefined);setAll(true);}}>
              <input type="search" aria-label="Buscar na loja" placeholder="O que você procura?"
                value={query} onChange={e=>setQuery(e.target.value)} />
              <button type="submit">BUSCAR <Search size={18} aria-hidden="true"/></button>
            </form>
          )}
          {phone && phoneDigits && <a className="v2-header-contact" href={"tel:"+phoneDigits}>
            <span>Atendimento</span><strong>{phone}</strong>
          </a>}
          {settings?.showSearch !== false && (
            <button className="v2-mobile-search-toggle"
              aria-label="Buscar"
              aria-expanded={panel === "search"}
              onClick={() => {
                setPanel(panel === "search" ? undefined : "search");
                setQuery("");
              }}
            >
              {panel === "search" ? <X /> : <Search />}
            </button>
          )}
          {purchase.showBag && onOpenBag && (
            <button
              className="v2-bag"
              aria-label="Minha sacola"
              onClick={onOpenBag}
            >
              <ShoppingBag />
              <span className="v2-bag-label">Minha Sacola</span>
              {!!cartCount && <span className="v2-count">{cartCount}</span>}
            </button>
          )}
        </header>
        {panel === "search" && (
          <div className="v2-search">
            <input
              type="search"
              aria-label="Buscar produtos"
              placeholder="Buscar produtos"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
        )}
        {all || category || query.trim() ? (
          <section className="v2-list">
            <button onClick={() => choose()}>‹ Início</button>
            <h2>
              {category || "Produtos"}
              {size && " · " + size}
            </h2>
            {filtered.length ? (
              <div>{filtered.map(card)}</div>
            ) : (
              <p>Nenhum produto encontrado.</p>
            )}
          </section>
        ) : (
          <>
            {order.map((id) => sections[id])}
            {order.includes("products") && (
              <>
                {v2?.showCategoryRows!==false && groups.map((name, i) => (
                  <div key={name}>
                    {i === 3 &&
                      order.includes("banner") &&
                      (demo ? (
                        <button
                          className="v2-promo"
                          onClick={() => choose(name)}
                        >
                          <span>
                            ESTILO
                            <br />
                            <b>URBANO</b>
                            <em>VER COLEÇÃO</em>
                          </span>
                        </button>
                      ) : (
                        responsiveBanner("middle")
                      ))}
                    <Rail title={name} more={() => choose(name)}>
                      {products
                        .filter((p) => p.category === name)
                        .slice(0, 16)
                        .map(card)}
                    </Rail>
                  </div>
                ))}
                {(groups.length<=3 || v2?.showCategoryRows===false) && order.includes("banner") && !demo && responsiveBanner("middle")}
                <button className="v2-more" onClick={() => choose("", true)}>
                  Ver todos os produtos
                </button>
              </>
            )}
            {order.includes("banner")&&responsiveBanner("bottom")}
            {demo && order.includes("banner") && (
              <button
                className="v2-promo v2-final"
                onClick={() => choose("Corrida")}
              >
                <span>
                  NO SEU
                  <br />
                  <b>RITMO</b>
                  <em>VER CORRIDA</em>
                </span>
              </button>
            )}
            {v2?.showShippingBlock!==false && info?.shipping && (
              <section className="v2-delivery">
                <h2>Como você recebe</h2>
                <p>{info.shipping}</p>
              </section>
            )}
            {v2?.showFaqBlock!==false && faqs.length > 0 && (
              <section className="v2-faq">
                <h2>Perguntas frequentes</h2>
                {faqs.map(([q, a]) => (
                  <details key={q}>
                    <summary>{q}</summary>
                    <p>{a}</p>
                  </details>
                ))}
              </section>
            )}
          </>
        )}
      </div>
      <StoreFooter catalog={catalog} preview={preview} />
    </div>
  );
}
