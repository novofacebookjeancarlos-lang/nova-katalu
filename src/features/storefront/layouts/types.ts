import type { ReactNode } from "react";

/** Public product composition contract shared by the active storefront renderers. */
export type DetailSlots = {
  gallery: ReactNode; heading: ReactNode; purchase: ReactNode;
  description: ReactNode; specs: ReactNode;
};
