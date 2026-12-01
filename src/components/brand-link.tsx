import { brand } from "../lib/brand";

export function BrandLink() {
  return <a className="use-link-brand" href="/">
    <img src={brand.logo} alt="" width={42} height={42} />
    <span>{brand.name}</span>
  </a>;
}
