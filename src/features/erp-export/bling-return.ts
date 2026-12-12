const results = ["connected", "error", "unavailable", "oauth_rejected", "rate_limited", "credentials", "storage_error"] as const;
export type BlingReturn = typeof results[number];

export function blingReturnUrl(result: BlingReturn) {
  const url = new URL("/painel", "https://app.kataluu.com.br");
  url.search = new URLSearchParams({ secao: "upgrades", upgrade: "erp_export", bling: result }).toString();
  return url.href;
}

export function readBlingReturn(search: string): BlingReturn | undefined {
  const query = new URLSearchParams(search);
  if (query.get("secao") !== "upgrades" || query.get("upgrade") !== "erp_export") return;
  const value = query.get("bling");
  return results.find(result => result === value);
}
