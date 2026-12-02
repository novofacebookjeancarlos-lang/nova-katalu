import { orderedSections, type LayoutProps } from "../types";
import styles from "./styles.module.css";

export default function Fitness({ header, categories, campaign, listing, product, footer, sectionOrder }: LayoutProps) {
  const custom = sectionOrder && orderedSections(sectionOrder, {
    banner: <div key="banner">{campaign}</div>,
    categories: <section className={styles.customCategories} key="categories" aria-label="Categorias">{categories}</section>,
    products: <div key="products">{listing}</div>,
  }, null);
  return <div className={styles.theme}>
    {header}
    {product || custom || <>
      <div className={styles.highlights}>{campaign}
        <nav className={styles.directory} aria-label="Tipos de produto">{categories}</nav>
      </div>
      {listing}
    </>}
    {footer}
  </div>;
}
