import { orderedSections, type LayoutProps } from "../types";
import styles from "./styles.module.css";

export default function Fitness({ header, categories, campaign, listing, product, footer, sectionOrder }: LayoutProps) {
  const hero = campaign && <section className={`vs-feature ${styles.hero}`} data-banner={Boolean(campaign.image)}>
    <div className={styles.campaignCopy}>
      {campaign.subtitle && <p>{campaign.subtitle}</p>}
      <h1>{campaign.title}</h1>
      {campaign.action}
    </div>
    {campaign.image && <div className={styles.campaignImage}>{campaign.image}</div>}
  </section>;
  const directory = categories && <nav className={styles.directory} aria-label="Tipos de produto">{categories}</nav>;
  const detail = product(({ gallery, heading, purchase, description, specs }) =>
    <>{gallery}<div className={styles.purchase}>{heading}{purchase}</div><div className={styles.nutrition}>{description}{specs}</div></>);
  return <div className={styles.theme}>
    {header}
    {!detail && (!sectionOrder || sectionOrder.includes("categories")) && directory}
    {detail || orderedSections(sectionOrder, {
      banner: <div key="banner">{hero}</div>,
      categories: null,
      products: <div key="products">{listing}</div>,
    }, <>{hero}{listing}</>)}
    {footer}
  </div>;
}
