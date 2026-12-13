import { createFileRoute } from "@tanstack/react-router";
import { ResalePage } from "../features/resale/page";

export const Route = createFileRoute("/revenda")({
  ssr:false,
  head:()=>({meta:[{title:"Cadastrar loja de cliente | Katáluu"},{name:"robots",content:"noindex, nofollow"}]}),
  component:ResalePage,
});
