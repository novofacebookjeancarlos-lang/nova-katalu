import type { ReactNode } from "react";
import type { SectionId } from "../config/layout-settings";

export type DetailSlots = {
  gallery: ReactNode; heading: ReactNode; purchase: ReactNode; description: ReactNode; specs: ReactNode;
};
export type LayoutProps = {
  sectionOrder?: SectionId[];
  header: ReactNode;
  categories: ReactNode;
  shortcuts: ReactNode;
  banner?: ReactNode;
  listing: ReactNode;
  product: (compose: (slots: DetailSlots) => ReactNode) => ReactNode;
  footer: ReactNode;
};

export function orderedSections(order: SectionId[] | undefined, slots: Record<SectionId, ReactNode>, fallback: ReactNode) {
  return order ? order.map(section => slots[section]) : fallback;
}
