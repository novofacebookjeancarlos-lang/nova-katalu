import { z } from "zod";
import { blingApi, previewProduct } from "./bling-provider.ts";

export class BlingSyncResponseError extends Error {
  readonly status: number;
  constructor(status: number) {
    super("BLING_SYNC_HTTP");
    this.status = status;
  }
}

export async function blingSyncRequest(
  access: string,
  path: string,
  body?: object | null,
  request: typeof fetch = fetch,
): Promise<unknown> {
  const response = await request(blingApi + path, {
    method: body === undefined ? "GET" : "POST",
    redirect: "manual",
    signal: AbortSignal.timeout(8000),
    headers: {
      Authorization: "Bearer " + access,
      "enable-jwt": "1",
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) throw new BlingSyncResponseError(response.status);
  return response.status === 204 ? null : response.json();
}

const remoteId = z.number().int().positive().safe();
const stockResponse = z.object({
  data: z.array(z.object({
    produto: z.object({ id: remoteId }),
    saldoVirtualTotal: z.number().finite(),
  })),
});

export async function blingStock(access: string, ids: string[], request?: typeof fetch) {
  const query = new URLSearchParams();
  for (const id of ids) query.append("idsProdutos[]", id);
  const result = stockResponse.parse(await blingSyncRequest(access, "/estoques/saldos?" + query, undefined, request));
  const balances = new Map<string, number>();
  for (const row of result.data) {
    balances.set(String(row.produto.id), Math.min(2147483647, Math.max(0, Math.floor(row.saldoVirtualTotal))));
  }
  return balances;
}

export async function blingProductSnapshot(access: string, id: string, request?: typeof fetch) {
  try {
    const result = z.object({ data: z.object({ situacao: z.string() }).passthrough() }).parse(
      await blingSyncRequest(access, "/produtos/" + id, undefined, request),
    );
    const item = previewProduct(result.data);
    if (item.id !== id) throw Error("BLING_PRODUCT_ID");
    if (result.data.situacao !== "A") return { name: null, price: null, active: false };
    return item.eligible
      ? { name: item.name, price: item.priceCents, active: true }
      : { name: null, price: null, active: true };
  } catch (error) {
    if (error instanceof BlingSyncResponseError && error.status === 404) {
      return { name: null, price: null, active: false };
    }
    throw error;
  }
}

const orderLine = z.object({
  variant: z.string().uuid(),
  name: z.string().min(1).max(300),
  quantity: z.number().int().min(1).max(999),
  price_cents: z.number().int().min(0).safe(),
});

export function blingSalePayload(
  order: { id: string; date: string; items: unknown; shipping: number; discount: number; total: number },
  contact: string,
  variantIds: Map<string, string>,
) {
  const lines = z.array(orderLine).min(1).max(100).parse(order.items);
  const subtotal = lines.reduce((total, line) => total + line.price_cents * line.quantity, 0);
  if (!Number.isSafeInteger(subtotal) || subtotal + order.shipping - order.discount !== order.total) {
    throw Error("BLING_ORDER_TOTAL");
  }
  const items = lines.map(line => {
    const product = remoteId.parse(Number(variantIds.get(line.variant)));
    return { produto: { id: product }, descricao: line.name, quantidade: line.quantity, valor: line.price_cents / 100 };
  });
  return {
    numeroLoja: order.id,
    data: order.date,
    contato: { id: remoteId.parse(Number(contact)) },
    itens: items,
    desconto: { valor: order.discount / 100, unidade: "REAL" },
    transporte: { frete: order.shipping / 100 },
  };
}

export async function blingCreateSale(access: string, payload: ReturnType<typeof blingSalePayload>, request?: typeof fetch) {
  const response = z.object({ data: z.object({ id: remoteId }) }).parse(
    await blingSyncRequest(access, "/pedidos/vendas", payload, request),
  );
  return String(response.data.id);
}

export async function blingPostSaleStock(access: string, saleId: string, request?: typeof fetch) {
  const id = remoteId.parse(Number(saleId));
  await blingSyncRequest(access, `/pedidos/vendas/${id}/lancar-estoque`, null, request);
}
