import type {Catalog} from "../../../../lib/catalog";
import {brand} from "../../../../lib/brand";
import {safePublicLink,socialLabels,socialNames,type FooterSettings} from "../../config/footer";

const policyLinks:[keyof FooterSettings,string][]=[["about","Quem somos"],["privacy","Política de privacidade"],["returns","Trocas e devoluções"],["shipping","Frete e entrega"],["faq","Perguntas frequentes"]];
export function MenswearFooter({catalog}:{catalog:Catalog}){
 const {theme}=catalog,footer=theme.settings?.footer;
 const policies=policyLinks.flatMap(([key,label])=>{const value=footer?.[key];return typeof value==="string"&&value.trim()?[{label,value}]:[];});
 const socials=socialNames.flatMap(name=>{const href=safePublicLink(footer?.social?.[name]);return href?[{label:socialLabels[name],href}]:[];});
 const email=footer?.email?.trim(),phone=footer?.phone?.replace(/[^+\d]/g,"");
 return <footer className="pm-footer"><div className="pm-footer-main"><div><strong>{theme.name}</strong>{theme.segment&&<p>{theme.segment}</p>}</div>
 {policies.length>0&&<div className="pm-footer-policies">{policies.map(p=><details key={p.label}><summary>{p.label}</summary><p>{p.value}</p></details>)}</div>}
 {(socials.length>0||email||phone||footer?.address||footer?.hours)&&<div className="pm-footer-contact">{socials.map(s=><a key={s.label} href={s.href} target="_blank" rel="noopener noreferrer">{s.label}</a>)}{email&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)&&<a href={"mailto:"+email}>{email}</a>}{phone&&<a href={"tel:"+phone}>{footer?.phone}</a>}{footer?.address&&<p>{footer.address}</p>}{footer?.hours&&<p>{footer.hours}</p>}</div>}
 </div><div className="pm-footer-bottom"><span>© {new Date().getFullYear()} {theme.name}{footer?.document?" · "+footer.document:""}</span><a href={brand.website} target="_blank" rel="noopener noreferrer">Feito com Katálu</a></div></footer>;
}
