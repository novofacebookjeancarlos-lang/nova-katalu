import { asaas, type Charge } from "../../lib/asaas.server.ts";

type InvoicePage = { data: Charge[]; hasMore: boolean };
type ReadPage = (path: string) => Promise<InvoicePage>;

/** One bounded, read-only invoice listing for base and independent recurring contracts. */
export async function listSubscriptionInvoices(
  provider: string, customer: string | null,
  read: ReadPage = path => asaas<InvoicePage>(path),
): Promise<Charge[]> {
  if (!/^sub_[a-zA-Z0-9_]+$/.test(provider) || !customer || !/^cus_[a-zA-Z0-9_]+$/.test(customer))
    throw Error("Vínculo financeiro indisponível.");
  const invoices: Charge[] = [];
  const seen = new Set<string>();
  for (let pageIndex=0; pageIndex<5; pageIndex++) {
    const page=await read(`/subscriptions/${encodeURIComponent(provider)}/payments?limit=100&offset=${invoices.length}`);
    if (!Array.isArray(page.data)||page.data.length>100||typeof page.hasMore!=="boolean"||(page.hasMore&&!page.data.length))
      throw Error("Faturas inconclusivas.");
    for (const invoice of page.data) {
      if (!invoice || !/^pay_[a-zA-Z0-9_]{1,145}$/.test(invoice.id) ||
          invoice.subscription!==provider || invoice.customer!==customer || seen.has(invoice.id))
        throw Error("Fatura divergente ou duplicada.");
      seen.add(invoice.id);
      invoices.push(invoice);
    }
    if (!page.hasMore) return invoices;
  }
  throw Error("Faturas em conciliação.");
}
