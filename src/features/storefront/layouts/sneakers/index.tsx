import { orderedSections, type LayoutProps } from "../types";
import styles from "./styles.module.css";

export default function Sneakers({ header, categories, shortcuts, campaign, listing, product, footer, sectionOrder }: LayoutProps) {
  const hero = campaign && <section className={`vs-feature ${styles.hero ?? ""}`}><div className={styles.launch}>{campaign.image}<div><h1>{campaign.title}</h1>{campaign.subtitle && <p>{campaign.subtitle}</p>}{campaign.action}</div></div></section>;
  const categoryStrip = categories && <aside className={styles.side} aria-label="Categorias de calçados">{categories}</aside>;
  const detail = product(({ gallery, heading, purchase, description, specs }) =>
    <><div className={styles.shoeHead}>{heading}</div>{gallery}<div className={styles.shoeOrder}>{purchase}{specs}</div><div className={styles.shoeDescription}>{description}</div></>);
  const home = <>{hero}<div className={styles.browse}>{categoryStrip}{listing}</div></>;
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
