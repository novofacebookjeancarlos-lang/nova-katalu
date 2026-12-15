import { useEffect, useState } from "react";
import { useRouterState } from "@tanstack/react-router";
import { BadgePercent, Heart, Ruler, Shirt } from "lucide-react";
import type { Catalog, Product, Variant } from "../../../../lib/catalog";
import { money } from "../../../../lib/brand";
import type { StorefrontSettings } from "../../config/defaults";
import { ProductInformation } from "./product-information";
import { ProductImage } from "./media";
import type { AddProduct } from "../../shared/contracts";
import { ProductPhotoZoom } from "./photo-zoom";
import { ResilientImage } from "./media";
import {useProductDetailState} from "../../shared/product-detail-state";
import {detailPriceFacts} from "../../shared/display-price";

export function Vitrine2ProductDetail({
  catalog, product, settings, showPrice, onAdd,
}: {
  catalog: Catalog;
  product: Product;
  settings?: StorefrontSettings;
  showPrice: boolean;
  onAdd?: AddProduct;
}) {
  const requested = useRouterState({ select: state => state.location.searchStr });
  const {variant,stock,photos,active:activePhoto,setPhoto:setChosenPhoto,selectVariant,optionGroups,hasSize,showOptions}=useProductDetailState(product,requested);
  const [favorite, setFavorite] = useState(false);
  const [guide, setGuide] = useState<"discover" | "measure">();
  const favoriteKey = "v2:wishlist:" + catalog.id + ":" + product.id;
  useEffect(() => {
    try { setFavorite(window.localStorage.getItem(favoriteKey) === "true"); }
    catch { setFavorite(false); }
  }, [favoriteKey]);
  const toggleFavorite = () => {
    setFavorite(old => {
      try { window.localStorage.setItem(favoriteKey, String(!old)); } catch { /* storage optional */ }
      return !old;
    });
  };
  const {price,regularPrice,onSale,discount,savings,pixPercent,pixPrice}=detailPriceFacts(product,variant,settings,catalog.sales_mode==="storefront");
  function changeVariant(next:Variant){selectVariant(next.id);}

  return (
    <article className="v2-product-layout" data-vitrine2-product>
      <div className="v2-product-gallery">
        <div className="v2-product-photo">
          <ProductImage sources={activePhoto ? [activePhoto, ...photos.filter(src => src !== activePhoto)] : photos} alt={product.name} eager>
            {activePhoto && <ProductPhotoZoom photos={photos} active={activePhoto} name={product.name} onSelect={setChosenPhoto} />}
          </ProductImage>
        </div>
        {photos.length > 1 && (
          <div className="v2-product-thumbs" aria-label="Fotos do produto">
            {photos.map((src, index) => (
              <button className="v2-product-thumb" key={src} type="button" aria-label={"Ver foto " + (index + 1)}
                aria-pressed={src === activePhoto} onClick={() => setChosenPhoto(src)}>
                <ResilientImage sources={[src]} alt="" loading="lazy" fallback={null} />
              </button>
            ))}
          </div>
        )}
      </div>

      <section className="v2-product-purchase">
        {onSale && (
          <div className="v2-product-badges">
            <span className="v2-product-badge">OFERTA</span>
          </div>
        )}
        <h1 className="v2-product-title">{product.name}</h1>
        {showPrice && price != null && (
          <div className="v2-product-prices">
            {onSale && <del className="v2-product-previous">De {money(regularPrice!)}</del>}
            <strong className="v2-product-current">{money(price)}</strong>
            {pixPercent > 0 && (
              <p className="v2-product-pix">
                Economize {pixPercent}% à vista via Pix: {money(pixPrice!)}
              </p>
            )}
            {discount > 0 && (
              <div className="v2-product-offer-strip" role="status">
                <span className="v2-product-offer-icon"><BadgePercent size={24} aria-hidden="true"/></span>
                <span className="v2-product-offer-copy">
                  <strong>{discount}% OFF</strong>
                  <small>Oferta aplicada no preço deste produto</small>
                </span>
                <span className="v2-product-offer-savings">
                  <small>Você economiza</small>
                  <strong>{money(savings)}</strong>
                </span>
              </div>
            )}
          </div>
        )}

        {showOptions && optionGroups.map(({ key, values }) => (
          <fieldset className="v2-product-options" key={key}>
            <legend className="v2-product-legend">{key}</legend>
            <div className="v2-product-choices">
              {values.map(option => (
                <button type="button" className="v2-product-option" key={option.value}
                  disabled={!option.available} aria-pressed={option.selected}
                  aria-label={key + " " + option.value + (!option.available ? " indisponível" : "")}
                  onClick={() => option.variant && changeVariant(option.variant)}>
                  {option.value}
                </button>
              ))}
            </div>
          </fieldset>
        ))}
        {hasSize && (
          <div className="v2-product-guides">
            <button className="v2-product-guide" type="button" onClick={() => setGuide(guide === "discover" ? undefined : "discover")}>
              <Shirt size={20} aria-hidden="true" /> Descubra seu Tamanho
            </button>
            <button className="v2-product-guide" type="button" onClick={() => setGuide(guide === "measure" ? undefined : "measure")}>
              <Ruler size={20} aria-hidden="true" /> Tabela de Medidas
            </button>
          </div>
        )}
        {guide && (
          <aside className="v2-product-help" role="status">
            <strong>{guide === "discover" ? "Como escolher o seu tamanho" : "Tabela de medidas da loja"}</strong>
            <p>{guide === "discover"
              ? "Meça o comprimento do pé e compare com a tabela de medidas da loja. Se estiver entre duas numerações, consulte o atendimento."
              : settings?.footer?.measures || "Esta loja ainda não cadastrou uma tabela de medidas."}</p>
          </aside>
        )}
        <button className="v2-product-buy" type="button" disabled={!onAdd || !stock}
          onClick={() => variant && onAdd?.(variant.id, 1)}>
          {stock > 0 ? "Comprar" : "Esgotado"}
          {stock > 0 && !onAdd && <span className="sr-only">Compra não disponível nesta prévia</span>}
        </button>
        <button className="v2-product-favorite" type="button" aria-pressed={favorite}
          onClick={toggleFavorite}>
          <Heart size={24} fill={favorite ? "currentColor" : "none"} aria-hidden="true" />
          {favorite ? "Adicionado aos Favoritos" : "Adicionar aos Favoritos"}
        </button>
        <div className="v2-product-information">
          <ProductInformation product={product} variant={variant} footer={settings?.footer} />
        </div>
      </section>
    </article>
  );
}
