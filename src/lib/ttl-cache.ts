/**
 * Tiny in-memory TTL cache with in-flight de-duplication.
 *
 * - In a Cloudflare Worker it lives per isolate: many visitors hitting the same store inside the
 *   TTL share ONE Supabase call instead of one each.
 * - In the browser it lives per tab: back/forward and tab-refocus do not refetch.
 * Only successful results are kept; a rejected loader is never cached.
 */
export function createTtlCache<T>(ttlMs: number, maxEntries = 500) {
  const entries = new Map<string, { at: number; value: T }>();
  const inflight = new Map<string, Promise<T>>();
  return {
    async get(key: string, load: () => Promise<T>, cacheable: (value: T) => boolean = () => true): Promise<T> {
      const hit = entries.get(key);
      if (hit && Date.now() - hit.at < ttlMs) return hit.value;
      const pending = inflight.get(key);
      if (pending) return pending;
      const run = load().then(value => {
        if (cacheable(value)) {
          entries.delete(key);
          if (entries.size >= maxEntries) entries.delete(entries.keys().next().value!);
          entries.set(key, { at: Date.now(), value });
        }
        return value;
      }).finally(() => { inflight.delete(key); });
      inflight.set(key, run);
      return run;
    },
  };
}
