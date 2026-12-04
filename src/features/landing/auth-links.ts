import { canonicalPageUrl, publicStoreDomain } from "../../lib/host-routing";

const base = import.meta.env.VITE_USELINK_BASE_DOMAIN?.trim() || publicStoreDomain;
const cutover = import.meta.env.VITE_KATALU_CANONICAL_HOSTS === "true";

function accessLink(path: string) {
  return canonicalPageUrl(new URL(path, "https://" + base), base, cutover)?.href ?? path;
}

export const login = accessLink("/acesso");
export const signup = accessLink("/acesso?modo=cadastro");
