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
