import { test } from "node:test";
import assert from "node:assert/strict";
import { bootstrapOwnerMatches } from "../src/features/control/bootstrap-auth.server.ts";

test("somente e-mail confirmado, explicitamente configurado, inicializa Control", () => {
  assert.equal(bootstrapOwnerMatches("Responsavel@Exemplo.COM", "responsavel@exemplo.com", true), true);
  assert.equal(bootstrapOwnerMatches("Responsavel@Exemplo.COM", "outro@exemplo.com", true), false);
  assert.equal(bootstrapOwnerMatches("responsavel@exemplo.com", "responsavel@exemplo.com", false), false);
  assert.equal(bootstrapOwnerMatches("", "responsavel@exemplo.com", true), false);
  assert.equal(bootstrapOwnerMatches(undefined, "responsavel@exemplo.com", true), false);
  assert.equal(bootstrapOwnerMatches("sem-email", "sem-email", true), false);
});
