import { AdminRoutePending } from "../components/merchant/navigation";
import { createFileRoute } from "@tanstack/react-router";
import { ResalePage } from "../features/resale/page";

export const Route = createFileRoute("/revenda")({
  pendingComponent:AdminRoutePending, pendingMs:0, pendingMinMs:0, ssr:false,
  head:()=>({meta:[{title:"Cadastrar loja de cliente | Katáluu"},{name:"robots",content:"noindex, nofollow"}]}),
  component:ResalePage,
});
