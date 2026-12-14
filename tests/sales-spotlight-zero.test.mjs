import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {test} from "node:test";
test("sem venda confirmada o painel usa estado compacto e não um gráfico artificial",()=>{
 const src=readFileSync("src/components/merchant/sales-spotlight.tsx","utf8");
 const css=readFileSync("src/components/merchant/sales-spotlight.css","utf8");
 assert.match(src,/hasConfirmedSale:boolean/);
 const sql=readFileSync("supabase/migrations/20261214131500_merchant_overview_summary.sql","utf8");
 assert.match(sql,/status = 'paid' or \(status = 'requested' and confirmed_at is not null\)/);
 assert.match(src,/if\(!hasConfirmedSale\)return/);
 assert.match(src,/Pedidos pendentes não entram no faturamento/);
 assert.match(css,/\.sales-spotlight\.ss-zero/);
 assert.match(src,/className="ss-chart"/);
});
