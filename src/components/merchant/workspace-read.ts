const workspaceReadTimeout = 10_000;

export async function readWorkspace<T>(
  read: (signal: AbortSignal) => PromiseLike<T>,
  cancellation?: AbortSignal,
): Promise<T> {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  cancellation?.addEventListener("abort", cancel, { once: true });
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(new Error("Tempo limite ao carregar os dados da loja."));
      }, workspaceReadTimeout);
    });
    return await Promise.race([read(controller.signal), deadline]);
  } finally {
    cancellation?.removeEventListener("abort", cancel);
    clearTimeout(timer);
  }
}
