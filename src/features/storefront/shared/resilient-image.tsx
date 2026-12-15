import {type ImgHTMLAttributes,type ReactNode} from "react";
import {imageCandidates,useResilientImageAttempt,usePreviewImageState} from "./media-state";
type Props=Omit<ImgHTMLAttributes<HTMLImageElement>,"src"|"onError">&{sources:readonly string[];fallback:ReactNode};
export function ResilientImage({sources,...props}:Props){
 const candidates=imageCandidates(sources);
 return <ImageAttempt key={JSON.stringify(candidates)} sources={candidates} {...props}/>;
}
function ImageAttempt({sources,fallback,...props}:Props){
 const {resolved,exhausted,fail}=useResilientImageAttempt(sources,props.loading==="lazy");
 if(!resolved.url||exhausted)return <>{fallback}{resolved.anchor&&<span hidden ref={resolved.anchor}/>}</>;
 return <img decoding="async" {...props} key={resolved.url} src={resolved.url} onError={fail}/>;
}
export {categoryImageSources} from "./category-image-sources";
