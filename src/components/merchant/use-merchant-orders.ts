import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { readWorkspace } from "./workspace-read";
import type { Order } from "../../features/orders";
import { variantPhotoIndex } from "../../lib/product-photo";
import type { Section } from "./navigation";
import type { MerchantProduct } from "./types";

export const merchantOrdersWindow = 300;
const orderSections = new Set<Section>(["pedidos", "catalogo-pedidos", "loja-pedidos", "clientes"]);

export function useMerchantOrders(db: SupabaseClient, shop: string, section: Section, panelOpen: boolean, products: MerchantProduct[]) {
  const [rows, setRows] = useState<Order[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [ordersFailed, setOrdersFailed] = useState(false);
  const pending = useRef<Promise<void> | undefined>(undefined);
  const refreshOrders = useCallback(() => {
    if (pending.current) return pending.current;
    const load = async () => {
      setOrdersLoading(true);
      setOrdersFailed(false);
      try {
        const { data, error } = await readWorkspace(signal => db.from("orders")
          .select("id,order_code,catalog_checkout,channel,status,payment_status,buyer,buyer_phone,customer_id,total_cents,items,created_at,confirmed_at")
          .eq("store_id", shop)
          .order("created_at", { ascending: false })
          .order("id", { ascending: false })
          .limit(merchantOrdersWindow).abortSignal(signal));
        if (error) setOrdersFailed(true);
        else setRows(data ?? []);
      } catch {
        setOrdersFailed(true);
      } finally {
        setOrdersLoading(false);
      }
    };
    const read = load().finally(() => { pending.current = undefined; });
    pending.current = read;
    return read;
  }, [db, shop]);
  const needsOrders = orderSections.has(section);
  useEffect(() => {
    if (panelOpen && needsOrders) void refreshOrders();
  }, [panelOpen, needsOrders, refreshOrders]);

  const orders = useMemo(() => {
    if (!needsOrders || !rows.length) return rows;
    const photos = variantPhotoIndex(products);
    return rows.map(order => ({
      ...order,
      items: order.items.map(item => ({ ...item, photo: item.photo || photos.get(item.variant) })),
    }));
  }, [needsOrders, rows, products]);

  return { orders, needsOrders, ordersLoading, ordersFailed, refreshOrders };
}
