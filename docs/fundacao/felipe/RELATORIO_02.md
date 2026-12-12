AGENTE FELIPE — RELATÓRIO 02
============================

**Missão:** fundação de checkout Mercado Pago, pedidos e estoque multicanal.
**Branch:** `fundacao/felipe-commerce`; base: `ba9f296185d033374b37ade42e73d94525fcb259`.
**Estado:** implementação na branch; aguardando SQL, testes integrados e revisão do coordenador.

## 1. Correções concluídas
- Webhook MP somente valida assinatura e enfileira evento no Postgres; devolve HTTP 200 após commit da inbox; falha de persistência devolve 503.
- `/api/storefront/mp-process`: processador protegido por segredo independente, sem agendamento nem credenciais reais nesta missão.
- `mp-reconcile.server.ts`: lotes com leases, tentativas, retry, quarentena, pendências de reautorização e conclusão com lease token.
- `payment-proof.ts`: verifica vendedor, loja, ambiente, ordem, moeda, valor, meio, preferência Pro + merchant-order ou pagamento embutido comprovado.
- Rejeição de vínculo somente por `creation_started_at`; operações incertas exigem busca única ao provedor e mesmo recebedor.
- Status Pix/cartão não liquida diretamente: emite evento para conciliação durável; preserva idempotência no banco.
- Tentativas extras comprovadas são rastreadas por identidade de pagamento com resultado `extra_payment_needs_refund`, sem baixa duplicada.
- A confirmação de eventos não depende da ativação de **novas compras**, mas a RPC de produção continua exigindo ajuste proposto.

## 2. Fundação comercial implementada
- `src/features/storefront-checkout/{mp-inbox.server,mp-reconcile.server,payment-proof}.ts`.
- Rotas `src/routes/api.storefront.mp-{webhook,process}.ts`.
- `src/features/storefront-checkout/mercadopago.server.ts` tipa merchant order na evidência.
- OAuth: histórico não sensível de contas e snapshot de recebedor constam da proposta SQL; credenciais revogadas não são reutilizadas.
- Integração financeira compartilhada do Roberto/Asaas não foi alterada.

## 3. Estoque, devolução e pedidos
- `variants.stock` segue autoridade única; `stock_adjustments` e `storefront_stock_reservations` preservados.
- `commerce-domain.ts`: contratos de pedido, canal, SKU, movimentação, disponibilidade, lock e idempotência.
- RPC SQL proposta soma variantes duplicadas ANTES da validação e baixa; lock em ordem estável.
- Refund financeiro não gera reposição automática de produtos `shipped`/`delivered`; histórico de expedição preservado.
- Reembolso parcial, estorno e retorno físico têm entidades separadas **propostas**, ainda não operacionais.
- Auditoria encontrou 6 rotinas que atualizam `variants.stock`; `save_catalog_product_details` e `save_catalog_product_offer` não seguem o ledger observado nos demais fluxos. Depende de Adão.

## 4. Marketplaces simulados
- Canais de teste: `kataluu`, `tiktok_shop`, `mercado_livre`; um único saldo simulado; sem conexões a APIs externas.
- Proposta amplia `orders.channel` (hoje só `online`/`whatsapp`) e IDs externos com índice idempotente.
- Não criei segundo estoque, depósitos novos, novos serviços de pagamento ou pedidos paralelos.

## 5. Configuração e experiência do lojista
- `save_store_shipping_settings` proposta: JSONB parcial sob lock, dono autenticado, loja não suspensa, CEP validado.
- Cliente de frete usa RPC e só publica por ação explícita; não publica outras mudanças silenciosamente no salvar.
- `/api/storefront/readiness`: autorização por dono, rate limit, verificação real OAuth MP/ME, erros orientativos em português.
- `src/routeTree.gen.ts` atualizado para incluir readiness e mp-process (exige regeneração/check no CI).
- **Pendência compartilhada:** `shop-editor.saveTheme/publish` ainda substitui o JSON inteiro do rascunho. Não alterei arquivo compartilhado sem coordenação.

## 6. Propostas SQL (NÃO APLICADAS)
- `2026-12-04_payment_webhook_closed_checkout.proposed.sql` — desvincula liquidação de vendas, estoque agregado, estorno seguro.
- `2026-12-04_atomic_shipping_settings.proposed.sql` — salva campos parciais atomicamente.
- `2026-12-04_mp_inbox_and_binding.proposed.sql` — inbox, histórico de seller, lease, vínculos, pagamento extra.
- `2026-12-04_orders_returns_channels.proposed.sql` — canais, refund ledger e retorno físico.
- Arquivos em `docs/fundacao/felipe/`; não há migrations em `supabase/migrations/`.

## 7. Testes efetivamente executados
- **8/8 testes isolados aprovados** com Node 22 + `--experimental-strip-types`: 4 de prova MP e 4 de domínio/estoque/canais.
- `tsc --noEmit` passou para os 2 módulos puros `payment-proof.ts` e `commerce-domain.ts`.
- Testes adicionais commitados para inbox e webhook, mas **NÃO EXECUTADOS** sem dependências e repositório integral.
- `npm ci`, `npm run check`, `npm test`, `npm run build` e PostgreSQL isolado **NÃO EXECUTADOS** (acesso local ao repo/dependências indisponível).
- `docs/fundacao/felipe/CI_HANDOFF.md`: procedimento de CI isolado por Eva e testes reais de concorrência PostgreSQL.

## 8. Bloqueios
- **P0:** novo webhook depende das RPC/tabelas propostas; não mesclar/publicar antes de aprovar, aplicar e testar isoladamente.
- **P0:** scheduler, segredo interno e política de retentativa não configurados; coordenar com Eva/Roberto, sem infraestrutura paralela.
- **P0:** eventuais regressões de TypeScript/build e contrato real Mercado Pago requerem CI isolado e mocks.
- **P1:** resolver edições concorrentes no `shop-editor`, estoque mutado por Adão/IA/Bling e retorno/reembolso parcial.
- **P1:** histórico de pedidos sem identidade imutável do vendedor exige análise manual, não backfill por conta MP atual.
- Pendente homologação funcional/financeira; não declarada concluída.

## 9. SHA e produção
- **Branch:** `fundacao/felipe-commerce`; **SHA final:** consultar HEAD após este commit de relatório.
- **Produção:** nenhuma DDL, DML, cobrança, deploy, merge na main ou alteração no Worker/Asaas/loja antiga.
- **Próxima etapa:** revisão do coordenador, CI por Eva, validação SQL em banco isolado; aguardar autorização.
