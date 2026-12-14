// R2 objects may be draft or belong to a suspended store. Do not persist them in shared caches.
// Authorization of reads is a separate contract; this policy does not grant access.
export function mediaResponseHeaders(contentType?: string): Record<string, string> {
  return {
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    ...(contentType ? { "Content-Type": contentType } : {}),
  };
}

/**
 * Cache lifetimes for images that `public_media_reference_allowed` has ALREADY approved
 * (published, store active, license valid). Object keys end in a random UUID per upload, so
 * the bytes behind a key never change; only the *permission* can change (unpublish/suspend).
 * The edge copy is short so a suspension takes effect within an hour; browsers keep it longer
 * because the visitor has already been shown the image.
 * Draft/owner reads and every error response keep using `mediaResponseHeaders` (no-store).
 */
export const publicMediaBrowserSeconds = 60 * 60 * 24;
export const publicMediaEdgeSeconds = 60 * 60;

export function publicMediaResponseHeaders(contentType: string, scope: "browser" | "edge" = "browser"): Record<string, string> {
  const seconds = scope === "edge" ? publicMediaEdgeSeconds : publicMediaBrowserSeconds;
  return {
    "Cache-Control": "public, max-age=" + seconds + (scope === "browser" ? ", s-maxage=0, must-revalidate" : ""),
    "X-Content-Type-Options": "nosniff",
    "Content-Type": contentType,
    ...(scope === "browser" ? { Vary: "Authorization" } : {}),
  };
}
