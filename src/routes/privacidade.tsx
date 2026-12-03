import { createFileRoute } from "@tanstack/react-router";
import { LegalShell } from "../components/legal-shell";
import { OperatorDetails } from "../features/legal/operator-details";

export const Route = createFileRoute("/privacidade")({ component: Privacy });

function Privacy() {
  return <LegalShell title="Política de Privacidade">
    <OperatorDetails />
    <h2>Quando a Katáluu trata dados</h2>
    <p>A Katáluu é responsável pelos dados usados para cadastro, autenticação, suporte e cobrança da assinatura. Quando a plataforma processa dados de compradores seguindo instruções do lojista, o lojista é responsável pelas finalidades da venda e do atendimento. Para questões sobre uma compra, consulte também o contato e a política da loja.</p>
    <h2>Dados, finalidades e bases legais</h2>
    <ul>
      <li><strong>Conta e atendimento:</strong> nome, e-mail, informações de acesso e contatos para prestar o serviço, executar o contrato e responder solicitações.</li>
      <li><strong>Faturamento:</strong> nome, CPF ou CNPJ e e-mail de cobrança usados para identificar a contratação no Asaas e atender obrigações aplicáveis.</li>
      <li><strong>Vitrine e pedidos:</strong> informações comerciais, imagens, dados de produtos e dados de contato, entrega e pagamento necessários aos pedidos, conforme os recursos escolhidos.</li>
      <li><strong>Segurança:</strong> sinais técnicos e registros de acesso usados para autenticação, prevenção a abuso e cumprimento de obrigações legais quando aplicável.</li>
      <li><strong>IA, quando utilizada:</strong> instruções e arquivos selecionados pelo lojista para gerar ou editar conteúdo do catálogo.</li>
    </ul>
    <h2>Fornecedores e integrações</h2>
    <p>Usamos Supabase para autenticação e banco, Cloudflare para hospedagem, armazenamento e proteção, e Asaas para cobranças da assinatura. O envio de e-mails pode envolver o Resend. Quando ativados, recursos podem envolver OpenAI, WhatsApp, Mercado Pago e Melhor Envio, conforme a finalidade da operação. Imagens publicadas na vitrine podem ser acessadas por seus endereços públicos.</p>
    <h2>Tratamento internacional</h2>
    <p>Alguns fornecedores de infraestrutura e integrações podem processar dados fora do Brasil. Quando isso ocorrer, o tratamento deve observar as regras da LGPD sobre transferência internacional. Você pode pedir informações sobre o compartilhamento aplicável ao seu caso pelo canal de privacidade.</p>
    <h2>Armazenamento e segurança</h2>
    <p>Conservamos os dados pelo tempo necessário à operação, ao cumprimento de obrigações legais e ao exercício de direitos. Pedidos de exclusão são analisados de acordo com a finalidade do registro e as obrigações aplicáveis. O acesso administrativo é limitado e o cadastro usa proteção contra abuso.</p>
    <h2>Seus direitos</h2>
    <p>Você pode pedir confirmação de tratamento, acesso, correção, informação sobre compartilhamento e, nas hipóteses aplicáveis, portabilidade, exclusão, oposição ou revogação de consentimento. Use a página de <a href="/privacidade/solicitacoes">solicitações de privacidade</a>.</p>
    <p>Veja como funciona o <a href="/cookies">armazenamento no navegador</a>.</p>
  </LegalShell>;
}
