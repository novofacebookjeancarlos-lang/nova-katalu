import { orderedSections, type LayoutProps } from "../types";
import styles from "./styles.module.css";

export default function Geral({ header, categories, shortcuts, campaign, listing, product, footer, sectionOrder }: LayoutProps) {
  const hero = campaign && <section className={`vs-feature ${styles.hero ?? ""}`}><div className={styles.market}><div><h1>{campaign.title}</h1>{campaign.subtitle && <p>{campaign.subtitle}</p>}{campaign.action}</div>{campaign.image}</div></section>;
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
