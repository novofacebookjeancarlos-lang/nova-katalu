import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

// Node's test runner loads the same TS implementation as the Vite bundle.
const hook = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "../../lib/user-errors" && context.parentURL?.endsWith("/auth/credentials.ts")) {
      return next(specifier + ".ts", context);
    }
    return next(specifier, context);
  },
});
const { submitCredentials } = await import("../src/features/auth/credentials.ts");
hook.deregister();

test("recuperação: retorno uniforme quando Auth aceita, callback e validação local", async () => {
  const origin = "https://preview.example.invalid";
  const observed = [];
  const db = {auth: {
    async resetPasswordForEmail(email, options) {
      observed.push({email, ...options});
      return {error:null};
    },
    async updateUser() {
      assert.fail("A senha não pode ser atualizada sem sessão ou com confirmação diferente.");
    },
  }};
  const fields = new FormData();
  fields.set("email", "existente@example.invalid");
  const existing = await submitCredentials(db,"recuperar",fields,origin,false);
  fields.set("email", "inexistente@example.invalid");
  const absent = await submitCredentials(db,"recuperar",fields,origin,false);
  assert.deepEqual(existing, {kind:"recovery"});
  assert.deepEqual(absent, existing);
  assert.deepEqual(observed.map(x=>x.redirectTo), Array(2).fill(origin+"/acesso?modo=redefinir"));
  assert.equal((await submitCredentials(db,"redefinir",fields,origin,false)).kind,"error");
  fields.set("password","fixture-pass-01");
  fields.set("repeat","fixture-pass-02");
  assert.equal((await submitCredentials(db,"redefinir",fields,origin,true)).field,"repeat");
});
