import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const page=readFileSync("src/features/resale/page.tsx","utf8");
const style=readFileSync("src/features/resale/resale.css","utf8");

test("revenda usa cards de licença exclusivos sem reaproveitar layout antigo de onboarding",()=>{
  assert.match(page,/className="resale-license-option"/);
  assert.match(page,/className="resale-license-radio"/);
  assert.match(page,/className="resale-license-indicator"/);
  assert.doesNotMatch(page,/className="lifetime-choice"/);
  assert.doesNotMatch(page,/import "\.\.\/onboarding\/lifetime-plan\.css"/);
  assert.match(page,/import "\.\/resale\.css"/);
  assert.match(style,/\.ka-auth \.access-fields \.resale-license-option > input\[type="radio"\]/);
  assert.match(style,/min-height:0/);
  assert.match(style,/clip-path:inset\(50%\)/);
});
test("revenda mantém nomes e opções enviados ao servidor e botão de Pix controlado",()=>{
  assert.match(page,/name="mode"/);
  assert.match(page,/name="billingName"/);
  assert.match(page,/name="cpfCnpj"/);
  assert.match(page,/disabled=\{busy\|\|!selected\}/);
  assert.match(page,/onPay/);
  assert.match(page,/money\(option\.cents\)/);
  assert.match(page,/Pagamento único, sem mensalidade/);
});
test("estilos de revenda usam tokens e não forçam CSS legado",()=>{
  assert.match(style,/var\(--vt-blue\)/);
  assert.match(style,/var\(--vt-space-4\)/);
  assert.doesNotMatch(style,/!important/);
  assert.doesNotMatch(style,/#(?:[0-9a-f]{3}|[0-9a-f]{6})\b/i);
});
