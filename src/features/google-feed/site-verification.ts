const tokenPattern = /^[A-Za-z0-9_-]{1,255}$/;
const htmlTag = /^<meta\s+name\s*=\s*["']google-site-verification["']\s+content\s*=\s*["']([A-Za-z0-9_-]{1,255})["']\s*\/?>$/i;

export function googleVerificationToken(value: string) {
  const input = value.trim();
  if (tokenPattern.test(input)) return input;
  return htmlTag.exec(input)?.[1];
}

export function googleVerificationMeta(token: string | null | undefined) {
  if (!token || !tokenPattern.test(token)) return undefined;
  return { name: "google-site-verification", content: token };
}
