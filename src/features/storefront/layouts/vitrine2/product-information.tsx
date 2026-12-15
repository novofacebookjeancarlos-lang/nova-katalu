import type { Product, Variant } from "../../../../lib/catalog";
import type { FooterSettings } from "../../config/footer";
import { productInformationData } from "../../shared/product-information-data";
export function ProductInformation({product,variant,footer}:{product:Product;variant?:Variant;footer?:FooterSettings}){
  const {specs,hasInformation}=productInformationData(product,variant,footer);
  if(!hasInformation)return null;
  return <div className="v2-product-information-content">
    {(product.description||specs.length>0)&&<details><summary>Descrição do produto</summary><div>{product.description&&<p>{product.description}</p>}{specs.length>0&&<dl>{specs.map(([key,value])=><div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>}</div></details>}
    {footer?.measures&&<details><summary>Medidas</summary><p>{footer.measures}</p></details>}
    {footer?.returns&&<details><summary>Trocas e devoluções</summary><p>{footer.returns}</p></details>}
    {footer?.shipping&&<details><summary>Frete e entregas</summary><p>{footer.shipping}</p></details>}
  </div>;
}
