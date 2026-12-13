import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const server=readFileSync("src/features/resale/api.server.ts","utf8");
const client=readFileSync("src/features/resale/page.tsx","utf8");

test("revenda: autenticação por senha só ocorre no cliente com CAPTCHA",()=>{
  assert.doesNotMatch(server,/signInWithPassword/,"The privileged registration endpoint must never spend a CAPTCHA token on a password grant");
  assert.match(server,/auth\.admin\.createUser/);
  assert.match(client,/TurnstileChallenge/);
  assert.match(client,/turnstileSiteKey/);
  assert.match(client,/options:\{captchaToken:captchaToken\|\|undefined\}/);
  assert.match(client,/result\.error\?\.code==="captcha_failed"/);
});

test("revenda: cadastro inicial pode ser retomado sem duplicar usuário",()=>{
  assert.match(server,/resale_store_name:name/);
  assert.match(server,/body\.action === "resume"/);
  assert.match(server,/public\.commercial_set_store_identity|commercial_set_store_identity/);
  assert.match(server,/\["pay","status","enter","resume"\]/);
  assert.match(client,/request\(\{action:"resume"\},access\)/);
  assert.match(client,/setResume\(true\)/);
});

test("revenda: erro de cadastro é específico sem alterar alerta de pagamento",()=>{
  const failure = server.slice(server.indexOf("export async function resalePost"));
  assert.match(failure,/action === "register" \|\| action === "resume"/);
  assert.match(failure,/Não foi possível concluir o cadastro/);
  assert.match(failure,/Se você já pagou, aguarde a confirmação/);
  assert.match(client,/A conta foi criada, mas não foi possível continuar/);
});
