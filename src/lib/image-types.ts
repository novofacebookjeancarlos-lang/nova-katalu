const extensions: Record<string, string> = {
  "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/avif": "avif",
};

export const maxImageBytes = 5 * 1024 * 1024;
export const imageExtension = (type: string) => Object.hasOwn(extensions, type) ? extensions[type] : undefined;

const ascii = (bytes: Uint8Array, start: number, word: string) =>
  [...word].every((letter, index) => bytes[start + index] === letter.charCodeAt(0));

/** SEG-07: não confiar apenas no Content-Type enviado pelo navegador. */
export function matchesImageSignature(type: string, bytes: Uint8Array): boolean {
  if (type === "image/jpeg") return bytes.length >= 3 &&
    bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (type === "image/png") return bytes.length >= 8 &&
    [0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a].every((value,i) => bytes[i] === value);
  if (type === "image/webp") return bytes.length >= 12 &&
    ascii(bytes,0,"RIFF") && ascii(bytes,8,"WEBP");
  if (type === "image/avif") {
    if (bytes.length < 16 || !ascii(bytes,4,"ftyp")) return false;
    const brandBytes = bytes.subarray(8,Math.min(bytes.length,64));
    for (let i=0;i<=brandBytes.length-4;i++)
      if (ascii(brandBytes,i,"avif") || ascii(brandBytes,i,"avis")) return true;
  }
  return false;
}
