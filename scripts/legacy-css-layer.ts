import postcss, {type Plugin, type Root} from "postcss";
import {relative,resolve} from "node:path";
export const layerOrder="theme, base, components, utilities, legacy, reset, tokens, primitives, patterns, screens";
/** Keep the relative order of legacy unlayered rules and retain Tailwind's
 * existing layers. Never change source selectors/declarations or tenant tokens. */
export function layerLegacy(root:Root) {
  const nodes=[...root.nodes];let group:ReturnType<typeof postcss.atRule>|undefined;
  for(const n of nodes){
    const preserve=n.type==="comment"||n.type==="atrule"&&["charset","import","namespace","layer","font-face","property"].includes(n.name);
    if(preserve){group=undefined;continue;}
    if(!group){group=postcss.atRule({name:"layer",params:"legacy"});root.insertBefore(n,group);}
    group.append(n);
  }
  if(!root.nodes.some(n=>n.type==="atrule"&&n.name==="layer"&&!n.nodes&&n.params===layerOrder)){
    const order=postcss.atRule({name:"layer",params:layerOrder});
    const charset=root.nodes.find(n=>n.type==="atrule"&&n.name==="charset");
    if(charset)root.insertAfter(charset,order);else root.prepend(order);
  }
}
export function legacyCssLayers():Plugin{
  return {postcssPlugin:"katalu-legacy-layers",OnceExit(root,{result}){
    const from=(result.opts.from??root.source?.input.file??"").split("?")[0];
    const path=relative(process.cwd(),resolve(from)).replaceAll("\\","/");
    if(path.startsWith("src/")&&path.endsWith(".css")&&(!path.startsWith("src/ui/")||path.startsWith("src/ui/vitrina/")))layerLegacy(root);
  }};
}
