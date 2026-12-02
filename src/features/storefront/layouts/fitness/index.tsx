import { Menu } from "lucide-react";
import { type LayoutProps } from "../types";
import styles from "./styles.module.css";

export default function Fitness({ header, categories, shortcuts, banner, listing, product, footer, sectionOrder }: LayoutProps) {
  const hero = banner ? <section className="vs-feature">{banner}</section> : null;
  const directory = categories && <nav className={styles.directory} aria-label="Tipos de produto">
    <span className={styles.directoryTitle}><Menu size={22} aria-hidden="true" /> Categorias</span>
    {categories}
  </nav>;
  const visualCategories = shortcuts && <nav className={styles.visualCategories} aria-label="Explore por categoria">{shortcuts}</nav>;
  const detail = product(({ gallery, heading, purchase, description, specs }) =>
    <>{gallery}<div className={styles.purchase}>{heading}{purchase}</div><div className={styles.nutrition}>{description}{specs}</div></>);
  return <div className={`vs-fitness ${styles.theme}`}>
    {header}
    {!detail && (!sectionOrder || sectionOrder.includes("categories")) && directory}
    {detail || <>
      {(!sectionOrder || sectionOrder.includes("banner")) && hero}
      {(!sectionOrder || sectionOrder.includes("categories")) && visualCategories}
      {(!sectionOrder || sectionOrder.includes("products")) && listing}
    </>}
    {footer}
  </div>;
}
