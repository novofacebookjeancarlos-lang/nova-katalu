export class RequestBodyTooLarge extends Error {}

export async function readBoundedJson(request: Request, maxBytes = 65536): Promise<unknown> {
  const reader = request.body?.getReader();
  if (!reader) throw new SyntaxError("JSON ausente.");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    if (Number(request.headers.get("content-length")) > maxBytes) throw new RequestBodyTooLarge();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) throw new RequestBodyTooLarge();
      chunks.push(value);
    }
  } catch (error) {
    void reader.cancel().catch(() => {});
    throw error;
  } finally {
    reader.releaseLock();
  }
  const decoder = new TextDecoder();
  let json = "";
  for (const chunk of chunks) json += decoder.decode(chunk, { stream: true });
  return JSON.parse(json + decoder.decode());
}
