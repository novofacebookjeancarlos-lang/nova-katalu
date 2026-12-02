import { orderedSections, type LayoutProps } from "../types";
import styles from "./styles.module.css";

export default function Fitness({ header, categories, shortcuts, campaign, listing, product, footer, sectionOrder }: LayoutProps) {
  const hero = campaign && <section className={`vs-feature ${styles.hero ?? ""}`}><div className={styles.performance}><div>{campaign.subtitle && <p>{campaign.subtitle}</p>}<h1>{campaign.title}</h1>{campaign.action}</div>{campaign.image}</div></section>;
  const categoryStrip = categories && <nav className={styles.directory} aria-label="Tipos de produto">{categories}</nav>;
  const detail = product(({ gallery, heading, purchase, description, specs }) =>
    <>{gallery}<div>{heading}{purchase}</div><div className={styles.nutrition}>{description}{specs}</div></>);
  const home = <>{hero}<div className={styles.training}>{categoryStrip}{shortcuts}</div>{listing}</>;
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
