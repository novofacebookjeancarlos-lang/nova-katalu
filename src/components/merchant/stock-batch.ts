export type StockBatch = {
  items: { variation: string; operationId: string }[];
  quantity: number;
  reason: string;
  completed: number;
};

export function createStockBatch(ids: string[], quantity: number, reason: string, nextId = () => crypto.randomUUID()): StockBatch {
  if (!ids.length || !Number.isSafeInteger(quantity) || quantity === 0 || Math.abs(quantity) > 2147483647 || !reason.trim()) {
    throw new Error("Invalid stock movement");
  }
  return {items: [...new Set(ids)].map(variation => ({variation, operationId: nextId()})), quantity, reason: reason.trim(), completed: 0};
}

// Each variation uses the existing transactional authority and its own stable idempotency key.
// A failed or ambiguous response stops the batch; the next attempt resumes at that same item.
export async function resumeStockBatch(batch: StockBatch, apply: (item: StockBatch["items"][number]) => Promise<void>) {
  while (batch.completed < batch.items.length) {
    await apply(batch.items[batch.completed]);
    batch.completed++;
  }
}

export function matchesStockSearch(title: string, search: string) {
  const normalize = (value: string) => value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("pt-BR");
  const haystack = normalize(title);
  return normalize(search).trim().split(/\s+/).every(word => haystack.includes(word));
}
