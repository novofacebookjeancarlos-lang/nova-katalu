import type { ReactNode } from "react";
import { money } from "../../lib/brand";
import type { ControlData } from "./repository";

export function Registry({ rows, columns, empty }: {
  rows: { id: string; cells: ReactNode[] }[]; columns: string[]; empty: string;
}) {
  if (!rows.length) return <p className="control-empty">{empty}</p>;
  return <div className="control-table-wrap"><table className="control-table">
    <thead><tr>{columns.map(column => <th scope="col" key={column}>{column}</th>)}</tr></thead>
    <tbody>{rows.map(({ id, cells }) => <tr key={id}>{cells.map((cell, index) =>
      index === 0 ? <th scope="row" key={columns[index]}>{cell}</th> : <td key={columns[index]}>{cell}</td>)}</tr>)}</tbody>
  </table></div>;
}

export function Overview({ stores, charges, events }: ControlData) {
  const active = stores.filter(store => store.subscription === "active" && !store.suspended_at).length;
  const received = charges.filter(charge => charge.status === "paid").reduce((sum, charge) => sum + charge.amount_cents, 0);
  return <>
    <dl className="control-metrics">
      <div><dt>Lojas cadastradas</dt><dd>{stores.length}</dd></div>
      <div><dt>Lojas com assinatura ativa</dt><dd>{active}</dd></div>
      <div><dt>Recebido nas cobranças exibidas</dt><dd>{money(received)}</dd></div>
    </dl>
    <section className="control-activity"><h2>Últimas ações administrativas</h2>
      <History events={events.slice(0, 5)} stores={stores} />
    </section>
  </>;
}

const timestamp = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });
const date = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: "UTC" });
const chargeLabels: Record<string, string> = { paid: "Paga", pending: "Pendente", overdue: "Vencida", refunded: "Estornada" };
const eventLabels: Record<string, string> = { suspended: "Suspensão", reactivated: "Reativação" };
const storeNames = (stores: ControlData["stores"]) => new Map(stores.map(store => [store.id, store.slug]));

export function Charges({ stores, charges }: Pick<ControlData, "stores" | "charges">) {
  const names = storeNames(stores);
  return <Registry columns={["Vencimento", "Loja", "Situação", "Valor"]} empty="Nenhuma cobrança registrada."
    rows={charges.map(charge => ({ id: charge.provider_payment_id,
      cells: [date.format(new Date(charge.due_on)), names.get(charge.store_id) ?? charge.store_id,
        chargeLabels[charge.status] ?? charge.status, money(charge.amount_cents)] }))} />;
}

export function History({ stores, events }: Pick<ControlData, "stores" | "events">) {
  const names = storeNames(stores);
  return <Registry columns={["Data", "Loja", "Ação", "Motivo", "Operador"]} empty="Nenhuma alteração registrada."
    rows={events.map(event => ({ id: event.id, cells: [timestamp.format(new Date(event.occurred_at)),
      names.get(event.store_id) ?? event.store_id, eventLabels[event.action] ?? event.action, event.reason, event.actor_id] }))} />;
}
