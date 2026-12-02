#!/usr/bin/env node
/**
 * Contador reprodutível das chamadas VISÍVEIS NO NAVEGADOR.
 * Não mede chamadas Worker -> Supabase nem invocações reais no Cloudflare.
 * Nunca executar carga contra a produção.
 */
import { chromium } from "playwright";

const base = new URL(process.env.MEASURE_BASE_URL || "http://localhost:3000");
if (base.protocol !== "http:" && base.protocol !== "https:") throw new Error("Protocolo inválido.");
if (base.hostname === "kataluu.com.br" || base.hostname.endsWith(".kataluu.com.br"))
  throw new Error("Não execute esse script contra produção.");
if (!["localhost","127.0.0.1"].includes(base.hostname) &&
    process.env.MEASURE_ALLOW_PREVIEW !== "yes") throw new Error("Use localhost ou preview explicitamente autorizado.");

const catalogPath = process.env.MEASURE_CATALOG_PATH || "/loja/~geral";
if (!catalogPath.startsWith("/") || catalogPath.startsWith("//")) throw new Error("Caminho inválido.");
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage();
const calls = [];
let phase = "inicio";
page.on("request", request => {
  const url = new URL(request.url());
  const path = url.pathname;
  if (!url.hostname.endsWith("supabase.co") && url.origin !== base.origin) return;
  const kind = url.hostname.endsWith("supabase.co")
    ? path.startsWith("/rest/v1/rpc/") ? "supabase.rpc"
      : path.startsWith("/rest/v1/") ? "supabase.rest"
      : path.startsWith("/auth/v1/") ? "supabase.auth" : "supabase.outros"
    : path.startsWith("/api/") ? "worker.api"
      : path.includes("_serverFn") ? "worker.serverfn" : "site";
  calls.push({ phase, kind, route: path, method: request.method() });
});
const results = {};
async function scenario(name, action) {
  const before = calls.length;
  phase = name;
  try {
    await action();
    await page.waitForTimeout(700);
    const subset = calls.slice(before);
    const groups = {};
    for (const req of subset) groups[req.kind] = (groups[req.kind] || 0) + 1;
    results[name] = { calls: subset.length, groups, routes: subset.filter(x => x.kind !== "site") };
  } catch (error) {
    results[name] = { error: String(error) };
  }
}
try {
  await scenario("primeira_visita", () => page.goto(new URL(catalogPath, base).href, { waitUntil: "domcontentloaded" }));
  await scenario("revisita", () => page.reload({ waitUntil: "domcontentloaded" }));
  const link = page.locator('a[href*="/produto/"]').first();
  if (await link.count()) {
    await scenario("abrir_produto", () => link.click());
    await scenario("voltar", () => page.goBack({ waitUntil: "domcontentloaded" }));
  } else results.abrir_produto = { skipped: "Sem link de produto na página de fixture." };
} finally {
  await browser.close();
}
console.log(JSON.stringify({ base: base.origin, catalogPath, source: "browser-only", results }, null, 2));
