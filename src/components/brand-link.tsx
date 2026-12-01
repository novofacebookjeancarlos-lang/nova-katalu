import { brand } from "../lib/brand";

export function BrandLink({ href = "/", className = "" }: { href?: string; className?: string }) {
  return <a className={["use-link-brand", className].filter(Boolean).join(" ")} href={href}>
    <img src={brand.logo} alt="" width={42} height={42} />
    <span>{brand.name}</span>
  </a>;
}
