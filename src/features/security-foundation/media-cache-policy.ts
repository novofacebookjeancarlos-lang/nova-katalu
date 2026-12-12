// R2 objects may be draft or belong to a suspended store. Do not persist them in shared caches.
// Authorization of reads is a separate contract; this policy does not grant access.
export function mediaResponseHeaders(contentType?: string): Record<string, string> {
  return {
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    ...(contentType ? { "Content-Type": contentType } : {}),
  };
}
