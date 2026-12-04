# Felipe / Missão 03 — Integração, validação e rollback coordenados

**Não aplicar SQL a Supabase oficial, nem merge/deploy na main.** O código permanece exclusivamente em `fundacao/felipe-commerce`.

## Referências exatas
- Roberto: branch `fundacao/roberto-billing`, commit revisado `49fa902a80a54cd5f1ed43811c550f92477b548e`.
- Eva: branch `fundacao/eva-security-infrastructure`, commit revisado `21909193bf54c688d4c5f4084dc3160cb7b608a4`.
- Branch Felipe base Missão 03: `fde30c73111ad1812cd27888cd6492f329874691`.
- Roberto `src/lib/durable-events.ts`: `EventIdentity`, `Lease`, `JobDisposition`, `DurableInbox<T>`, `FencedProcessor<T>`, `AuditedReplay`, `runBoundedWorkers`, `boundedInteger`. Importar tipos/utilitário após merge coordenado; NÃO copiar o núcleo Asaas nem criar infraestrutura financeira geral concorrente.
- Felipe SQL/rotas mantêm apenas armazenamento MP específico, uma conta recebedora por contexto histórico e efeitos econômicos independentes de Asaas.

## Contratos e responsabilidades
- `mp-inbox.server.ts`: evento assinado entra no banco (só ID/ambiente de servidor/recebedor não verificado); HTTP 200 **após** commit do enqueue; nunca GET HTTP ao provedor no webhook.
- `mp-reconcile.server.ts`: cada worker faz claim de **um job por vez**, respeita budget, no máximo 2 concorrentes; chamadas GET provedor fora de transação, token ligado à mesma conta histórica. Erros OAuth, 404, 429 e timeouts têm disposições diferentes. `storefront_mp_apply_verified` compara lease válido dentro da mesma transação econômica.
- `storefront_mp_claim`: `FOR UPDATE SKIP LOCKED`, fila isolada, 12 tentativas, 180 s de lease, backoff, `quarantined` ao esgotar. Evita dois workers para mesmo seller/payment; `storefront_mp_finish` verifica token e lease vigente; `done` financeiro somente na própria RPC de aplicação.
- `storefront_mp_observations`: fatos saneados imutáveis, `provider_updated_at` remoto. Não usar chegada local como versão.
- `storefront_mp_replay`: reprocessamento auditado, apenas por service_role e operador autenticado no serviço; exige operação/reason/ator, não gera POST/cobrança. Não expor rota pública nesta missão. `storefront_mp_queue_metrics` traz contagens e atraso sem PII.
- `storefront_mp_unmatched`: dinheiro com collector, valor, moeda e referência do pedido válidos, mas tentativa não comprovada; quarentena visível e revisão manual, sem segunda baixa. `storefront_mp_payments`: vínculo comprovado principal/extra com estorno separado. Nunca reembolsar automaticamente.
- Roberto continua dono de Asaas, outbox de serviços financeiros Katáluu e contratos de billing. Felipe não cria outro catálogo de planos/cobranças.

## Ordem de instalação dos arquivos SQL (somente PG 17 descartável)
1. Reconstruir **todas as migrações versionadas** da nova Katáluu em banco efêmero com auth/storage/control fictícios e detectar drift; Eva reportou versões históricas duplicadas, ACL e hash de constraint divergentes. Não ocultar falhas nem aplicar patches por suposição.
2. `2026-12-04_orders_returns_channels.proposed.sql`: registro de canais e dependências de reembolsos/devoluções.
3. `2026-12-04_stock_authority.proposed.sql`: único saldo `variants.stock`, ledger de efeitos, inspeção e locks ordenados; depende de #2.
4. `2026-12-04_payment_webhook_closed_checkout.proposed.sql`: versão de `record_storefront_payment` sem gate de vendas, delega movimentação a #3; comparar definição efetiva de produção e **rebasear** contra eventual nova migração antes de homologar.
5. `2026-12-04_atomic_shipping_settings.proposed.sql`: atualização operacional parcial e sessão revogada/conta bloqueada; independe de #2-#4.
6. `2026-12-04_mp_inbox_and_binding.proposed.sql`: inbox+seller histórico+prova+fencing+refunds; depende de #2, #4.
7. Revalidar grants, RLS, funções privilegiadas, índices, histórico de migrations e scripts regressivos. Nada entra em `supabase/migrations` até aprovação.

## Ativação sem perda de notificações
- **Pré-requisito:** SQL #1-#6 validado e instalado por Eva/coordenador. Valor de `storefront_mp_schema_marker()` deve ser exatamente `felipe-mp-durable-v3`.
- Flags inicialmente desligadas: `MP_DURABLE_EVENTS_ENABLED` não `true`; caminho legado confirma HTTP apenas depois da liquidação RPC e mantém admissões dos pagamentos já emitidos.
- Preparar `MP_RECONCILE_JOB_SECRET` único (32-128 caracteres ASCII) e agendamento privado do `/api/storefront/mp-process`; `MP_DURABLE_DRAIN_ENABLED=true` SOMENTE após worker, monitoramento, backlog e teste de extremo a extremo funcionarem.
- Ativar `MP_DURABLE_EVENTS_ENABLED=true` **após** drain habilitado: webhook passa a gravar em inbox; falha RPC/marcador/credencial => HTTP 503, sem fallback silencioso.
- Revisar `storefront_mp_queue_metrics()`: backlog, idade, 429, quarentena, contas desconectadas, payments extras/sem vínculo e leases perdidos; alertas/automação a cargo de Eva.
- Para rollback de versão do Worker, **manter as tabelas e o consumidor durável operantes** até processar todos os jobs aceitos, inclusive pendentes de reconexão. Desativar novas vendas é independente. Não apagar inbox, não reverter schema destrutivamente nem reemitir cobrança. Sem drain, retornar 503 em vez de prometer ACK.
- `mp-legacy.server.ts` é ponte temporária. Remover somente após drain comprovado e migração de clientes históricos; `webhook-security.paymentMatchesAttempt` é apenas helper legado, não autorização de liquidação.

## Infra de validação de Eva
- `.github/workflows/eva-team-validation.yml` usa fila `scripts/fundacao/team-requests.json`, **editada somente por Eva/coordenador**, com par `{branch:"fundacao/felipe-commerce",sha:"<SHA FINAL DA MISSÃO 03>"}`; não reutilizar CI antigo de snapshot.
- `docs/fundacao/eva/shared-ci-02.md`: primeira execução `47377832282` testou Felipe SHA `f086155ad2fad45c5db36dd43a161e9325c7d5d8` (typecheck FAIL, 181/182), não HEAD atual.
- Eva PG 17 parcial: reconstrução 104 SQL PASS em `47380961428`, mas ACL e constraint divergentes; integrações de Felipe propostas ainda NÃO foram executadas em PG 17 isolado neste agente.
- Validar `npm ci`, `npm run check`, `npm test`, `npm run build` (Node 24), rotas geradas TanStack, Gitleaks, mocks de MP/ME, PostgreSQL 17 com transações paralelas em conexões independentes. Não passar secrets reais/deploy/portas públicas.
- Provas mínimas: SQL install + grants; lease velho não aplica ou finaliza; empate do último SKU; duas vendas e mesmo payment ID; refund parcial/integral; conta MP trocada; webhook falso; provedor 429 e 404; estoque zero pago bloqueado; devolução física e sobredevolução; tenant A/B; sessão revogada/bloqueio; frete imediato sem publicar banner.

## Arquivos compartilhados e coordenação obrigatória
- `src/components/merchant/shop-editor.tsx` salva/publishes `stores.draft` inteiro, podendo sobrescrever frete operacional salvo; exige solução com CAS/revisão ou patch parcial em coordenação. Felipe não o modificou.
- `src/features/store-setup/index.tsx` também salva tema completo via callbacks de shop-editor; organizar com dono do editor.
- As outras 5 autoridades de atualização de estoque (ajuste manual, IA, Bling, cadastro details/offer) devem ser adaptadas à RPC central após revisão com donos; código de outros agentes não alterado.
- Os arquivos de Rodrigo? **Nenhum**: financeiro de Roberto, limites de Adão, workflows de Eva e infraestrutura não foram modificados. A revisão final deve buscar mudanças posteriores em cada branch.
- Contratos operacionais MP continuam sujeitos à homologação real Mercado Pago; simulações não provam cobrança/estorno real. 
