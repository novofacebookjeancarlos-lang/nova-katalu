// The only bucket accepted here is the private import binding, never the media bucket.
export const importTtl = 60 * 60 * 1000;
export const importCron = "*/5 * * * *";
// Only the original is time-limited; after this grace period a lost commit
// response is recorded as uncertain, not as a failure or a confirmed success.
export const commitReconciliationGrace = 15 * 60 * 1000;
export const expiredMessage = "O prazo de uma hora terminou. Envie o arquivo novamente para importar.";
export const maxImportBytes = 25 * 1024 * 1024;
export const validImportId = (id: string) => /^\d{13}-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id);
type Status = "uploading" | "ready" | "committing" | "success" | "failed" | "cancelled" | "expired" | "uncertain";
export type Job = { id: string; shop: string; actor: string; startedAt: number; expiresAt: number;
  status: Status; revision: number; digest?: string; finishedAt?: number; count?: number; error?: string };
type ObjectHead = { key: string; etag: string; uploaded: Date };
type ObjectBody = ObjectHead & { json<T>(): Promise<T> };
export interface ImportBucket {
  get(key: string): Promise<ObjectBody | null>;
  put(key: string, value: string | ArrayBuffer, options?: { onlyIf?: { etagMatches?: string; etagDoesNotMatch?: string } }): Promise<ObjectHead | null>;
  delete(key: string | string[]): Promise<void>;
  list(options: { prefix: string; cursor?: string; limit: number }): Promise<{ objects: ObjectHead[]; truncated: boolean; cursor?: string }>;
}
export const activeKey = (id: string) => "active/" + id + ".json";
export const originalKey = (id: string) => "temporary/" + id + "/original";
const historyKey = (id: string) => "history/" + id + ".json";
const terminal = (status: Status) => ["success","failed","cancelled","expired","uncertain"].includes(status);
export async function loadJob(bucket: ImportBucket, id: string) {
  if (!validImportId(id)) return null;
  const record = await bucket.get(activeKey(id));
  return record ? { job: await record.json<Job>(), etag: record.etag } : null;
}
export async function changeJob(bucket: ImportBucket, current: { job: Job; etag: string }, patch: Partial<Job>) {
  const job = { ...current.job, ...patch, revision: current.job.revision + 1 };
  const result = await bucket.put(activeKey(job.id), JSON.stringify(job), { onlyIf: { etagMatches: current.etag } });
  return result ? { job, etag: result.etag } : null;
}
export async function createJob(bucket: ImportBucket, shop: string, actor: string, now = Date.now()) {
  const id = String(now) + "-" + crypto.randomUUID();
  const job: Job = { id, shop, actor, startedAt: now, expiresAt: now + importTtl, status: "uploading", revision: 0 };
  const result = await bucket.put(activeKey(id), JSON.stringify(job), { onlyIf: { etagDoesNotMatch: "*" } });
  if (!result) throw new Error("Não foi possível iniciar a importação.");
  return { job, etag: result.etag };
}
async function* objects(bucket: ImportBucket, prefix: string) {
  let cursor: string | undefined;
  do {
    const page = await bucket.list({ prefix, cursor, limit: 100 });
    yield* page.objects;
    cursor = page.truncated ? page.cursor : undefined;
    if (page.truncated && !cursor) throw new Error("Paginação incompleta do R2.");
  } while (cursor);
}
// Terminal states are immutable. Keep their active marker until every delete and
// history write has succeeded; retries can safely repeat a delete of an absent key.
export async function disposeJob(bucket: ImportBucket, job: Job) {
  if (!validImportId(job.id) || !terminal(job.status)) throw new Error("Estado de limpeza inválido.");
  const prefix = "temporary/" + job.id + "/";
  for await (const object of objects(bucket, prefix)) await bucket.delete(object.key);
  const { id, shop, startedAt, expiresAt, status, finishedAt, count, error } = job;
  await bucket.put(historyKey(id), JSON.stringify({ id, shop, startedAt, expiresAt, status, finishedAt, count, error }));
  await bucket.delete(activeKey(id));
}
export async function settleJob(bucket: ImportBucket, current: { job: Job; etag: string }, status: "success" | "failed" | "cancelled" | "expired" | "uncertain", count = 0, error?: string, now = Date.now()) {
  const next = await changeJob(bucket, current, { status, finishedAt: now, count, error });
  if (!next) return false;
  try { await disposeJob(bucket, next.job); } catch { console.warn("import_cleanup_retry", next.job.id); }
  return true;
}
export async function sweepImports(bucket: ImportBucket, now = Date.now()) {
  const result = { startedAt: now, expired: 0, cleaned: 0, orphans: 0, failures: 0, pendingCommit: 0 };
  for await (const entry of objects(bucket, "active/")) {
    const id = entry.key.slice(7, -5);
    if (!validImportId(id) || entry.key !== activeKey(id)) continue;
    try {
      let current = await loadJob(bucket, id);
      if (!current || current.job.id !== id) continue;
      if (!terminal(current.job.status) && current.job.expiresAt <= now) {
        if (current.job.status === "committing") {
          // The commit RPC no longer reads the original. Never interrupt it or
          // label an unknown database outcome as a definitive failure.
          for await (const object of objects(bucket, "temporary/" + id + "/")) await bucket.delete(object.key);
          if (now < current.job.expiresAt + commitReconciliationGrace) {
            result.pendingCommit++;
            continue;
          }
          const uncertain = await changeJob(bucket, current, { status: "uncertain", finishedAt: now, count: 0,
            error: "Gravação não confirmada. Confira o catálogo antes de importar novamente." });
          if (!uncertain) continue;
          await disposeJob(bucket, uncertain.job);
          result.cleaned++;
          continue;
        }
        const next = await changeJob(bucket, current, { status: "expired", count: 0, error: expiredMessage, finishedAt: now });
        if (!next) continue;
        current = next;
        result.expired++;
      }
      if (terminal(current.job.status)) { await disposeJob(bucket, current.job); result.cleaned++; }
    } catch { result.failures++; }
  }
  // Only old objects with no active marker are orphans. No catalog or DB scans.
  for await (const entry of objects(bucket, "temporary/")) {
    const id = entry.key.split("/")[1] ?? "";
    if (!validImportId(id) || !entry.key.startsWith("temporary/" + id + "/") ||
      Number(id.slice(0, 13)) + importTtl > now) continue;
    try {
      if (!await loadJob(bucket, id)) { await bucket.delete(entry.key); result.orphans++; }
    } catch { result.failures++; }
  }
  const summary = { ...result, finishedAt: Date.now() };
  await bucket.put("operations/last-cleanup.json", JSON.stringify(summary));
  return summary;
}
