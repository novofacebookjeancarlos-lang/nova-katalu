# Felipe / CI e banco isolado — execução por Eva/coordenador
**Estado:** não executado neste agente. Não executar no Worker oficial, no Supabase de produção ou com credenciais reais.

## Preparação
1. Checkout exato da branch `fundacao/felipe-commerce` em runner temporário, rede habilitada, Node 24.
2. `npm ci`, `npm run check`, `npm test`, `npm run build`.
3. Testes focados: `node --experimental-strip-types --test tests/commerce-*.test.mjs tests/storefront-webhooks.test.mjs tests/storefront-checkout.test.mjs tests/storefront-availability.test.mjs`.
4. Validar geração de TanStack Router; `src/routeTree.gen.ts` agora inclui `/api/storefront/readiness` e `/api/storefront/mp-process`; regenerar via ferramenta oficial e comparar diff.
5. Proibir em CI segredos reais, deploy, DDL remoto e cobranças reais.

## PostgreSQL realmente isolado
1. Criar banco descartável sem dados reais e aplicar baseline das migrações OFICIAIS versionadas.
2. Confirmar se elas recriam a mesma função `record_storefront_payment` do banco remoto; não assumir equivalência se houver drift.
3. Aplicar **somente neste banco isolado** as propostas, nesta ordem e após revisão:
   `2026-12-04_payment_webhook_closed_checkout.proposed.sql`,
   `2026-12-04_atomic_shipping_settings.proposed.sql`,
   `2026-12-04_mp_inbox_and_binding.proposed.sql`,
   `2026-12-04_orders_returns_channels.proposed.sql` (opcional, após coordenação).
4. Confirmar que `anon` e `authenticated` não executam as funções financeiras e não leem inbox.
5. Criar dois tenants, duas contas MP fictícias, múltiplos pedidos, mesmo SKU/variantes; executar `Promise.all` usando conexões independentes, com transações PostgreSQL reais.
6. Testar mesmo evento em paralelo: um único efeito de estoque e nenhum ACK de outro lease token.
7. Testar estorno após pedido `shipped`/`delivered`: saldo físico não sobe até retorno/inspeção.
8. Testar pedido histórico com 2 linhas da mesma variante: validação com soma total, lock em ordem estável.
9. Testar pagamento extra efetivamente recebido: registro em `storefront_mp_payments` como `extra_payment`; estorno do extra não altera o pedido original.
10. Testar desconexão/reconexão OAuth do MESMO vendedor versus vendedor DIFERENTE: nenhum pagamento da conta anterior usa token novo.
11. Alterar `draft.name` e `draft.settings.originPostalCode` em duas sessões: duas mudanças preservadas. Suspensão impede save.
12. Disputa reaberta/resolvida e reembolso parcial: validar no ledger previsto; sem transição automática só por evento atrasado.

## Casos HTTP com mocks
- Notificação assinada + `enqueue` bem-sucedido -> 200, sem consulta HTTP externa.
- Erro de persistência -> 503; HMAC falso -> 401; duplicata -> mesmo vínculo sem efeito duplo.
- Evento com outro pagamento/recebedor/loja/ambiente/preferência -> quarentena, nunca liquidação.
- MP `payment.order.id` e merchant order verificados para Checkout Pro.
- Pix e cartão com ID já salvo, ou recuperação única no provedor; timestamp sozinho falha.
- Reserva vencida ou saldo insuficiente após pagamento real: `paid_needs_review`, expedição bloqueada.
- Rota privada readiness sem autenticação/loja alheia: 401/403; flood: 429.
- Salvar frete não executa `publish_store`; publicação somente por clique explícito.
- Validar webhook anterior mesmo que `STOREFRONT_CHECKOUT_ENABLED` e `runtime.enabled` estejam falsos.

## Dependências de implantação (não executar aqui)
1. Aprovação SQL/coordenador e revisão de grants/locks/triggers.
2. Runner CI isolado da Eva; nenhum workflow alterado nesta branch.
3. Registrar variáveis internas `MP_RECONCILE_JOB_SECRET` (>=32 caracteres ASCII), agenda/dispatcher para POST `/api/storefront/mp-process`, monitorar retries e quarentena.
4. Migração de tentativas antigas sem `merchant_user_id`: investigar e validar manualmente; **nunca atribuir por conta atual presumida**.
5. Habilitar observabilidade de inbox/extra payments sem expor tokens, QR completo, dados pessoais.
6. **Implantação deve ser coordenada:** dependências SQL precisam estar vigentes antes de servir o novo webhook; sem aprovação não fazer merge/deploy.
7. Revisar funções de estoque de Adão (edição de produto/IA/Bling) e `shop-editor.saveTheme/publish` (JSON inteiro), evitando mudanças concorrentes nesta missão.
