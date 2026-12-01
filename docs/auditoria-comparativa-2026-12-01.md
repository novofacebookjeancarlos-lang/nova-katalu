# Auditoria inicial da nova plataforma — 01/12/2026

## Fontes examinadas
- Repositório `novofacebookjeancarlos-lang/nova-katalu`, branch `main`
- Projeto Supabase `kzimrbknxnmczssirguu`; consultas somente de leitura
- CI run 46711242265; erro confirmado em `tests/ui-forms.cjs:72`

## Estado real do banco
- 13 tabelas `public` com RLS ativada, sendo 1 loja, 3 produtos, 12 variantes, 1 assinatura e nenhum administrador da plataforma na tabela `platform_admins`.
- Tabelas nucleares: `stores`, `subscriptions`, `categories`, `products`, `variants`, `orders`, `customers`, `stock_adjustments`; apoio: `billing_events`, `billing_charges`, `admin_events`, `catalog_imports`, `platform_admins`.
- Relações de produtos/categorias e variantes/produtos possuem FKs compostas por `store_id`. O projeto ainda autoriza lojistas via `owns_store()` e `stores.owner_id`, sem `store_members`/papéis: diferença explícita de DAD-02 e modelo da seção 3, não comprovante de vazamento.
- O advisor aponta três concessões de execução de funções SECURITY DEFINER ao papel anon e 13 ao papel authenticated. Auditar funções e `GRANT EXECUTE` antes de alterar qualquer autorização; não revogar indiscriminadamente RPCs públicas necessárias.
- O Control não possui admin cadastrado atualmente; cadastro inicial administrativo deve ocorrer por procedimento seguro separado do navegador, com usuário verificado e MFA.
- RPC `submit_order` ainda não habilita checkout online: pagamentos Mercado Pago do lojista e Melhor Envio dependem de implementação e homologação. Não simular que o checkout já funciona.

## Arquitetura e produto
- `AGENTS.md` já obriga skills, mas sua presença no repositório não prova execução pelos agentes. Exigir evidência de skill e checks em cada PR.
- A navegação atual do lojista usa uma única rota `/painel` com parâmetro `secao`; ARQ-10 exige menu/feature/rota individuais, logo permanece dívida arquitetural.
- `/control` existe, porém seu funcionamento administrativo real depende de autenticação e registros em `platform_admins`.
- A cobrança SaaS em andamento usa Asaas Sandbox; pagamentos da loja são um domínio separado e não devem compartilhar estado ou credenciais.
- Manter Catálogo/Katálu original intocada. A migração da referência de 181 tabelas para 13 tabelas não deve ser cópia física irrestrita de dados de clientes.

## Incidente CI
- Run 46711242265: `npm ci`, `npm run check`, `npm test` e `npm run build` concluíram; a etapa `npm run check:ui` falhou esperando botão `Nova loja` em painel **com loja existente**.
- A implementação `src/components/merchant.tsx` mostra `CreateStoreDialog` somente quando `!store`. O teste validava uma condição incompatível com o fixture `stores` preenchido.
- Nesta branch, o teste de UI foi ajustado para a condição realmente testada (usuário com loja ativa). **Ainda é necessário um teste separado do primeiro cadastro de loja**, além de CI verde.
- A publicação Cloudflare permanece pendente; build bem-sucedido não demonstra homologação.

## Ordem recomendada
1. Corrigir CI e incluir testes de primeira loja, onboarding e permissões.
2. Instituir membros/papéis e testes entre tenants, em migrations revisadas.
3. Normalizar contratos por feature/rota, mantendo o comportamento.
4. Implementar checkout real da loja, OAuth Mercado Pago e frete Melhor Envio em sandbox.
5. Validar assinatura Asaas, webhook, reconciliação, ativação e expiração.
6. Publicar em homologação Cloudflare, testar a jornada completa e confrontar as 25 referências visuais.

## Verificações / limitações
Consultas Supabase de leitura, acesso ao GitHub e logs reais do GitHub Actions. Nenhum dado de produção, secret ou esquema foi modificado. A correção do teste deve ser validada por CI no PR. Requisitos associados: ARQ-01/03/07/10, DAD-01/02/03/06/07, SEG, seção 16. Skills consultadas: supabase, supabase-postgres-best-practices, katalu-arquitetura, katalu-testes, systematic-debugging e verification-before-completion.
