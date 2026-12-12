import { createFileRoute } from "@tanstack/react-router";
import { LegalShell } from "../components/legal-shell";
import { OperatorDetails } from "../features/legal/operator-details";
import { cancellationLink, commercialTermsEnabled, commercialTermsVersion } from "../features/legal/operator";

export const Route = createFileRoute("/termos")({ component: Terms });

function Terms() {
  return <LegalShell title="Termos de Uso">
    {commercialTermsEnabled && <p>Versão {commercialTermsVersion}</p>}
    <OperatorDetails />
    <h2>Serviço e modalidades</h2>
    <p>A Katáluu permite criar e administrar uma vitrine. O Catálogo permite organizar produtos e receber pedidos pelo WhatsApp. Na Loja Virtual, os meios de pagamento e de entrega dependem das integrações habilitadas. Consulte o parceiro responsável para conhecer os recursos e limites da sua loja.</p>
    <h2>Conta e conteúdo da loja</h2>
    <p>Use dados corretos, proteja seu acesso e publique apenas conteúdo que você tem direito de usar. O lojista responde pelas informações da oferta, pelo atendimento, pelos pedidos e pelas políticas da própria loja. Fotos, preços e descrição de produtos publicados podem ser vistos por qualquer visitante.</p>
    <h2>Contratos anteriores com cobrança recorrente</h2>
    <p>Quando a cortesia de 30 dias estiver disponível e for escolhida, o checkout informa o valor de hoje e o valor da primeira mensalidade. A adesão à cortesia pode programar a primeira cobrança após o período gratuito. A data, a periodicidade e o valor apresentados antes da confirmação definem a oferta contratada.</p>
    <p>No Pix comum, cada cobrança precisa ser paga separadamente. Consulte o suporte para acompanhar vigência, cobranças e confirmação de pagamento. Recursos adicionais podem ter condições e preços próprios.</p>
    <h2>Cancelamento e reembolso</h2>
    <p>Você pode <a href={cancellationLink}>solicitar o cancelamento por e-mail</a> a qualquer momento, sem multa. Use o e-mail da sua conta e informe a loja. Confirmaremos o recebimento e a data de encerramento. Se o pedido chegar antes da primeira mensalidade da cortesia, cancelaremos essa cobrança. Em planos pagos, você pode usar o período já pago e a assinatura não será renovada.</p>
    <p>Em contratações sujeitas à legislação de consumo, você pode exercer o direito de arrependimento em até sete dias, contados conforme a lei, com devolução integral do que tiver pago. Também corrigimos cobranças indevidas. Fora dessas hipóteses, o cancelamento comum impede a próxima renovação e não gera reembolso proporcional do período já disponibilizado, respeitados os demais direitos previstos em lei.</p>
    <h2>Dados após o encerramento</h2>
    <p>A vitrine sai do ar ao fim do acesso. Antes disso, você pode solicitar pelo suporte uma cópia dos dados da sua loja. Para pedir exclusão após encerrar, use o <a href="/privacidade/solicitacoes">canal de privacidade</a>. A Katáluu analisa os dados que podem ser eliminados e mantém os registros exigidos por lei ou necessários ao exercício de direitos pelo prazo aplicável.</p>
    <h2>Privacidade</h2>
    <p>Consulte a <a href="/privacidade">Política de Privacidade</a> para entender como tratamos dados da conta, da assinatura e da vitrine.</p>
  </LegalShell>;
}
