import type { SupabaseClient } from "@supabase/supabase-js";

const spreadsheetFormula = /^[\s\u0000-\u001f\ufeff]*[=+\-@]|^[\t\r\n]/;
const cell = (value: string | null) => {
  const text = value ?? "";
  return '"' + (spreadsheetFormula.test(text) ? "'" : "") + text.replaceAll('"', '""') + '"';
};

export async function exportCustomers(db: SupabaseClient, shop: string) {
  const pageSize = 500;
  const lines = ["Nome;Telefone;E-mail"];
  let cursor: string | undefined;
  for (;;) {
    const query = db.from("customers").select("id,name,phone,email").eq("store_id", shop).order("id").limit(pageSize);
    if (cursor) query.gt("id", cursor);
    const { data, error } = await query;
    if (error) throw error;
    for (const customer of data) lines.push([customer.name, customer.phone, customer.email].map(cell).join(";"));
    if (data.length < pageSize) break;
    cursor = data.at(-1)?.id;
  }
  const url = URL.createObjectURL(new Blob(["\ufeff", lines.join("\r\n")], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "clientes-katalu.csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
