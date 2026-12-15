import type { CatalogCheckout } from "../storefront/shared/catalog-checkout-contract";

type Item = { variant: string; name: string; label: string; quantity: number; price_cents: number; photo?: string | null };
export type Order = {
  id: string; order_code?: string | null; catalog_checkout?: CatalogCheckout | null;
  channel: string; status: string; payment_status?: string; buyer: string; created_at: string; customer_id?: string | null;
  buyer_phone?: string | null; total_cents: number; items: Item[]; confirmed_at: string | null;
};
export type OrderAction = "confirm" | "cancel";
const statuses: Record<string, string> = { requested: "Solicitado", pending: "Aguardando pagamento", paid: "Pago", canceled: "Cancelado" };
export function orderStatus(order: Order) {
  if (order.channel === "whatsapp") {
    if (order.status === "canceled") return "Venda não realizada";
    if (order.payment_status === "disputed") return "pending";
  return order.confirmed_at ? "Venda realizada" : "Pendente";
  }
  if (order.payment_status === "disputed") return "Pagamento contestado";
  return statuses[order.status] ?? order.status;
}
export function orderTone(order: Order) {
  if (order.status === "canceled") return "canceled";
  if (order.payment_status === "disputed") return "pending";
  return order.confirmed_at || order.status === "paid" ? "complete" : "pending";
}
