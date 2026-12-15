import "./foundation.css";
import {productPhotoSources} from "../../../../lib/product-photo";
import {brandAsset,type SocialName} from "../../config/footer";
import {ArrowRight,CheckCircle2,Minus,Plus,ShoppingBag as BagIcon,Trash2,X} from "lucide-react";
import {AnimatePresence,motion,useReducedMotion} from "motion/react";
import type {CSSProperties} from "react";
import {money} from "../../../../lib/brand";
import {storefrontPaletteStyle} from "../../config/palette";
import {typePair} from "../../config/identity";
import {bagModel,type BagProps} from "../../shared/bag-model";
import {RippleButton} from "./ripple-button";
import {ProductImage} from "./media";
import {CatalogCheckoutFields} from "./catalog-checkout";
import {EmbeddedPixCheckout} from "./pix-checkout";
import {StorefrontCheckoutForm} from "./checkout-form";
import {CheckoutFeedbackProvider} from "./feedback";
import "./bag.css";
function BrandIcon({name}:{name:SocialName|"whatsapp"|"google"}){
  const mask=`url("${brandAsset(name)}") center/contain no-repeat`;
  return <span aria-hidden="true" style={{display:"inline-block",flex:"none",width:"1.25em",height:"1.25em",background:"currentColor",mask,WebkitMask:mask,verticalAlign:"middle"}}/>;
}

export function ShoppingBag({ dialog, catalog, cart, change, order, busy, message, whatsapp, deliveryReady=true,pixEnabled=false,cardPublicKey,pixSession,onPixSession,onPixFinish }: BagProps) {
  const reduce=useReducedMotion();
  const {showPrice,lines,itemCount,subtotal,accent,placement}=bagModel(catalog,cart);
  const close=dialog.close;
  const palette=storefrontPaletteStyle(catalog.theme.palette);
  const fonts=typePair(catalog.theme.font);
  return <div data-layout-bag="classico"><dialog className={`vs-bag vs-bag-${placement}`} data-bag-parts={`vs-bag vs-bag-${placement}`} ref={dialog.attach} onClose={event=>dialog.didClose(event.currentTarget)}
    style={{ ...palette,"--vs-accent": palette ? "var(--shop-primary)" : accent.bg, "--vs-ink": palette ? "var(--shop-on-primary)" : accent.fg,"--classic-bag-font":fonts.body,"--classic-bag-heading":fonts.heading } as CSSProperties} aria-labelledby="vs-bag-title"><CheckoutFeedbackProvider>
    <header className="vs-bag-header" data-bag-parts="vs-bag-header">
      <div><span>Seu pedido na {catalog.theme.name}</span><h2 id="vs-bag-title">Minha sacola <small>{itemCount} {itemCount === 1 ? "item" : "itens"}</small></h2></div>
      <button className="vs-bag-close" data-bag-parts="vs-bag-close" type="button" aria-label="Fechar sacola" onClick={close}><X size={21} aria-hidden="true" /></button>
    </header>
    <div className="vs-bag-body" data-bag-parts="vs-bag-body">
    {pixSession&&onPixFinish?<EmbeddedPixCheckout slug={catalog.slug} session={pixSession} onFinish={onPixFinish}/>:<>
    <div className="vs-bag-lines" data-bag-parts="vs-bag-lines">
      {lines.length > 0 ? <ul className="vs-bag-items" data-bag-parts="vs-bag-items"><AnimatePresence initial={false}>{lines.map(({ product, variant, quantity, unit, maxQuantity }) => <motion.li layout={!reduce} initial={reduce?false:{y:8}} animate={{y:0}} exit={reduce?undefined:{opacity:0,x:12}} transition={{duration:reduce?0:.22}} key={variant.id}>
        <div className="vs-bag-thumb" data-bag-parts="vs-bag-thumb"><ProductImage sources={productPhotoSources(product,variant)} alt={product.name} /></div>
        <div className="vs-bag-item-info" data-bag-parts="vs-bag-item-info">
          <strong>{product.name}</strong>
          {variant.label !== "Padrão" && <span>{variant.label}</span>}
          {showPrice && <span className="vs-bag-unit" data-bag-parts="vs-bag-unit">{money(unit)} / unidade</span>}
          <div className="vs-bag-item-controls" data-bag-parts="vs-bag-item-controls">
            <div className="vs-bag-stepper vt-quantity" data-bag-parts="vs-bag-stepper vt-quantity" data-layout-control="classico" data-control-kind="quantity" role="group" aria-label={`Quantidade de ${product.name}${variant.label==="Padrão"?"":" — "+variant.label}`}>
              <button type="button" aria-label={`Diminuir quantidade de ${product.name}`} disabled={busy || quantity <= 1}
                onClick={() => change(variant.id, quantity - 1)}><Minus size={15} aria-hidden="true" /></button>
              <span aria-live="polite">{quantity}</span>
              <button type="button" aria-label={`Aumentar quantidade de ${product.name}`} disabled={busy || quantity >= maxQuantity}
                onClick={() => change(variant.id, quantity + 1)}><Plus size={15} aria-hidden="true" /></button>
            </div>
            <button type="button" className="vs-bag-remove" data-bag-parts="vs-bag-remove" disabled={busy}
              aria-label={`Remover ${product.name} da sacola`} onClick={() => change(variant.id, 0)}>
              <Trash2 size={15} aria-hidden="true" /> Remover
            </button>
          </div>
        </div>
        {showPrice && <strong className="vs-bag-line-total" data-bag-parts="vs-bag-line-total">{money(unit * quantity)}</strong>}
      </motion.li>)}</AnimatePresence></ul> : !whatsapp && <div className="vs-bag-empty" data-bag-parts="vs-bag-empty">
        <span><BagIcon size={31} aria-hidden="true" /></span>
        <h3>Sua sacola está vazia</h3>
        <p>Escolha produtos da vitrine e adicione aqui para montar seu pedido.</p>
        <button type="button" className="vs-bag-continue" data-bag-parts="vs-bag-continue" onClick={close}>Explorar produtos <ArrowRight size={17} aria-hidden="true" /></button>
      </div>}
      {message && <p className="vs-bag-message" data-bag-parts="vs-bag-message" role="status">{message}</p>}
      {whatsapp && <div className="vs-bag-confirmed" data-bag-parts="vs-bag-confirmed">
        <motion.span className="vs-bag-success-icon" data-bag-parts="vs-bag-success-icon" initial={reduce?false:{scale:.6}} animate={{scale:1}} transition={reduce?{duration:0}:{type:"spring",bounce:.4,duration:.55}}><CheckCircle2 size={34} aria-hidden="true"/></motion.span>
        <strong>Pedido registrado</strong>
        <p>Agora envie sua solicitação para a loja pelo WhatsApp.</p>
        <a className="vs-bag-whatsapp" data-bag-parts="vs-bag-whatsapp" href={whatsapp} target="_blank" rel="noopener noreferrer"><BrandIcon name="whatsapp"/> Continuar no WhatsApp</a>
      </div>}
    </div>
    {lines.length > 0 && (catalog.sales_mode === "storefront" && catalog.id !== "demo" ?
      (deliveryReady?<StorefrontCheckoutForm catalog={catalog} cart={cart} subtotal={subtotal} pixEnabled={pixEnabled} cardPublicKey={cardPublicKey} onPixSession={onPixSession} />:<div className="vs-bag-order" data-bag-parts="vs-bag-order"><h3>Entrega ainda indisponível</h3><p>A loja precisa configurar uma forma de entrega ou retirada antes de receber pedidos. Nenhum pagamento foi iniciado.</p></div>) :
      <form className="vs-bag-order catalog-order-form" data-bag-parts="vs-bag-order catalog-order-form" onSubmit={order} aria-busy={busy}>
      {showPrice && <div className="vs-bag-total-row" data-bag-parts="vs-bag-total-row"><span>Subtotal ({itemCount} {itemCount === 1 ? "item" : "itens"})</span><strong>{money(subtotal)}</strong></div>}
      {catalog.id === "demo" ? <p>Esta é uma loja de demonstração. Você pode simular o pedido.</p> : <>
        <h3 className="catalog-bag-heading" data-bag-parts="catalog-bag-heading">1. Seus dados</h3><p>O pedido será registrado e você poderá combinar a finalização diretamente com a loja pelo WhatsApp.</p>
        <label>Como podemos chamar você?
          <input name="buyer" required minLength={2} maxLength={120} autoComplete="name" placeholder="Seu nome" />
        </label>
        <label>Seu WhatsApp com DDD
          <input name="buyer_phone" type="tel" required minLength={10} maxLength={25} autoComplete="tel" placeholder="(62) 99999-9999"/>
        </label>
      </>}
      {catalog.sales_mode!=="storefront"&&<CatalogCheckoutFields settings={catalog.theme.settings?.footer} subtotal={subtotal} showPrice={showPrice} busy={busy}/>}
      <RippleButton type="submit" className="vs-bag-checkout" data-bag-parts="vs-bag-checkout" disabled={busy || (catalog.sales_mode!=="storefront" && ((catalog.theme.settings?.footer?.payments?.length===0 && !catalog.theme.settings?.footer?.cashPayment) || (catalog.theme.settings?.footer?.delivery===false && catalog.theme.settings?.footer?.pickup===false)))}>
        {catalog.id === "demo" ? "Simular pedido" : busy ? "Registrando pedido…" : "Registrar meu pedido"} <ArrowRight size={18} aria-hidden="true" />
      </RippleButton>
      </form>)}
    </>}
    </div>
  </CheckoutFeedbackProvider></dialog></div>;
}
