import type { Theme } from "../../../lib/catalog";
export const storefrontBanner = { width: 1536, height: 576, ratio: "8:3" } as const;
export const maxBanners = 10;
export function getBanners(theme: { banner?: string; banners?: string[] }): string[] {
  const values = Array.isArray(theme.banners) ? theme.banners : [theme.banner];
  return [...new Set(values.filter((url): url is string => typeof url === "string" && url.trim().length > 0))].slice(0, maxBanners);
}
export function bannerPatch(urls: string[]) {
  const banners = getBanners({ banners: urls });
  return { banners, banner: banners[0] };
}
export function moveBanner(urls: string[], from: number, to: number) {
  if (from < 0 || to < 0 || from >= urls.length || to >= urls.length) return urls;
  const result = [...urls]; const [url] = result.splice(from, 1);
  result.splice(to, 0, url!); return result;
}

/** Legacy common banners belong to desktop only until V2 is explicitly edited.
 * Empty arrays are deliberate: never copy an image to the other device. */
export function getVitrine2Banners(theme: Pick<Theme,"banner"|"banners"|"settingsByLayout">, device:"desktop"|"mobile"):string[]{
 const options=theme.settingsByLayout?.vitrine2;
 if(device==="mobile")return getBanners({banners:options?.mobileBanners??[]});
 return getBanners({banners:options?.desktopBanners??getBanners(theme)});
}

/** Stable page-position slots. Existing shops retain their prior V2 arrays
 * until they explicitly edit an individual slot. "": intentionally blank. */
export type V2BannerSection = "hero" | "middle" | "bottom";
export type V2BannerDevice = "desktop" | "mobile";
export function getVitrine2SectionBanners(
  theme: Pick<Theme,"banner"|"banners"|"settingsByLayout">,
  section: V2BannerSection, device: V2BannerDevice,
): string[] {
  const field = `${section}${device==="desktop"?"Desktop":"Mobile"}` as const;
  const explicit = theme.settingsByLayout?.vitrine2?.[field];
  if (explicit !== undefined) return explicit ? [explicit] : [];
  const older = getVitrine2Banners(theme,device);
  return section==="hero" ? older.slice(0,1)
    : section==="middle" ? older.slice(1,2) : older.slice(2);
}

/** Per-device catalog banners. Legacy images remain the fallback until edited. */
export function getLayoutBanners(theme:Theme,device:V2BannerDevice):string[]{
 const options=theme.settingsByLayout?.[theme.layoutId];
 const saved=device==="desktop"?options?.desktopBanners:options?.mobileBanners;
 return saved===undefined?getBanners(theme):getBanners({banners:saved});
}
export function hasLayoutBanners(theme:Theme,mode?:string):boolean{
 if(mode==="storefront")return false;
 const options=theme.settingsByLayout?.[theme.layoutId];
 return options?.desktopBanners!==undefined||options?.mobileBanners!==undefined;
}
