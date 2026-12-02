import { LegalShell } from "../components/legal-shell";
import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/privacidade")({component:() => <LegalShell title="Privacidade na homologação"><p>O ambiente armazena o endereço de acesso, as configurações da loja, os produtos e pedidos de teste. Fotos enviadas ao catálogo podem ser acessadas pelo endereço público da imagem.</p><p>Use apenas dados de teste. A política comercial será publicada antes da abertura para clientes.</p></LegalShell>});
