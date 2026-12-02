import { orderedSections, type LayoutProps } from "../types";
import styles from "./styles.module.css";

export default function Rituais({ header, categories, shortcuts, banner, listing, product, footer, sectionOrder }: LayoutProps) {
  const hero = banner ? <section className="vs-feature">{banner}</section> : null;
  const categoryStrip = (categories || shortcuts) && <nav className={styles.routines} aria-label="Rotinas e categorias">{shortcuts || categories}</nav>;
  const detail = product(({ gallery, heading, purchase, description, specs }) =>
    <>{gallery}<div className={styles.fragrance}>{heading}{description}{purchase}{specs}</div></>);
  const home = <>{hero}{categoryStrip}{listing}</>;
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
