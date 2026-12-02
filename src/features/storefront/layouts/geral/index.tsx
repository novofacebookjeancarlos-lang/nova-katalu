import { orderedSections, type LayoutProps } from "../types";
import styles from "./styles.module.css";

export default function Geral({ header, categories, shortcuts, banner, listing, product, footer, sectionOrder }: LayoutProps) {
  const hero = banner ? <section className="vs-feature">{banner}</section> : null;
  const categoryStrip = categories && <nav className={styles.categories} aria-label="Departamentos">{categories}</nav>;
  const detail = product(({ gallery, heading, purchase, description, specs }) =>
    <>{gallery}<div className={styles.order}>{heading}{purchase}</div><div className={styles.details}>{description}{specs}</div></>);
  const home = <>{categoryStrip}{hero}{listing}</>;
  return <div className={styles.theme}>
    {header}
    {detail || orderedSections(sectionOrder, {
      banner: <div key="banner">{hero}</div>,
      categories: <div key="categories">{categoryStrip}</div>,
      products: <div key="products">{listing}</div>,
    }, home)}
    {footer}
  </div>;
}
