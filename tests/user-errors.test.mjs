import assert from "node:assert/strict";
import { test } from "node:test";
import { apiError, UserError, userErrorMessage } from "../src/lib/user-errors.ts";

test("detalhes técnicos e objetos desconhecidos recebem a mensagem da operação", () => {
  const fallback = "Confira os dados e tente novamente.";
  for (const error of [
    new Error('column reference "phone" is ambiguous'),
    { code: "42702", message: "database internals", hint: "private hint" },
    { code: "constructor", message: "__proto__" },
    "Failed to fetch",
    null,
  ]) assert.equal(userErrorMessage(error, fallback), fallback);
});

test("mensagens de estoque, sessão e validação permanecem acionáveis", () => {
  assert.match(userErrorMessage({ message: "Variação indisponível ou saldo insuficiente" }, ""), /Confira a quantidade/);
  assert.match(userErrorMessage({ code: "PGRST301", message: "JWT expired" }, ""), /Entre novamente/);
  assert.equal(userErrorMessage(new UserError("Escolha uma imagem menor."), ""), "Escolha uma imagem menor.");
});

test("respostas HTTP desconhecidas não passam detalhes para a tela", () => {
  assert.equal(apiError(500, "TypeError: Fetch failed", {}, "Tente novamente.").message, "Tente novamente.");
  assert.equal(apiError(409, "known", { known: "Confira seu plano." }, "").message, "Confira seu plano.");
  assert.match(apiError(401, "JWT expired", {}, "").message, /Entre novamente/);
});
