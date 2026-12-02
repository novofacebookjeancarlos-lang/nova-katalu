import type { ReactNode } from "react";

import type { SectionId } from "../config/layout-settings";

export type LayoutProps = {
  sectionOrder?: SectionId[];
  header: ReactNode;
  categories: ReactNode;
  campaign: ReactNode;
  listing: ReactNode;
  product: ReactNode;
  footer: ReactNode;
};

export function orderedSections(order: SectionId[] | undefined, slots: Record<SectionId, ReactNode>, fallback: ReactNode) {
  return order ? order.map(section => slots[section]) : fallback;
}
