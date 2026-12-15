import { createClient } from "@supabase/supabase-js";
// Share one auth client per browser tab to keep a single refresh lifecycle.
let merchantBrowserClient: ReturnType<typeof createClient> | null = null;
export function browserDb() {
  const url = import.meta.env.VITE_SUPABASE_URL;
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return null;
  if (typeof window === "undefined") return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  return merchantBrowserClient ??= createClient(url, key, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  });
}
export function publicDb(accessToken?: string) {
  const url = import.meta.env.VITE_SUPABASE_URL;
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }, global: { headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined, fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }) } });
}
