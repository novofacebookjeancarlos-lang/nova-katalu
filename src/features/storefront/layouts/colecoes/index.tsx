import { orderedSections, type LayoutProps } from "../types";
import styles from "./styles.module.css";

export default function Colecoes({ header, categories, shortcuts, campaign, listing, product, footer, sectionOrder }: LayoutProps) {
  const hero = campaign && <section className={`vs-feature ${styles.hero ?? ""}`}><div className={styles.editorial}>{campaign.image}<div>{campaign.subtitle && <p>{campaign.subtitle}</p>}<h1>{campaign.title}</h1>{campaign.action}</div></div></section>;
  const categoryStrip = (categories || shortcuts) && <nav className={styles.collections} aria-label="Coleções">{shortcuts || categories}</nav>;
  const detail = product(({ gallery, heading, purchase, description, specs }) =>
    <>{gallery}<div className={styles.fitting}>{heading}{purchase}{description}{specs}</div></>);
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
