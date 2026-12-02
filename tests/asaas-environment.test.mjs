import { test } from "node:test";
import assert from "node:assert/strict";
import { asaasEnvironment, asaasConfig } from "../src/lib/asaas.server.ts";

test("Asaas: ambiente padrão é sempre sandbox e nunca usa chave real por engano", () => {
  const env = { ASAAS_SANDBOX_KEY: "sandbox-only", ASAAS_PRODUCTION_KEY: "real-only" };
  assert.equal(asaasEnvironment(env), "sandbox");
  assert.deepEqual(asaasConfig(env), {
    mode: "sandbox", key: "sandbox-only", origin: "https://api-sandbox.asaas.com/v3",
  });
  assert.throws(() => asaasConfig({ ASAAS_MODE: "sandbox", ASAAS_PRODUCTION_KEY: "real-only" }), /não configurada/);
});

test("Asaas: produção depende de duas configurações explícitas", () => {
  assert.throws(() => asaasEnvironment({ ASAAS_MODE: "production" }), /não homologado/);
  assert.throws(() => asaasEnvironment({ ASAAS_MODE: "other", ASAAS_PRODUCTION_ENABLED: "true" }), /inválido/);
  assert.throws(() => asaasConfig({ ASAAS_MODE: "production", ASAAS_PRODUCTION_ENABLED: "true" }), /não configurada/);
  assert.deepEqual(asaasConfig({
    ASAAS_MODE: "production", ASAAS_PRODUCTION_ENABLED: "true", ASAAS_PRODUCTION_KEY: "live",
    ASAAS_SANDBOX_KEY: "sandbox",
  }), { mode: "production", key: "live", origin: "https://api.asaas.com/v3" });
});
