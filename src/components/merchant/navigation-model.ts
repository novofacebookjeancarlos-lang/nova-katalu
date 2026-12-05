import {ChartNoAxesColumn,UsersRound,Eye,LayoutDashboard,Package,Settings,ShoppingBag,Store,Tags,Upload,Warehouse,Sparkles,BookOpen,Truck,PlugZap,Ticket,ReceiptText,SlidersHorizontal,Puzzle,ClipboardList} from "lucide-react";
export const sections=[
 {id:"visao-geral",label:"Visão geral",icon:LayoutDashboard},
 {id:"configurar-loja",label:"Configurar catálogo/loja",icon:ClipboardList},
 {id:"ia",label:"Katálu IA",icon:Sparkles},
 {id:"produtos",label:"Produtos",icon:Package},
 {id:"categorias",label:"Categorias",icon:Tags},
 {id:"pedidos",label:"Pedidos",icon:ShoppingBag},
 {id:"clientes",label:"Clientes",icon:UsersRound},
 {id:"faturamento",label:"Financeiro",icon:ChartNoAxesColumn},
 {id:"contas-pagar",label:"Contas a pagar",icon:ReceiptText},
 {id:"previa",label:"Minha vitrine",icon:Eye},
 {id:"compras",label:"Compras e fornecedores",icon:Warehouse},
 {id:"marketing",label:"Cupons e campanhas",icon:Ticket},
 {id:"estoque",label:"Estoque",icon:Warehouse},
 {id:"importar",label:"Importar produtos",icon:Upload},
 {id:"catalogo-pedidos",label:"Pedidos WhatsApp",icon:ShoppingBag},
 {id:"catalogo-config",label:"Pagamento e entrega",icon:SlidersHorizontal},
 {id:"loja-pedidos",label:"Pedidos online",icon:ShoppingBag},
 {id:"loja-integracoes",label:"Mercado Pago e Melhor Envio",icon:PlugZap},
 {id:"loja-frete",label:"Frete e retirada",icon:Truck},
 {id:"loja-config",label:"Meios de pagamento",icon:SlidersHorizontal},
 {id:"configuracao",label:"Aparência e dados",icon:Settings},
 {id:"upgrades",label:"Planos e upgrades",icon:Puzzle},
] as const;
export type Section=(typeof sections)[number]["id"];
// Keep historical deep links in sections, but expose each operation at one primary menu address.
export const groups=[
 {id:"produtos",label:"Produtos",icon:Package,items:["produtos","importar","ia"]},
 {id:"categorias",label:"Categorias",icon:Tags,items:["categorias"]},
 {id:"estoque",label:"Estoque",icon:Warehouse,items:["estoque","compras"]},
 {id:"pedidos",label:"Pedidos",icon:ShoppingBag,items:["pedidos"]},
 {id:"catalogo",label:"Catálogo",icon:BookOpen,mode:"catalog",items:["catalogo-config"]},
 {id:"loja",label:"Loja virtual",icon:Store,mode:"storefront",items:["loja-config","loja-frete"]},
 {id:"clientes",label:"Clientes",icon:UsersRound,items:["clientes"]},
 {id:"marketing",label:"Marketing",icon:Ticket,mode:"storefront",items:["marketing"]},
 {id:"financeiro",label:"Financeiro",icon:ChartNoAxesColumn,items:["faturamento","contas-pagar"]},
 {id:"integracoes",label:"Integrações",icon:PlugZap,mode:"storefront",items:["loja-integracoes"]},
 {id:"geral",label:"Configurações gerais",icon:Settings,items:["configuracao","previa"]},
] as const satisfies readonly {id:string;label:string;icon:typeof Store;mode?:"catalog"|"storefront";items:readonly Section[]}[];

// Saved links remain valid; highlight the canonical destination in the sidebar.
export function primaryNavigationSection(section:Section,mode:"catalog"|"storefront"):Section{
 if(section==="catalogo-pedidos"||section==="loja-pedidos")return "pedidos";
 if(section==="contas-pagar"&&mode==="catalog")return "faturamento";
 return section;
}
export function visibleGroups(mode:"catalog"|"storefront"){
 return groups.filter(group=>!("mode" in group)||group.mode===mode).map(group=>({
  ...group,
  // In catalog mode both financial links rendered the same screen.
  items:group.items.filter(id=>mode==="storefront"||id!=="contas-pagar"),
 }));
}
export function groupFor(section:Section,mode:"catalog"|"storefront"){
 const primary=primaryNavigationSection(section,mode);
 return visibleGroups(mode).find(group=>group.items.some(id=>id===primary))?.id;
}

export function sectionLabel(section:Section,mode:"catalog"|"storefront"){return section==="configurar-loja"?(mode==="catalog"?"Configurar catálogo":"Configurar loja"):sections.find(item=>item.id===section)?.label??"Visão geral";}
