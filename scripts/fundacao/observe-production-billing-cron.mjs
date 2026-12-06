import {spawn} from "node:child_process";
import {createInterface} from "node:readline";
import {pathToFileURL} from "node:url";

const stages = new Set(["configuration", "environment", "billing_environment", "billing_schema",
  "billing_account", "billing_wallet", "durable_provider_read", "durable_queue", "incremental_scan", "internal_http"]);
const categories = new Set(["configuration", "http", "transport", "environment", "rpc", "reported_failure",
  "exception", "account_verification", "schema", "paused", "queue", "pagination", "authentication", "payload"]);
const results = new Set(["ok", "failed", "partial"]);

function parseJson(text) {
  try { return JSON.parse(text); } catch { return null; }
}

export function extractFinancialCron(event) {
  if (event?.event?.cron !== "*/15 * * * *" || !Array.isArray(event.logs)) return [];
  return event.logs.flatMap(log => {
    const [record] = Array.isArray(log?.message) ? log.message : [];
    const entry = typeof record === "string" ? parseJson(record) : record;
    if (entry?.event !== "scheduled_job" || entry.routine !== "billing" ||
        !stages.has(entry.stage) || !results.has(entry.result)) return [];
    return [{
      stage: entry.stage,
      result: entry.result,
      category: categories.has(entry.category) ? entry.category : undefined,
      httpStatus: Number.isInteger(entry.httpStatus) && entry.httpStatus >= 100 && entry.httpStatus <= 599
        ? entry.httpStatus : undefined,
    }];
  });
}

export function verifiedFinancialCron(entries) {
  const required = ["billing_account", "billing_wallet", "durable_queue", "incremental_scan", "internal_http"];
  return required.every(stage => entries.some(entry => entry.stage === stage && entry.result === "ok")) &&
    entries.every(entry => entry.result === "ok");
}

async function checkPublishedSha() {
  const target = new URL(process.env.HEALTHCHECK_URL);
  if (target.origin !== "https://kataluu.com.br") throw Error("Origem de produção inválida.");
  const response = await fetch(new URL("/api/health", target), {signal: AbortSignal.timeout(15000), redirect: "error"});
  const health = response.ok ? await response.json().catch(() => null) : null;
  if (health?.status !== "ok" || health.release?.gitSha !== process.env.GITHUB_SHA) {
    throw Error("O SHA observado diverge da versão publicada.");
  }
}

async function observe() {
  if (process.env.WORKER_NAME !== "nova-katalu") throw Error("Worker de produção inválido.");
  await checkPublishedSha();
  // Wrangler manages the temporary tail session and deletes it on SIGTERM.
  const processTail = spawn("node_modules/.bin/wrangler", ["tail", "nova-katalu", "--format=json", "--search", "scheduled_job"], {
    stdio: ["ignore", "pipe", "ignore"],
  });
  const exited = new Promise(resolve => {
    processTail.once("error", () => resolve());
    processTail.once("exit", () => resolve());
  });
  const timeout = setTimeout(() => processTail.kill("SIGTERM"), 17 * 60 * 1000);
  const lines = createInterface({input: processTail.stdout, crlfDelay: Infinity});
  try {
    let payload = "";
    for await (const line of lines) {
      if (line.startsWith("{")) payload = line;
      else if (payload) payload += "\n" + line;
      if (!payload || payload.length > 1024 * 1024) {
        payload = "";
        continue;
      }
      // Wrangler JSON is formatted as one event object per invocation.
      if (!line.endsWith("}") || line.startsWith(" ") || line.startsWith("\t")) continue;
      const entries = extractFinancialCron(parseJson(payload));
      payload = "";
      if (entries.length === 0) continue;
      for (const entry of entries) console.info(JSON.stringify(entry));
      await checkPublishedSha();
      if (!verifiedFinancialCron(entries)) throw Error("O cron não comprovou carteira, fila e conciliação.");
      return;
    }
    throw Error("Nenhum evento financeiro elegível chegou pelo tail na janela de diagnóstico.");
  } finally {
    clearTimeout(timeout);
    lines.close();
    processTail.kill("SIGTERM");
    const hardStop = setTimeout(() => processTail.kill("SIGKILL"), 5000);
    await exited;
    clearTimeout(hardStop);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await observe().catch(error => {
    const message = error instanceof TypeError ? "Conexão de diagnóstico indisponível." : error.message;
    console.error(message);
    process.exitCode = 1;
  });
}
