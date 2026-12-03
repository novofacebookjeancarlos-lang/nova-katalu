import { Link } from "@tanstack/react-router";
import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { brand } from "../../../lib/brand";
import type { Catalog, Product, Variant } from "../../../lib/catalog";
import { brandAsset, paymentLabels, paymentNames, safePublicLink, socialLabels, socialNames, type FooterSettings, type SocialName } from "../config/footer";
import { storefrontSettings } from "../config/schema";
import { whatsappContact } from "./contact";
import "./store-footer.css";

export function BrandIcon({name}:{name:SocialName|"whatsapp"|"google"}){
  return <span aria-hidden="true" className="store-brand-icon" style={{"--brand-icon":`url("${brandAsset(name)}")`} as CSSProperties}/>;
}
export function ProductInformation({product,variant,footer}:{product:Product;variant?:Variant;footer?:FooterSettings}){
  const specs=Object.entries(variant?.attributes??{}).filter(([key])=>!["cor","tamanho"].includes(key.toLowerCase()));
  if(!product.description&&!specs.length&&!footer?.measures&&!footer?.returns&&!footer?.shipping)return null;
  return <div className="store-product-information">
    {(product.description||specs.length>0)&&<details><summary>Descrição do produto</summary><div>{product.description&&<p>{product.description}</p>}{specs.length>0&&<dl>{specs.map(([key,value])=><div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>}</div></details>}
    {footer?.measures&&<details><summary>Medidas</summary><p>{footer.measures}</p></details>}
    {footer?.returns&&<details><summary>Trocas e devoluções</summary><p>{footer.returns}</p></details>}
    {footer?.shipping&&<details><summary>Frete e entregas</summary><p>{footer.shipping}</p></details>}
  </div>;
}
export function StoreFooter({catalog,preview,classicDepartments}:{catalog:Catalog;preview?:boolean;classicDepartments?:{names:string[];onSelect:(name:string)=>void}}){
  const {theme,slug}=catalog;
  const settings=storefrontSettings.parse(theme.settings)?.footer??{};
  const dark=settings.style==="dark"||(settings.style!=="light"&&theme.layoutId==="sneakers");
  const contact=whatsappContact(theme.whatsapp,settings.whatsappMessage||"Olá! Gostaria de mais informações.");
  const payments=settings.payments??(catalog.sales_mode!=="storefront"?paymentNames:catalog.id==="demo"?["pix","visa","mastercard","elo"] as const:[]);
  const socials=socialNames.flatMap(name=>{const href=safePublicLink(settings.social?.[name]);return href?[{name,href}]:[];});
  const [policy,setPolicy]=useState<{title:string;text:string}>();
  const policyTrigger=useRef<HTMLButtonElement|null>(null);
  const [security,setSecurity]=useState<{url?:string}>({});

  useEffect(()=>{setSecurity({url:"https://transparencyreport.google.com/safe-browsing/search?url="+encodeURIComponent(location.hostname)});},[]);

  const policyButton=(title:string,text?:string)=>text?<button type="button" onClick={event=>{policyTrigger.current=event.currentTarget;setPolicy({title,text});}}>{title}</button>:null;
  const email=settings.email?.trim();
  const tel=settings.phone?.replace(/[^+\d]/g,"");
  const policyDialog = <Dialog.Root open={!!policy} onOpenChange={open=>{if(!open)setPolicy(undefined);}}><Dialog.Portal><Dialog.Overlay className="store-policy-overlay"/><Dialog.Content className="store-policy-dialog" aria-describedby={undefined} onCloseAutoFocus={event=>{event.preventDefault();policyTrigger.current?.focus();}}><header><Dialog.Title>{policy?.title}</Dialog.Title><Dialog.Close asChild><button type="button" aria-label="Fechar"><X size={22}/></button></Dialog.Close></header><p>{policy?.text}</p></Dialog.Content></Dialog.Portal></Dialog.Root>;
  if (classicDepartments) return <footer className="atelier-footer">
    <div className="atelier-footer-content">
      <div className="atelier-footer-identity">
        {preview ? <strong>{theme.name}</strong> : <Link to="/loja/$slug" params={{slug}}>{theme.name}</Link>}
        {theme.segment && <p>{theme.segment}</p>}
      </div>
      <div>
        <h2>Explore a loja</h2>
        {classicDepartments.names.map(name => <button type="button" key={name} onClick={() => classicDepartments.onSelect(name)}>{name}</button>)}
        {policyButton("Quem somos", settings.about)}
        {policyButton("Política de privacidade", settings.privacy)}
      </div>
      <div>
        <h2>Atendimento</h2>
        {contact && !preview && <a href={contact} target="_blank" rel="noopener noreferrer">WhatsApp</a>}
        {email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && <a href={"mailto:"+email}>{email}</a>}
        {tel && <a href={"tel:"+tel}>{settings.phone}</a>}
        {policyButton("Trocas e devoluções", settings.returns)}
        {policyButton("Frete e entregas", settings.shipping)}
        {policyButton("Perguntas frequentes", settings.faq)}
      </div>
    </div>
    <div className="atelier-footer-bottom"><span>{theme.name}{settings.document && " • "+settings.document}</span>
      <a href={brand.website} target="_blank" rel="noopener noreferrer">Feito com Katálu</a>
    </div>
    {policyDialog}
  </footer>;
  return <footer className={"store-footer-v2"+(dark?" footer-dark":"")}>
    <div className="store-footer-grid">
      <div className="store-footer-brand">
        {theme.logo?<img src={theme.logo} alt={theme.name}/>:<strong>{theme.name}</strong>}
        {theme.segment&&<p>{theme.segment}</p>}
        {(socials.length>0||contact)&&<div className="store-footer-social">{socials.map(({name,href})=><a key={name} href={href} aria-label={socialLabels[name]} target="_blank" rel="noopener noreferrer"><BrandIcon name={name}/></a>)}{contact&&<a href={contact} aria-label="WhatsApp" target="_blank" rel="noopener noreferrer"><BrandIcon name="whatsapp"/></a>}</div>}
      </div>
      <div className="store-footer-column"><h2>Institucional</h2>{!preview&&<Link to="/loja/$slug" params={{slug}}>Início</Link>}{!preview&&<Link to="/loja/$slug" params={{slug}} hash="produtos">Produtos</Link>}{policyButton("Quem somos",settings.about)}{policyButton("Política de privacidade",settings.privacy)}</div>
      <div className="store-footer-column"><h2>Suporte</h2>{policyButton("Trocas e devoluções",settings.returns)}{policyButton("Frete e entregas",settings.shipping)}{policyButton("Perguntas frequentes",settings.faq)}{contact&&<a href={contact} target="_blank" rel="noopener noreferrer">Fale conosco</a>}</div>
      <div className="store-footer-column"><h2>Contato</h2>{contact&&<a href={contact} target="_blank" rel="noopener noreferrer" className="store-footer-contact"><BrandIcon name="whatsapp"/>{theme.whatsapp}</a>}{email&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)&&<a href={"mailto:"+email}>{email}</a>}{tel&&<a href={"tel:"+tel}>{settings.phone}</a>}{settings.address&&<span>{settings.address}</span>}{settings.hours&&<span>{settings.hours}</span>}</div>
      <div className="store-footer-column">{(payments.length>0|| (catalog.sales_mode!=="storefront"&&settings.cashPayment))&&<><h2>Formas de pagamento</h2><div className="store-payment-marks">{paymentNames.filter(name=>payments.some(item=>item===name)).map(name=><img src={brandAsset(name)} key={name} alt={paymentLabels[name]} title={paymentLabels[name]} loading="lazy"/>)}{catalog.sales_mode!=="storefront"&&settings.cashPayment&&<span style={{fontSize:12,fontWeight:600}}>Dinheiro</span>}</div></>}
        <h2>Segurança</h2><div className="store-security-art">
          <img src="/storefront-brands/security-ssl-safe-browsing.webp" alt="Selos SSL e Google Safe Browsing" width={280} height={72} loading="lazy"/>
          <img src="/storefront-brands/security-quality-google-ssl.webp" alt="Selos de qualidade, Google e SSL" width={340} height={84} loading="lazy"/>
          {security.url&&!preview&&<a className="store-security-verify" href={security.url} target="_blank" rel="noopener noreferrer">Consultar segurança do domínio</a>}
        </div>
      </div>
    </div>
    <div className="store-footer-bottom"><span>© {new Date().getFullYear()} {theme.name}. Todos os direitos reservados.{settings.document?" • "+settings.document:""}</span><a className="store-made-with" href={brand.website} target="_blank" rel="noopener noreferrer"><span>Feito com</span><img src={dark?brand.logoOnDark:brand.logo} alt="Katálu"/></a></div>
    {contact&&settings.floatingWhatsapp!==false&&!preview&&<a className="store-whatsapp-float" href={contact} target="_blank" rel="noopener noreferrer" aria-label="Falar com a loja pelo WhatsApp"><BrandIcon name="whatsapp"/></a>}
    {policyDialog}
  </footer>;
}
