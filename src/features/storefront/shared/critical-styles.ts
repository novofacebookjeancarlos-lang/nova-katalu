import { getThemeId } from "../config/defaults";
import classic from "./critical-classico.css?url";
import collections from "./critical-colecoes.css?url";
import v2 from "./critical-vitrine2.css?url";
import premium from "./critical-premium-masculino.css?url";
const assets={"premium-masculino":premium,classico:classic,colecoes:collections,vitrine2:v2};
/** Explicit render-blocking layout CSS in the public route head, selected from
 * the actual loader theme. The same files remain scoped for live previews. */
export function storefrontCriticalLinks(layout:unknown){
 if(layout==null)return [];
 return [{rel:"stylesheet",href:assets[getThemeId(layout)],blocking:"render"}];
}
