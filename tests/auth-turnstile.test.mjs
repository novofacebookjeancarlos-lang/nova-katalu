import {randomUUID} from "node:crypto";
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

test("cadastro, login e recuperação encaminham o desafio ao Supabase Auth", async () => {
  const token = "fixture-turnstile-token";
  const calls = [];
  const db = {auth: {
    async signUp(input) {calls.push(input.options); return {data:{session:null},error:null};},
    async signInWithPassword(input) {calls.push(input.options); return {error:null};},
    async resetPasswordForEmail(_email,options) {calls.push(options); return {error:null};},
  }};
  const fields = new FormData();
  fields.set("full_name","Conta fictícia");
  fields.set("email","teste@example.invalid");
  fields.set("password",randomUUID());
  for (const mode of ["cadastro","entrar","recuperar"]) {
    await submitCredentials(db,mode,fields,"https://preview.example.invalid",false,undefined,token);
  }
  assert.deepEqual(calls.map(value=>value.captchaToken),[token,token,token]);
  assert.equal(calls[2].redirectTo,"https://preview.example.invalid/acesso?modo=redefinir");
});
