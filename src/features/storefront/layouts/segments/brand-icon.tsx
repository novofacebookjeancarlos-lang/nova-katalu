import { brandAsset, type SocialName } from "../../config/footer";
export function BrandIcon({name}:{name:SocialName|"whatsapp"|"google"}){
  const mask=`url("${brandAsset(name)}") center/contain no-repeat`;
  return <span aria-hidden="true" style={{display:"inline-block",flex:"none",width:"1.25em",height:"1.25em",background:"currentColor",mask,WebkitMask:mask,verticalAlign:"middle"}}/>;
}
