# Nova Katálu

Implementação inicial de um SaaS de catálogo e loja virtual mensal. O nome é provisório e está em `src/lib/brand.ts`.

## Desenvolvimento local

1. Use Node 24 e execute `npm ci`.
2. Execute `npm test`, `npm run build` e `npm run check`.
3. Execute `npm run dev` e abra a URL local. A landing e `/loja/demonstracao` usam dados fictícios incorporados.

Para o painel autenticado, crie um projeto Supabase dedicado, aplique as migrações em ordem e configure `.env.local` com as variáveis de `.env.example`. O acesso de admin depende de um usuário autorizado em `platform_admins`. O build prepara um Worker Cloudflare com Nitro, mas publicar requer conta e domínio da Vitrina.

O checkout vincula o pagador à loja e cria a assinatura no Asaas. Em desenvolvimento, use a chave `ASAAS_SANDBOX_KEY`. No Cloudflare comercial, a chave de servidor `ASAAS_PRODUCTION_KEY` seleciona automaticamente a API real. Uma configuração contraditória de Sandbox e produção falha com segurança. A migração define o ambiente financeiro do banco como produção e impede que assinaturas de teste ativem lojas. A criação da assinatura não libera acesso. O webhook chama `POST /api/billing/webhook` e envia o segredo `ASAAS_WEBHOOK_TOKEN` no cabeçalho `asaas-access-token`. A conciliação interna usa `POST /api/billing/reconcile` com o segredo `BILLING_JOB_TOKEN`.

## Estado desta revisão

- Landing, vitrine com quatro estilos, busca, produto, carrinho, solicitação de pedido WhatsApp e criação de pedido online pendente.
- Banco com RLS de lojistas, produtos, categorias, variantes, pedidos, publicação e estados de cobrança. Onboarding salva progresso e compartilha o componente de vitrine com a página pública.
- Painel com edição de produtos, variantes, estoque, categorias, URLs de imagens, tema e leitura de pedidos. Administração com leitura de lojas e cobranças.
- Checkout de desenvolvimento, adaptador Asaas Sandbox, webhook, registro de cobranças e eventos e endpoint de conciliação.
- Pendentes para homologação: publicação privada, Supabase e Storage dedicados, upload de arquivos, propriedade e roteamento de domínio, recebimento e confirmação do pagamento dos pedidos, cancelamento e reativação de assinatura via Asaas, execução real do agendador e testes sandbox ponta a ponta.
- As capacidades de teste de estoque e isolamento usam PostgreSQL local PGlite. A vitrine usa Cache-Control no-store; exige teste do Worker publicado antes de mudar política de cache.
- Um POST de assinatura com resposta incerta não é repetido automaticamente sem localizar a referência no provedor. Se a consulta continuar vazia, a operação precisa de conciliação assistida.

Veja [matriz do MVP](docs/matriz-mvp.md) e [versões das skills](docs/skills.md).

Operação comercial, MFA, pagamentos reais, webhooks e critérios para vender: [Guia de lançamento pago](docs/operacao-producao-asaas.md).


## Operação e aceite — atualização de 07/12/2026

Referência de produção verificada: `ca6f2ada40c3706991a5e3dc10487cacd8207736` (release 47850255073). A referência histórica acima não deve ser interpretada como estado atual. A fonte de continuidade é [STATUS](docs/STATUS.md), com provas e pendências; não confundir implementação, CI, merge, deploy e homologação real.

- [Roteiro de homologação do proprietário](docs/roteiro-homologacao-proprietario.md).
- [Homologação de loja virtual](docs/loja-virtual-homologacao.md).
- [Privacidade e operação](docs/operacao-privacidade.md).
- `.env.example` é inventário de configuração, não configuração efetiva. Segredos exclusivamente no ambiente autorizado; nenhuma chave no Git. Inventário exaustivo das variáveis ainda requer cruzamento estático de todos os entrypoints e bindings Cloudflare.

Checklist de release: confirmar escopo/branch, SHA final, CI completo, schema e migrations, restauração comprovada para mudanças de banco, gates sem alterações, deploy único, health check e smoke test, decisão e rollback no STATUS. Não ativar flags nem executar transações reais sem autorização. Em falha de produção, reverter o release primeiro. Runbooks ainda em revisão não são autorização operacional.
