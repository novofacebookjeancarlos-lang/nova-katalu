import { LegalShell } from "../components/legal-shell";
import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/termos")({component:() => <LegalShell title="Termos de homologação"><p>Este ambiente serve para validar a criação de lojas, pedidos e cobranças de teste. Use informações fictícias e meios de pagamento fornecidos pelo sandbox.</p><p>A versão comercial dos termos será publicada junto da oferta final.</p></LegalShell>});
