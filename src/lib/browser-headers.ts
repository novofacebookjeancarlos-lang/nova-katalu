const framePolicy = "frame-ancestors 'none'; object-src 'none'; base-uri 'self'";

function supabaseOrigin(configuredUrl?: string) {
  if (!configuredUrl) return "";
  try {
    const url = new URL(configuredUrl);
    return url.protocol === "https:" ? " " + url.origin : "";
  } catch {
    return "";
  }
}

export function withBrowserHeaders(request: Request, response: Response, supabaseUrl?: string) {
  const headers = new Headers(response.headers);
  headers.set("X-Content-Type-Options", "nosniff");
  if (!headers.has("Referrer-Policy")) {
    headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  }
  if (new URL(request.url).protocol === "https:") {
    // Apply per host so preview and customer domains do not opt their subdomains in.
    headers.set("Strict-Transport-Security", "max-age=31536000");
  }

  if (headers.get("Content-Type")?.toLowerCase().startsWith("text/html")) {
    headers.set("X-Frame-Options", "DENY");
    headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    if (headers.has("Content-Security-Policy")) {
      headers.append("Content-Security-Policy", framePolicy);
    } else {
      headers.set("Content-Security-Policy", framePolicy);
    }
    const candidate = [
      "default-src 'self'",
      "script-src 'self' https://challenges.cloudflare.com",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' https: data: blob:",
      "font-src 'self'",
      "connect-src 'self'" + supabaseOrigin(supabaseUrl),
      "frame-src https://challenges.cloudflare.com",
      "form-action 'self'",
      framePolicy,
    ].join("; ");
    if (!headers.has("Content-Security-Policy-Report-Only")) {
      headers.set("Content-Security-Policy-Report-Only", candidate);
    }
  }

  return new Response(response.body, {status: response.status, statusText: response.statusText, headers});
}
