/** Records the user's open intent even before a lazy layout mounts its dialog.
 *  No business rules, DOM polling, delayed retries or layout-specific presentation.
 */
export interface BagDialogElement {
  readonly open: boolean;
  showModal(): void;
  close(): void;
}
export function createBagDialogController<T extends BagDialogElement=HTMLDialogElement>() {
  let element: T | null = null;
  let requested = false;
  function reconcile() {
    if (requested && element && !element.open) element.showModal();
  }
  return {
    attach(next: T | null) {
      element = next;
      reconcile();
    },
    open() {
      requested = true;
      reconcile();
    },
    close() {
      requested = false;
      if (element?.open) element.close();
    },
    didClose(closed: T) {
      // Native close events are dispatched asynchronously. Ignore stale events
      // from a detached element or one that has already reopened.
      if (closed === element && !closed.open) requested = false;
    },
  };
}
export type BagDialogController = ReturnType<typeof createBagDialogController<HTMLDialogElement>>;
