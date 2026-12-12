import { useRef, useState, type CSSProperties, type ReactNode } from "react";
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
import { SegmentDetail } from "../segments/products";
import type { ClassicStorefront } from "../classico/storefront";
import "./home.css";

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
  const list = useRef<HTMLDivElement>(null);
  function move(step: number) {
    const el = list.current;
    if (!el) return;
    const distance =
      (el.firstElementChild?.getBoundingClientRect().width ?? 0) +
      parseFloat(getComputedStyle(el).columnGap);
    const end = el.scrollWidth - el.clientWidth;
    el.scrollTo({
      left:
        step < 0 && el.scrollLeft < 1
          ? end
          : step > 0 && el.scrollLeft >= end - 1
            ? 0
            : el.scrollLeft + step * distance,
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
  }
  return (
    <section className="v2-section" aria-label={title}>
      <div className="v2-title">
        <h2>{title}</h2>
        {more && <button onClick={more}>Ver tudo</button>}
        <button
          className="v2-arrow"
          aria-label={"Anterior em " + title}
          onClick={() => move(-1)}
        >
          <ChevronLeft />
        </button>
        <button
          className="v2-arrow"
          aria-label={"Próximo em " + title}
          onClick={() => move(1)}
        >
          <ChevronRight />
        </button>
      </div>
      {subtitle && <p>{subtitle}</p>}
      <div
        ref={list}
        className="v2-rail"
        tabIndex={0}
        role="group"
        aria-label={title}
      >
        {children}
      </div>
    </section>
  );
}

export function VitrineHome(props: Parameters<typeof ClassicStorefront>[0]) {
  const { catalog, preview, cartCount, onOpenBag } = props;
  const { theme, slug } = catalog;
  const fonts = typePair(theme.font);
  const [category, select] = useStorefrontCategory(slug, preview);
  const [query, setQuery] = useState("");
  const [panel, setPanel] = useState<"menu" | "search">();
  const [all, setAll] = useState(false);
  const [tab, setTab] = useState("");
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
  const selected = preview && products.find((item) => item.id === detail);
  if (selected)
    return (
      <div className="classico-store atelier-store virtual-store" style={{ "--seg-heading": fonts.heading, "--seg-body": fonts.body } as CSSProperties}>
        <div className="atelier-main">
          <button
            className="seg-back"
            type="button"
            onClick={() => setDetail(undefined)}
          >
            Voltar à prévia
          </button>
          <SegmentDetail
            product={selected}
            slug={slug}
            segment="classico"
            demo
            settings={purchase.showPrice ? settings : undefined}
            footer={info}
          />
        </div>
      </div>
    );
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
        <Rail title={title(v2?.launchTitle,"Lançamentos")} subtitle={v2?.launchSubtitle??theme.headline??undefined}>
          {products.slice(0, 16).map(card)}
        </Rail>
      </div>
    ),
    categories: groups.length > 0 && (
      <div key="categories" className="v2-collections">
        {v2?.showSizePicker!==false && sizes.length > 1 && (
          <>
            <h2>{title(v2?.sizeTitle,"Compre por tamanho")}</h2>
            <p>Escolha a numeração para ver os modelos disponíveis.</p>
            <div className="v2-tabs">
              {[
                "",
                ...groups.filter((name) =>
                  products.some(
                    (p) =>
                      p.category === name &&
                      sizes.some((value) => hasSize(p, value)),
                  ),
                ),
              ].map((name) => (
                <button
                  key={name}
                  aria-pressed={tab === name}
                  onClick={() => setTab(name)}
                >
                  {name || "Todos"}
                </button>
              ))}
            </div>
            <div className="v2-sizes">
              {sizes
                .filter(
                  (value) =>
                    !tab ||
                    products.some(
                      (p) => p.category === tab && hasSize(p, value),
                    ),
                )
                .map((value) => (
                  <button
                    key={value}
                    onClick={() => {
                      choose(tab, true);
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
        <div className="v2-icons">
          {groups.map((name) => (
            <button key={name} onClick={() => choose(name)}>
              <ProductImage src={cover(name)} alt="" />
              {name}
            </button>
          ))}
        </div>
        {v2?.showCollectionTiles!==false && <><h2>{title(v2?.collectionTitle,"Coleções")}</h2>
        <div className="v2-tiles">
          {groups.map((name) => (
            <button key={name} onClick={() => choose(name)}>
              <ProductImage src={cover(name)} alt="" />
              <span>
                {name}
                <small>{title(v2?.collectionLinkLabel,"VER COLEÇÃO")}</small>
              </span>
            </button>
          ))}
        </div></>}
      </div>
    ),
  };
  return (
    <div className="v2-shell" style={{...storefrontPaletteStyle(theme.palette), "--v2-font-heading":fonts.heading, "--v2-font-body":fonts.body} as CSSProperties}>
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
        {settings?.announcement && (
          <div className="v2-strip">{settings.announcement}</div>
        )}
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
          <nav data-open={panel === "menu"}>
            <button onClick={() => choose()}>Início</button>
            {groups.map((name) => (
              <button key={name} onClick={() => choose(name)}>
                {name}
              </button>
            ))}
            <button onClick={() => choose("", true)}>Produtos</button>
          </nav>
          {settings?.showSearch !== false && (
            <button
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
