import { createFileRoute } from "@tanstack/react-router";
import { LegalShell } from "../components/legal-shell";

export const Route = createFileRoute("/cookies")({ component: Cookies });

function Cookies() {
  return <LegalShell title="Cookies e armazenamento no navegador">
    <p>A Katáluu usa tecnologias de navegador para manter a sessão, proteger formulários, conectar integrações solicitadas e lembrar algumas escolhas do painel.</p>
    <h2>O que é usado</h2>
    <dl>
      <dt>Autenticação Supabase</dt><dd>O navegador guarda a sessão para manter a conta conectada. A sessão segue as regras de expiração da autenticação e pode ser encerrada ao sair da conta.</dd>
      <dt>Cloudflare Turnstile</dt><dd>O cadastro, login e recuperação carregam a verificação de segurança para reduzir abuso. O desafio é gerado durante a tentativa de acesso.</dd>
      <dt>Cookies de conexão de integrações</dt><dd>Ao conectar um serviço compatível, um cookie temporário vincula o retorno à tentativa iniciada no painel.</dd>
      <dt>Preferências e rascunhos</dt><dd>O painel pode lembrar o estado do menu, uma seleção de plano e rascunhos de produto. Rascunhos em armazenamento de sessão normalmente duram enquanto a aba permanece aberta.</dd>
    </dl>
    <h2>Medição de desempenho</h2>
    <p>A Cloudflare carrega o Web Analytics para medir o desempenho das páginas. Segundo a documentação do fornecedor, essa medição não usa cookies para rastrear visitantes e não coleta dados pessoais. Consulte a <a href="https://developers.cloudflare.com/web-analytics/about/">documentação do Cloudflare Web Analytics</a>.</p>
    <h2>Controle no navegador</h2>
    <p>Nas páginas da plataforma, o código atual usa essas tecnologias para operação e preferências solicitadas. Você pode remover dados armazenados pelas configurações do navegador. Isso pode encerrar sua sessão ou remover rascunhos e preferências locais.</p>
    <p>Para entender outros tratamentos de dados, consulte a <a href="/privacidade">Política de Privacidade</a>.</p>
  </LegalShell>;
}
