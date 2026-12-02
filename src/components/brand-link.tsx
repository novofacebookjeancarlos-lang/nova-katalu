import { brand } from "../lib/brand";

export function BrandLink({ href = "/", className = "", tone = "light" }: {
  href?: string;
  className?: string;
  tone?: "light" | "dark";
}) {
  return <a className={["katalu-brand", className].filter(Boolean).join(" ")} href={href}>
    <img src={tone === "dark" ? brand.logoOnDark : brand.logo} alt={brand.name} width={640} height={224} />
  </a>;
}
