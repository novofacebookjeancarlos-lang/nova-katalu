import {ChartNoAxesColumn,UsersRound,Eye,LayoutDashboard,Package,Settings,ShoppingBag,Store,Tags,Upload,Warehouse,Sparkles,BookOpen,Truck,PlugZap,Ticket,ReceiptText,SlidersHorizontal,Globe,ListChecks,FileSpreadsheet,ShoppingCart} from "lucide-react";
export const sections=[
 {id:"visao-geral",label:"Visão geral",icon:LayoutDashboard},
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
 {id:"dominio",label:"Domínio próprio",icon:Globe},
 {id:"ia-lote",label:"IA em lote",icon:ListChecks},
 {id:"google-shopping",label:"Google Shopping",icon:ShoppingCart},
 {id:"erp-contador",label:"ERP e Contador",icon:FileSpreadsheet},
 {id:"configuracao",label:"Aparência e dados",icon:Settings},
] as const;
export type Section=(typeof sections)[number]["id"];
export const groups=[
 {id:"operacao",label:"Gestão compartilhada",icon:Package,items:["produtos","categorias","estoque","compras","importar","clientes","pedidos","faturamento","contas-pagar"]},
 {id:"catalogo",label:"Catálogo",icon:BookOpen,mode:"catalog",items:["catalogo-pedidos","catalogo-config"]},
 {id:"loja",label:"Loja virtual",icon:Store,mode:"storefront",items:["loja-pedidos","marketing","loja-integracoes","loja-frete","loja-config"]},
 {id:"upgrades",label:"Upgrades",icon:Sparkles,items:["dominio","ia-lote","google-shopping","erp-contador"]},
 {id:"geral",label:"Configurações gerais",icon:Settings,items:["configuracao","previa"]},
] as const satisfies readonly {id:string;label:string;icon:typeof Store;mode?:"catalog"|"storefront";items:readonly Section[]}[];
export function groupFor(section:Section){return groups.find(group=>group.items.some(id=>id===section))?.id;}
