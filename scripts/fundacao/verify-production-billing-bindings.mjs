import {pathToFileURL} from "node:url";
import {productionBillingVars} from "./configure-production-worker.mjs";

export function verifyBillingBindings(settings) {
  if (!Array.isArray(settings?.compatibility_flags) || !settings.compatibility_flags.includes("fetch_redirect_error")) {
    throw Error("Proteção contra redirecionamento ausente no Worker publicado.");
  }
  if (!Array.isArray(settings?.bindings)) throw Error("Cloudflare não retornou os bindings do Worker.");
  const bindings = new Map(settings.bindings.map(binding => [binding.name, binding]));
  for (const [name, expected] of Object.entries(productionBillingVars)) {
    const binding = bindings.get(name);
    if (binding?.type !== "plain_text" || binding.text !== expected) {
      throw Error(`Flag de produção ausente ou divergente: ${name}`);
    }
  }
  for (const name of ["ASAAS_PLATFORM_ACCOUNT_ID", "ASAAS_PLATFORM_WALLET_ID"]) {
    const binding = bindings.get(name);
    if (binding?.type !== "secret_text" &&
        (binding?.type !== "plain_text" || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(binding.text))) {
      throw Error(`Identidade Asaas ausente ou malformada: ${name}`);
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_API_TOKEN: token, WORKER_NAME: workerName } = process.env;
  if (workerName !== "nova-katalu" || !account || !token) throw Error("Escopo Cloudflare inválido.");
  const response = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(account)}/workers/scripts/${workerName}/settings`,
    {headers: {Authorization: `Bearer ${token}`}, signal: AbortSignal.timeout(15000)},
  );
  if (!response.ok) throw Error(`Consulta de bindings Cloudflare falhou (HTTP ${response.status}).`);
  const payload = await response.json().catch(() => null);
  if (payload?.success !== true) throw Error("Cloudflare retornou uma resposta inválida de bindings.");
  verifyBillingBindings(payload.result);
  console.info("Flags financeiras publicadas conferidas. Bindings de conta e carteira presentes.");
}
