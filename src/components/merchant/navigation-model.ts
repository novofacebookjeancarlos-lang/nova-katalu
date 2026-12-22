import {ChartNoAxesColumn,UsersRound,Eye,LayoutDashboard,Package,Settings,ShoppingBag,Store,Tags,Upload,Warehouse,Sparkles,Truck,PlugZap,Ticket,ReceiptText,SlidersHorizontal,Puzzle,ClipboardList,Globe} from "lucide-react";
import {isFeatureVisible} from "../../lib/product-scope";
export const sections=[
 {id:"visao-geral",label:"Visão geral",icon:LayoutDashboard},
 {id:"configurar-loja",label:"Configurar sua loja",icon:ClipboardList},
 {id:"ia",label:"Katálu IA",icon:Sparkles},
 {id:"produtos",label:"Produtos",icon:Package},
 {id:"categorias",label:"Categorias",icon:Tags},
 {id:"pedidos",label:"Pedidos",icon:ShoppingBag},
 {id:"clientes",label:"Clientes",icon:UsersRound},
 {id:"faturamento",label:"Financeiro",icon:ChartNoAxesColumn},
 {id:"contas-pagar",label:"Contas a pagar",icon:ReceiptText},
 {id:"previa",label:"Minha vitrine",icon:Eye},
 {id:"compras",label:"Compras e fornecedores",icon:Warehouse},
 {id:"marketing",label:"Cupons de desconto",icon:Ticket},
 {id:"estoque",label:"Estoque",icon:Warehouse},
 {id:"importar",label:"Importar produtos",icon:Upload},
 {id:"catalogo-pedidos",label:"Pedidos WhatsApp",icon:ShoppingBag},
 {id:"catalogo-config",label:"Pagamento e entrega",icon:SlidersHorizontal},
 {id:"loja-pedidos",label:"Pedidos online",icon:ShoppingBag},
 {id:"loja-integracoes",label:"Conectar pagamento e frete",icon:PlugZap},
 {id:"marketplaces",label:"Canais de venda",icon:Store},
 {id:"loja-frete",label:"Frete e retirada",icon:Truck},
 {id:"loja-config",label:"Meios de pagamento",icon:SlidersHorizontal},
 {id:"layout-premium",label:"Layouts Premium",icon:Sparkles},
 {id:"configuracao",label:"Aparência e dados",icon:Settings},
 {id:"dominio",label:"Domínio próprio",icon:Globe},
 {id:"upgrades",label:"Recursos",icon:Puzzle},
] as const;
export type Section=(typeof sections)[number]["id"];
type SalesMode="catalog"|"storefront";
/** One canonical settings group. All links point to existing panel screens. */
export const groups=[
 {id:"minha-loja",label:"Minha loja",icon:Store,
  items:["configurar-loja","configuracao","layout-premium","catalogo-config","loja-config","loja-frete","loja-integracoes","marketing","marketplaces","dominio","previa"]},
 {id:"produtos",label:"Produtos",icon:Package,items:["produtos","categorias","estoque","importar","compras"]},
 {id:"pedidos",label:"Pedidos",icon:ShoppingBag,items:["pedidos"]},
 {id:"clientes",label:"Clientes",icon:UsersRound,items:["clientes"]},
 {id:"financeiro",label:"Financeiro",icon:ChartNoAxesColumn,items:["faturamento","contas-pagar"]},
 {id:"ia",label:"Inteligência artificial",icon:Sparkles,items:["ia"]},
] as const satisfies readonly {id:string;label:string;icon:typeof Store;items:readonly Section[]}[];

const catalogOnly=new Set<Section>(["catalogo-config"]);
const virtualStoreOnly=new Set<Section>(["loja-config","loja-frete","loja-integracoes","marketplaces","marketing"]);

export function isSectionVisible(section: Section): boolean {
 return section !== "upgrades" && isFeatureVisible(section === "ia" ? "ai" : section);
}
export function primaryNavigationSection(section:Section,mode:SalesMode):Section{
 if(section==="catalogo-pedidos"||section==="loja-pedidos")return "pedidos";
 if(section==="contas-pagar"&&mode==="catalog")return "faturamento";
 return section;
}
export function visibleGroups(mode:SalesMode){
 return groups.map(g=>({
  ...g,
  label:g.id==="minha-loja"?(mode==="catalog"?"Meu catálogo":"Minha loja"):g.label,
  items:(g.items as readonly Section[]).filter(item=>isSectionVisible(item)
    && !(mode==="catalog"&&(virtualStoreOnly.has(item)||item==="contas-pagar"))
    && !(mode==="storefront"&&catalogOnly.has(item))),
 })).filter(group=>group.items.length>0);
}
export function groupFor(section:Section,mode:SalesMode){const primary=primaryNavigationSection(section,mode);return visibleGroups(mode).find(g=>(g.items as readonly Section[]).includes(primary))?.id;}
export function sectionLabel(section:Section,mode:SalesMode){return section==="configurar-loja"?(mode==="catalog"?"Configurar catálogo":"Configurar loja"):sections.find(item=>item.id===section)?.label??"Visão geral";}
