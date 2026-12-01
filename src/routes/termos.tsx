import { BrandLink } from "../components/brand-link";
import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/termos")({component:() => <main className="shell auth-shell"><BrandLink /><h1>Termos de homologação</h1><p>Este ambiente serve para validar a criação de lojas, pedidos e cobranças de teste. Use informações fictícias e meios de pagamento fornecidos pelo sandbox.</p><p>A versão comercial dos termos será publicada junto da oferta final.</p></main>});
