import { test } from "node:test";
import assert from "node:assert/strict";
import { asaasEnvironment, asaasConfig } from "../src/lib/asaas.server.ts";

test("Asaas real: chave de produção configurada no Worker seleciona API real", () => {
  const env = { ASAAS_SANDBOX_KEY: "test", ASAAS_PRODUCTION_KEY: "real-only" };
  assert.equal(asaasEnvironment(env), "production");
  assert.deepEqual(asaasConfig(env), {
    mode: "production", key: "real-only", origin: "https://api.asaas.com/v3",
  });
  assert.equal(asaasEnvironment({ ...env, ASAAS_MODE: "production" }), "production");
  assert.throws(() => asaasEnvironment({ ...env, ASAAS_MODE: "sandbox" }), /inconsistente/);
  assert.equal(asaasEnvironment({ ...env, ASAAS_PRODUCTION_ENABLED: "false" }), "production"); // chave real decide
});

test("Asaas: somente sandbox quando não há chave real e nunca cair nele por falha", () => {
  assert.equal(asaasEnvironment({ ASAAS_SANDBOX_KEY: "test" }), "sandbox");
  assert.throws(() => asaasEnvironment({ ASAAS_MODE: "production" }), /não configurada/);
  assert.throws(() => asaasEnvironment({ ASAAS_MODE: "other" }), /inconsistente/);
  assert.throws(() => asaasConfig({ ASAAS_PRODUCTION_KEY: "real", ASAAS_MODE: "sandbox" }), /inconsistente/);
});
