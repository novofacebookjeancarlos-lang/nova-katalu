import { timingSafeEqual } from "node:crypto";
import { adminDb } from "../../lib/asaas.server";
import {operationalDecision} from "../commerce/operational-authority.server.ts";
import { blingEnabled } from "./bling-provider";
import { blingCreateSale, blingPostSaleStock, blingProductSnapshot, blingSalePayload, BlingSyncResponseError, blingStock } from "./bling-sync-provider";

type Db = ReturnType<typeof adminDb>;
type Token = (db: Db, shop: string) => Promise<{ access: string; generation: string }>;
type Settings = { store_id: string; generation: string; order_contact_id: string | null; link_cursor: string };
const pause = () => new Promise<void>(resolve => setTimeout(resolve, 400));
const dateInSaoPaulo = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" });

async function exportOrders(db: Db, cfg: Settings, access: string) {
  const { data: jobs, error } = await db.from("bling_order_exports")
    .select("order_id,contact_id").eq("store_id", cfg.store_id).eq("generation", cfg.generation)
    .eq("state", "pending").order("created_at").limit(5);
  if (error) throw Error("BLING_ORDER_QUEUE");
  for (const job of jobs ?? []) {
    await exportOrder(db, cfg, access, job);
    await pause();
  }
}

async function exportOrder(db: Db, cfg: Settings, access: string, job: { order_id: string; contact_id: string }) {
  const reservation = await db.from("bling_order_exports").update({
    state: "sending", updated_at: new Date().toISOString(),
  }).eq("store_id", cfg.store_id).eq("order_id", job.order_id)
    .eq("generation", cfg.generation).eq("state", "pending").select("order_id").maybeSingle();
  if (reservation.error) throw Error("BLING_ORDER_CLAIM");
  if (!reservation.data) return;
  const finish = async (state: "sent" | "review", code: string | null, externalId: string | null = null) => {
    const result = await db.from("bling_order_exports").update({
      state, error_code: code, external_order_id: externalId, updated_at: new Date().toISOString(),
    }).eq("store_id", cfg.store_id).eq("order_id", job.order_id)
      .eq("generation", cfg.generation).eq("state", "sending");
    if (result.error) throw Error("BLING_ORDER_SAVE");
  };
  const { data: order, error: readError } = await db.from("orders")
    .select("id,channel,status,payment_status,confirmed_at,paid_at,items,shipping_cents,discount_cents,total_cents")
    .eq("id", job.order_id).eq("store_id", cfg.store_id).maybeSingle();
  if (readError) return finish("review", "order_read");
  if (!order || order.status === "canceled" ||
      (order.channel === "online" ? order.payment_status !== "paid" : !order.confirmed_at)) {
    return finish("review", "order_ineligible");
  }
  let payload;
  try {
    const ids = Array.isArray(order.items) ? order.items.map(item => item?.variant).filter(id => typeof id === "string") : [];
    const { data: links, error: linkError } = await db.from("bling_product_links").select("variant_id,external_id")
      .eq("store_id", cfg.store_id).eq("generation", cfg.generation).in("variant_id", ids);
    if (linkError || !links) throw Error("BLING_ORDER_LINKS");
    const variants = new Map<string,string>(links.map(link => [link.variant_id, link.external_id]));
    payload = blingSalePayload({
      id: order.id, date: dateInSaoPaulo.format(new Date(order.paid_at ?? order.confirmed_at)),
      items: order.items, shipping: order.shipping_cents, discount: order.discount_cents, total: order.total_cents,
    }, job.contact_id, variants);
  } catch {
    return finish("review", "order_mapping");
  }
  const { data: live, error: liveError } = await db.from("bling_sync_settings")
    .select("order_contact_id,bling_connections!inner(state,generation)")
    .eq("store_id", cfg.store_id).eq("generation", cfg.generation).eq("enabled", true)
    .eq("bling_connections.generation", cfg.generation).eq("bling_connections.state", "connected").maybeSingle();
  if (liveError || !live || live.order_contact_id !== job.contact_id) return finish("review", "settings_changed");
  let externalId;
  try {
    externalId = await blingCreateSale(access, payload);
  } catch (error) {
    // Once a POST has started, an ambiguous timeout is reconciled by the order reference.
    // Replaying the POST without a provider idempotency guarantee could duplicate the sale.
    return finish("review", error instanceof BlingSyncResponseError ? "http_" + error.status : "delivery_unknown");
  }
  const saved = await db.from("bling_order_exports").update({external_order_id:externalId})
    .eq("store_id",cfg.store_id).eq("order_id",job.order_id).eq("generation",cfg.generation)
    .eq("state","sending").select("order_id").maybeSingle();
  if (saved.error || !saved.data) throw Error("BLING_ORDER_SAVE");
  await pause();
  try {
    await blingPostSaleStock(access, externalId);
  } catch {
    return finish("review", "stock_post_review", externalId);
  }
  await finish("sent", null, externalId);
}

async function syncStore(db: Db, cfg: Settings, getToken: Token) {
  if(!(await operationalDecision(db,cfg.store_id,"integration.bling")).allowed)throw Error("BLING_COMMERCIAL_BLOCKED");
  const conn = await getToken(db, cfg.store_id);
  if (conn.generation !== cfg.generation) throw Error("BLING_SYNC_RECONNECT");
  const { data: links, error } = await db.from("bling_product_links").select("external_id,variant_id")
    .eq("store_id", cfg.store_id).eq("generation", cfg.generation)
    .gt("external_id", cfg.link_cursor).order("external_id").limit(8);
  if (error || !links) throw Error("BLING_SYNC_LINKS");
  if (cfg.order_contact_id) {
    await exportOrders(db, cfg, conn.access);
    await pause();
  }
  const batch = links;
  if (!batch.length) return "";
  const { data: variants, error: variantError } = await db.from("variants").select("id,stock")
    .eq("store_id", cfg.store_id).in("id", batch.map(link => link.variant_id));
  if (variantError || !variants) throw Error("BLING_SYNC_VARIANTS");
  const stockBefore = new Map(variants.map(row => [row.id,row.stock]));
  const started = new Date().toISOString();
  const balances = await blingStock(conn.access, batch.map(link => link.external_id));
  for (const link of batch) {
    const observedStock = stockBefore.get(link.variant_id);
    if (observedStock === undefined) continue;
    await pause();
    const product = await blingProductSnapshot(conn.access, link.external_id);
    const result = await db.rpc("bling_apply_product_snapshot", {
      shop: cfg.store_id, connection_generation: cfg.generation, external_product: link.external_id,
      remote_name: product.name, remote_price: product.price, remote_active: product.active,
      remote_stock: balances.get(link.external_id) ?? null, observed_stock: observedStock, observed_at: started,
    });
    if (result.error) throw Error("BLING_SYNC_APPLY");
  }
  return batch.length === 8 ? batch[7].external_id : "";
}

export async function blingSyncJob(request: Request, getToken: Token) {
  const secret = process.env.BILLING_JOB_TOKEN ?? "";
  const supplied = request.headers.get("x-billing-job-token") ?? "";
  if (secret.length < 24 || secret.length !== supplied.length ||
      !timingSafeEqual(Buffer.from(secret), Buffer.from(supplied))) return new Response(null, { status: 401 });
  if (!blingEnabled() || process.env.KATALU_BLING_SYNC_ENABLED !== "true") return new Response(null, { status: 404 });
  const db = adminDb();
  const { data, error } = await db.rpc("bling_claim_sync");
  if (error || !Array.isArray(data)) return new Response(null, { status: 503 });
  let failed = 0;
  for (const cfg of data as Settings[]) {
    let changes;
    try {
      changes = { link_cursor: await syncStore(db, cfg, getToken), last_success_at: new Date().toISOString(), last_error: null };
    } catch (error) {
      failed++;
      changes = { last_error: error instanceof BlingSyncResponseError ? "http_" + error.status : "sync_failed" };
    }
    const saved = await db.from("bling_sync_settings").update(changes)
      .eq("store_id", cfg.store_id).eq("generation", cfg.generation);
    if (saved.error) failed++;
  }
  return Response.json({ processed: data.length, failed });
}
