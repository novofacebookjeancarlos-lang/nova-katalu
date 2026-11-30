const extensions: Record<string, string> = {
  "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/avif": "avif",
};

export const maxImageBytes = 5 * 1024 * 1024;
export const imageExtension = (type: string) => Object.hasOwn(extensions, type) ? extensions[type] : undefined;
