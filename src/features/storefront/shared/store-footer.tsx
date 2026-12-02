import { Link } from "@tanstack/react-router";
import { LockKeyhole, ShieldCheck, X } from "lucide-react";
import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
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
export function StoreFooter({catalog,preview}:{catalog:Catalog;preview?:boolean}){
  const {theme,slug}=catalog;
  const settings=storefrontSettings.parse(theme.settings)?.footer??{};
  const dark=settings.style==="dark"||(settings.style!=="light"&&theme.layoutId==="sneakers");
  const contact=whatsappContact(theme.whatsapp,settings.whatsappMessage||"Olá! Gostaria de mais informações.");
  const payments=settings.payments??(catalog.id==="demo"?["pix","visa","mastercard","elo"] as const:[]);
  const socials=socialNames.flatMap(name=>{const href=safePublicLink(settings.social?.[name]);return href?[{name,href}]:[];});
  const [policy,setPolicy]=useState<{title:string;text:string}>();
  const [security,setSecurity]=useState<{https:boolean;url?:string}>({https:false});
  const dialog=useRef<HTMLDialogElement>(null);
  const titleId=useId();
  useEffect(()=>{setSecurity({https:location.protocol==="https:",url:"https://transparencyreport.google.com/safe-browsing/search?url="+encodeURIComponent(location.hostname)});},[]);
  useEffect(()=>{if(policy&&!dialog.current?.open)dialog.current?.showModal();},[policy]);
  const policyButton=(title:string,text?:string)=>text?<button type="button" onClick={()=>setPolicy({title,text})}>{title}</button>:null;
  const email=settings.email?.trim();
  const tel=settings.phone?.replace(/[^+\d]/g,"");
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
      <div className="store-footer-column">{payments.length>0&&<><h2>Formas de pagamento</h2><div className="store-payment-marks">{paymentNames.filter(name=>payments.some(item=>item===name)).map(name=><img src={brandAsset(name)} key={name} alt={paymentLabels[name]} title={paymentLabels[name]} loading="lazy"/>)}</div></>}
        <h2>Segurança</h2><div className="store-security-seals">
          <span className="store-platform-seal"><ShieldCheck size={24}/><span><b>Katálu</b><small>Segurança da plataforma</small></span></span>
          <span className="store-ssl-seal"><LockKeyhole size={22}/><span><b>SSL / HTTPS</b><small>{security.https?"Conexão criptografada":"Segurança da conexão"}</small></span></span>
          {security.url&&!preview?<a className="store-google-seal" href={security.url} target="_blank" rel="noopener noreferrer" aria-label="Consultar segurança deste domínio no Google Safe Browsing"><BrandIcon name="google"/><span><b>Google</b><small>Consultar Safe Browsing</small></span></a>:<span className="store-google-seal"><BrandIcon name="google"/><span><b>Google</b><small>Safe Browsing</small></span></span>}
        </div>
      </div>
    </div>
    <div className="store-footer-bottom"><span>© {new Date().getFullYear()} {theme.name}. Todos os direitos reservados.{settings.document?" • "+settings.document:""}</span><a className="store-made-with" href={brand.website} target="_blank" rel="noopener noreferrer"><span>Feito com</span><img src={dark?brand.logoOnDark:brand.logo} alt="Katálu"/></a></div>
    {contact&&settings.floatingWhatsapp!==false&&!preview&&<a className="store-whatsapp-float" href={contact} target="_blank" rel="noopener noreferrer" aria-label="Falar com a loja pelo WhatsApp"><BrandIcon name="whatsapp"/></a>}
    <dialog className="store-policy-dialog" ref={dialog} aria-labelledby={titleId} onClose={()=>setPolicy(undefined)}><header><h2 id={titleId}>{policy?.title}</h2><button type="button" aria-label="Fechar" onClick={()=>dialog.current?.close()}><X size={22}/></button></header><p>{policy?.text}</p></dialog>
  </footer>;
}
