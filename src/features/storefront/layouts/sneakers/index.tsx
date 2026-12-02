import { orderedSections, type LayoutProps } from "../types";
import styles from "./styles.module.css";

export default function Sneakers({ header, categories, campaign, listing, product, footer, sectionOrder }: LayoutProps) {
  const custom = sectionOrder && orderedSections(sectionOrder, {
    banner: <div key="banner">{campaign}</div>,
    categories: <section className={styles.customCategories} key="categories" aria-label="Categorias">{categories}</section>,
    products: <div key="products">{listing}</div>,
  }, null);
  return <div className={styles.theme}>
    {header}
    {product || custom || <>{campaign}<div className={styles.browse}>
      <aside aria-label="Categorias de calçados">{categories}</aside>
      {listing}
    </div></>}
    {footer}
  </div>;
}
