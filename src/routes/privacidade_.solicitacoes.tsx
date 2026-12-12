import { createFileRoute } from "@tanstack/react-router";
import { LegalShell } from "../components/legal-shell";
import { legalOperator } from "../features/legal/operator";

export const Route = createFileRoute("/privacidade_/solicitacoes")({ component: PrivacyRequests });

function PrivacyRequests() {
  const contact = legalOperator.privacy;
  const subject = encodeURIComponent("Solicitação de privacidade — Katáluu");
  return <LegalShell title="Solicitações de privacidade">
    <p>Use este canal para solicitações sobre dados da sua conta ou assinatura na Katáluu. Para dados de um pedido feito a uma loja independente, procure o lojista pelo contato da vitrine.</p>
    <h2>Como enviar seu pedido</h2>
    <p>Informe o tipo de solicitação, o e-mail associado à conta e o que deseja consultar, corrigir ou excluir. Envie apenas o necessário. Evite enviar senha, códigos de acesso ou documentos por e-mail. Se for preciso verificar sua identidade, você receberá orientação pelo canal de atendimento.</p>
    {contact ? <p><a href={`mailto:${contact}?subject=${subject}`}>Enviar solicitação para {contact}</a></p>
      : <p>O endereço deste canal ainda está em configuração.</p>}
  </LegalShell>;
}
