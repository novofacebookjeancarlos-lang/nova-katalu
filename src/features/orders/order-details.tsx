import { Button, Card, Badge, Stack, InlineNotice } from "../../ui";
import { EntityIdentity, WorkspaceActions } from "../../ui/patterns/layout";
import { ResilientImage } from "../storefront/shared/resilient-image";

import {OrderShipment} from "../shipping/index";
import { ArrowLeft, ArrowRight, Check, CircleAlert, Package, ReceiptText, ShoppingBag, UserRound } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useRef } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { money } from "../../lib/brand";
import { addressText, paymentLabelsCatalog } from "../storefront/shared/catalog-checkout-contract";
import { brandAsset, type SocialName } from "../storefront/config/footer";
import { OrderContact } from "./order-contact";
import { orderStatus, orderTone, type Order, type OrderAction } from "./order-model";

function BrandIcon({name}:{name:SocialName|"whatsapp"|"google"}){
  const mask=`url("${brandAsset(name)}") center/contain no-repeat`;
  return <span aria-hidden="true" style={{display:"inline-block",flex:"none",width:"1.25em",height:"1.25em",background:"currentColor",mask,WebkitMask:mask,verticalAlign:"middle"}}/>;
}

export function OrderStatus({ order }: { order: Order }) {
  return <Badge tone={orderTone(order)==="complete"?"success":orderTone(order)==="canceled"?"danger":"warning"}>{orderStatus(order)}</Badge>;
}

export function OrderDetails({ db, shop, order, refresh, action, result, error, busy, onChoose, onCommit, onClose }: {
  db: SupabaseClient; shop: string; order: Order; refresh: () => Promise<void>;
  action?: OrderAction; result?: OrderAction; error: string; busy: boolean;
  onChoose: (action?: OrderAction) => void; onCommit: (action: OrderAction) => void; onClose: () => void;
}) {
  const reduced = useReducedMotion();
  const reviewHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (action || result) reviewHeading.current?.focus(); }, [action, result]);
  const checkout = order.catalog_checkout;
  const editable = order.channel === "whatsapp" && order.status === "requested";
  const quantity = order.items.reduce((sum, item) => sum + item.quantity, 0);
  const review = action === "cancel"
    ? order.confirmed_at ? "O estoque será reposto e a receita será retirada do financeiro." : "Os itens continuarão disponíveis em estoque."
    : "Os itens serão baixados do estoque e o total entrará no faturamento.";
  return <>
    <div className="pt-stack">
      <AnimatePresence initial={false} mode="popLayout">
        <motion.div key={result ? "done" : action ?? "details"} className="pt-stack"
          initial={reduced ? false : { opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }} exit={reduced ? undefined : { opacity: 0, y: -9 }}
          transition={{ duration: reduced ? 0 : .2 }}>
          {result ? <div className="pt-stack" role="status">
            <span className="pt-workspace-actions"><svg viewBox="0 0 28 28" width="28" height="28" fill="none" aria-hidden="true">
              <motion.path d="M5 14l6 6L23 8" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"
                initial={reduced ? false : { pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: reduced ? 0 : .34, delay: reduced ? 0 : .12 }} />
            </svg></span>
            <h3 ref={reviewHeading} tabIndex={-1}>{result === "confirm" ? "Venda registrada" : "Pedido atualizado"}</h3>
            <p>{result === "confirm" ? "A venda foi confirmada e entrou no faturamento." : "A venda foi marcada como não realizada."}</p>
            <dl className="pt-form-grid"><div><dt>Cliente</dt><dd>{order.buyer}</dd></div><div><dt>Total do pedido</dt><dd>{money(order.total_cents)}</dd></div></dl>
          </div> : action ? <section className="pt-stack" data-action={action}>
            {action === "cancel" ? <CircleAlert size={28} aria-hidden="true" /> : <ReceiptText size={28} aria-hidden="true" />}
            <h3 ref={reviewHeading} tabIndex={-1}>{action === "confirm" ? "Confirmar esta venda?" : "Marcar venda não realizada?"}</h3>
            <p>{review}</p>
            <dl className="pt-form-grid"><div><dt>Cliente</dt><dd>{order.buyer}</dd></div><div><dt>Itens</dt><dd>{quantity}</dd></div>
              <div><dt>Total do pedido</dt><dd>{money(order.total_cents)}</dd></div></dl>
          </section> : <>
            <div className="pt-workspace-actions"><OrderStatus order={order} /><time dateTime={order.created_at}>{new Date(order.created_at).toLocaleString("pt-BR")}</time></div>
            <section className="ui-card">
              <h3 className="ui-card-title"><UserRound size={18} aria-hidden="true" /> Cliente</h3>
              <strong>{order.buyer}</strong>
              {order.buyer_phone
                ? <a href={"https://wa.me/" + order.buyer_phone} target="_blank" rel="noopener noreferrer"><BrandIcon name="whatsapp" /> {order.buyer_phone}</a>
                : <details><summary>Vincular cliente existente</summary><OrderContact db={db} shop={shop} order={order.id} contact={order.customer_id ?? null} onSaved={refresh} /></details>}
            </section>
            <section className="ui-card">
              <h3 className="ui-card-title"><ShoppingBag size={18} aria-hidden="true" /> Itens do pedido <span>{quantity} un.</span></h3>
              <ul className="pt-stack">{order.items.map((item, index) => <li className="pt-workspace-actions" key={item.variant + index}>
                <EntityIdentity image={<ResilientImage sources={item.photo?[item.photo]:[]} alt="" className="pt-entity-image" fallback={<Package size={18} aria-hidden="true"/>}/>} description={(item.label!=="Padrão"?item.label+" · ":"")+item.quantity+" × "+money(item.price_cents)}>{item.name}</EntityIdentity>
                <b className="pt-entity-copy">{money(item.quantity * item.price_cents)}</b>
              </li>)}</ul>
            </section>
            {order.channel==="online" && order.status==="paid" && <OrderShipment key={order.id} db={db} shop={shop} orderId={order.id}/>}
            {checkout && <section className="ui-card">
              <h3 className="ui-card-title"><ReceiptText size={18} aria-hidden="true" /> Pagamento e recebimento</h3>
              <strong>{paymentLabelsCatalog[checkout.payment]} · {checkout.fulfillment === "delivery" ? "Entrega" : "Retirada na loja"}</strong>
              {checkout.payment === "cash" && <span>{checkout.needs_change ? "Troco para " + money(checkout.tender_cents ?? 0) + " · Estimado: " + money(checkout.change_cents ?? 0) : "Sem troco"}</span>}
              {checkout.address && <span>{addressText(checkout.address)}</span>}
              {checkout.pickup_address && <span>{checkout.pickup_address}</span>}
              {checkout.fulfillment === "delivery" && checkout.delivery_fee_cents !== undefined && <dl className="pt-form-grid">
                <div><dt>Subtotal dos produtos</dt><dd>{money(order.total_cents - checkout.delivery_fee_cents)}</dd></div>
                <div><dt>Taxa de entrega</dt><dd>{checkout.delivery_fee_cents ? money(checkout.delivery_fee_cents) : "Grátis"}</dd></div>
              </dl>}
            </section>}
          </>}
          {error && <p className="ui-field-error" role="alert"><CircleAlert size={18} aria-hidden="true" />{error}</p>}
        </motion.div>
      </AnimatePresence>
    </div>
    <footer className="pt-stack">
      {!result && <div className="pt-workspace-actions"><span>Total do pedido</span><strong>{money(order.total_cents)}</strong></div>}
      <div className="pt-workspace-actions">
        {result || !editable ? <Button type="button" variant="primary" onClick={onClose}>Voltar aos pedidos <ArrowRight size={16} aria-hidden="true" /></Button>
          : action ? <>
            <Button type="button" disabled={busy} onClick={() => onChoose()}><ArrowLeft size={16} aria-hidden="true" /> Voltar</Button>
            <Button type="button" variant={action==="cancel"?"danger":"primary"} busy={busy} feedback={{busyLabel:"Salvando…",errorLabel:"Tentar novamente",failed:!!error}} onClick={()=>onCommit(action)}>
              <Check size={17} aria-hidden="true"/>{action==="confirm"?"Confirmar venda":"Confirmar cancelamento"}
            </Button>
          </> : <>
            <Button type="button" onClick={() => onChoose("cancel")}>Venda não realizada</Button>
            {!order.confirmed_at && <Button type="button" variant="primary" onClick={() => onChoose("confirm")}>Venda realizada <ArrowRight size={17} aria-hidden="true" /></Button>}
          </>}
      </div>
    </footer>
  </>;
}
