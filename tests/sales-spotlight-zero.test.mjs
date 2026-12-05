import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {test} from "node:test";
test("sem venda confirmada o painel usa estado compacto e não um gráfico artificial",()=>{
 const src=readFileSync("src/components/merchant/sales-spotlight.tsx","utf8");
 const css=readFileSync("src/components/merchant/sales-spotlight.css","utf8");
 assert.match(src,/hasConfirmedSale=orders\.some/);
 assert.match(src,/o\.status==="paid"/);
 assert.match(src,/o\.status==="requested"&&Boolean\(o\.confirmed_at\)/);
 assert.match(src,/if\(!hasConfirmedSale\)return/);
 assert.match(src,/Pedidos pendentes não entram no faturamento/);
 assert.match(css,/\.sales-spotlight\.ss-zero/);
 assert.match(src,/className="ss-chart"/);
});
