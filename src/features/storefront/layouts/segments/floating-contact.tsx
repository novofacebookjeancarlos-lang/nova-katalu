import type {Catalog} from "../../../../lib/catalog";
import {brandAsset} from "../../config/footer";
import {storefrontSettings} from "../../config/schema";
import {whatsappContact} from "../../shared/contact";
import "./floating-contact.css";
export function FloatingContact({catalog,preview}:{catalog:Catalog;preview?:boolean}){
 const settings=storefrontSettings.parse(catalog.theme.settings)?.footer??{};
 const href=whatsappContact(catalog.theme.whatsapp,settings.whatsappMessage||"Olá! Gostaria de mais informações.");
 if(!href||settings.floatingWhatsapp===false||preview)return null;
 const mask=`url("${brandAsset("whatsapp")}") center/contain no-repeat`;
 return <a className="store-whatsapp-float" data-layout-contact="colecoes" href={href} target="_blank" rel="noopener noreferrer" aria-label="Falar com a loja pelo WhatsApp"><span aria-hidden="true" style={{background:"currentColor",mask,WebkitMask:mask}}/></a>;
}
