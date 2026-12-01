import { BrandLink } from "../components/brand-link";
import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/privacidade")({component:() => <main className="shell auth-shell"><BrandLink /><h1>Privacidade na homologação</h1><p>O ambiente armazena o endereço de acesso, as configurações da loja, os produtos e pedidos de teste. Fotos enviadas ao catálogo podem ser acessadas pelo endereço público da imagem.</p><p>Use apenas dados de teste. A política comercial será publicada antes da abertura para clientes.</p></main>});
