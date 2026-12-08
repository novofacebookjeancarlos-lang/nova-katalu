# STATUS — Nova Katáluu

**Fonte única de continuidade operacional. Atualizado em 07/12/2026.** Antes de abrir outra rodada, leia este arquivo e compare o SHA publicado com a main. Os registros anteriores permanecem no [histórico Git deste documento](https://github.com/novofacebookjeancarlos-lang/nova-katalu/blob/0f7c4ed365cb928ed843d01479aeebe4101d9ad0/docs/STATUS.md), não são uma fila de tarefas vigente. Não reabrir trabalhos concluídos por mudança de agente.

## Base confirmada e decisões do proprietário

- Repositório novofacebookjeancarlos-lang/nova-katalu; produção exclusivamente Worker nova-katalu, Supabase kzimrbknxnmczssirguu e domínio kataluu.com.br (dois u). Nunca alterar katalu.com.br.
- Release [47918961409](https://github.com/novofacebookjeancarlos-lang/nova-katalu/actions/runs/47918961409), SHA 0f7c4ed365cb928ed843d01479aeebe4101d9ad0, candidato/deploy/diagnóstico financeiro concluídos com sucesso; SHA exato confirmado no health às 21:17 UTC. Etapas independentes joint-preview e independent-security ignoradas nessa execução, não contabilizar como aprovadas. P1 financeiro homologado segundo proprietário; não reconstruir.
- Banco consultado: 142 migrations, 87 tabelas públicas, todas com RLS habilitada, 9 lojas e 51 produtos. RLS habilitada não prova integralmente as políticas. Isolamento, jornada autenticada, Mercado Pago, Melhor Envio e Bling já aceitos pelo proprietário; apenas regressões concretas justificam reabertura. Preservar a implementação e os contratos.
- Proprietário confirma que as lojas e pagamentos existentes são de teste; dispensa backup/restauração nesta fase. Não confundir com autorização para alterar identidade, forjar liquidação, excluir registros indiscriminadamente ou dispensar segurança. production_sales_approved=true observado no banco; preservar estado e autoridade.
- Uma autoridade por domínio: commercial-core/commercial-ui para contratação; commercial_private.rights e contratos canônicos para direitos; financeiro Asaas existente; um escritor de estoque; motor marketplace compartilhado; Vitrina design system (src/styles.css, tokens.css, primitives.tsx/css). Não criar V2, fallback legado, novo sistema visual, nem duplicar tabelas/RPCs. CSS local por feature somente quando necessário; não competir com tokens e primitives.
- #211 integrou os lotes UI e marketplaces; #212 retirou adaptador OAuth ML que chamava uma RPC não instalada. Não restaurar esse arquivo sem aprovação e testes do contrato SQL.
- PRs #184–188, #194, #201, #202 e #209 encerrados administrativamente após compare main...head = behind, ahead_by=0, zero arquivos exclusivos. Histórico preservado. Não mesclar novamente. PRs documentais e outras propostas ainda devem ser comparados antes de fechar.

## Fila única vigente (ordem de trabalho)

| Ordem | Frente | Próxima ação verificável | Estado |
| --- | --- | --- | --- |
| 1 | Premium e autoridade comercial | Corrigir os prazos legados de domain/feed nas RPCs existentes, comprovar direitos pagos e vencidos; verificar ERP/Bling sem inventar oferta. | Dependências confirmadas, correção pendente |
| 2 | Filas de teste e projeções | Verificar flags efetivas do Worker e vínculos dos pagamentos; encerrar testes por mecanismo canônico auditável, sem ativação indevida; demonstrar projeções elegíveis processadas. | Diagnóstico parcial |
| 3 | Legado e CSS | Inventariar consumidores reais em Git e SQL, retirar apenas duplicações comprovadas; reduzir budget CSS e validar geometria/axe sem ampliar tolerâncias. | Pendente |
| 4 | Marketplaces | Completar apenas lacunas verificadas de ML, TikTok e Shopee; distinguir trabalho interno, documentação/credenciais pendentes e aprovação externa; testar ciclo real autorizado por canal. | Preparação publicada, não homologado |
| 5 | Repositório | Reconciliar demais PRs, eliminar duplicações de workflows só com paridade; manter este STATUS atualizado no mesmo PR de cada entrega. | Parcial |

## Evidências da prioridade 1 e 2 (07/12)

- SQL instalado: public.custom_domain_route_snapshot(uuid) e public.google_feed_access(uuid) usam public.upgrade_entitlement_allowed para autorização, mas calculam validUntil com subscriptions(kind=domain/google_feed), paid_until/grace_until e store_addon_pilots. Isso é autoridade temporal concorrente com commercial_private.rights(shop). Não basta apagar tabelas: substituir cálculo por cobertura canônica específica do serviço, inclusive limite da cobertura base/concessão e revogação; preservar expiração curta, restrições de host e isolamento. Testar ausência de direito, expiração, estorno, redução, concessão, escopo e cache. Referência de inventário anterior: PR #174, branch auditoria/e4-consumidores-premium; atualizar evidência antes de migrar.
- commercial_private.offer_definitions: addon.bling, addon.custom_domain, addon.google_shopping, addon.tiktok_shop, expansão produtos/fotos e service.ai.usage estão draft; três bases disponíveis. Draft não prova indisponibilidade de direitos já contratados; não liberar preços/direitos por inferência. Revisar visibilidade e capacidade efetiva.
- billing_private.jobs: 5 payment done, 5 payment quarantined IDENTITY_MISMATCH, 6 payment quarantined PAYMENT_RECONCILE; os 11 em quarentena não possuem store_id, mas correspondem à conta e ambiente atuais. São testes segundo o proprietário; não presumir que foram estornados, não reprocessar nem marcar pago sem vínculo confirmado.
- 2 domain e 2 google_feed queued, attempts=0, vencidas para processamento, lojas existentes, conta/ambiente atuais. src/features/platform-subscription/billing-durable-queue.server.ts:83–86,160–161 exige flags KATALU_CUSTOM_DOMAINS_ENABLED e BILLING_DOMAIN_PROJECTION_APPROVED para domain; KATALU_GOOGLE_FEED_ENABLED e BILLING_GOOGLE_PROJECTION_APPROVED para feed. Estado efetivo das quatro flags no Cloudflare NÃO VERIFICADO. Não habilitar às cegas. Projeção não é cobrança nova. Diagnóstico natural do release às 21:30 UTC: conta, carteira, fila, scan e internal_http 200. Isso não resolve casos individuais.
- Falha de produto antiga #156: save_catalog_product_cost existe como definer com EXECUTE authenticated; reabrir somente se a gravação autorizada atual falhar. Não conceder escrita direta.
- Nenhuma alteração de schema, flags, filas ou pagamentos nesta rodada.

## Evidências da prioridade 3 e 4

- CSS budget na main: 341 valores fora da escala (antes 2062), 37 !important, 130 classes duplicadas, 69 folhas. Fonte docs/ui-css-budget.json. O design system é único; a dívida mensurável ainda não foi zerada. Não apagar por nome ou contagem. Testes: tests/design-system-authority.test.mjs, scripts/check-css-ratchet.mjs, visual-authority-gate.yml. Manter marca por loja --shop-*.
- M1/M2 instaladas e motor multicanal validado em PostgreSQL 17 com provedor falso. 0 marketplace_jobs, 0 marketplace_listings, 0 commerce_order_listings em produção. MP e ME têm uma conexão de produção cada, sem expiração na leitura; Bling uma conexão. Aceite histórico preservado.
- registry.server.ts registra apenas Shopee/TikTok com unavailableRegistration (sandboxReady=false). Mercado Livre não registrado. Os contratos isolados, parsers, testes e UI já publicados não são conexão funcional. SQL proposta ML em docs/marketplaces/proposals/initial-ml-oauth.pg17.sql, não instalada; commercial_operational_access não aceita ML/Shopee. TikTok/Shopee ainda precisam de conexão real e operações específicas. A aprovação externa é relatada como pendente pelo proprietário, não verificada nos portais nesta sessão. Não inventar APIs/assinaturas nem ativar canais antes da aprovação e da segurança. Ver docs/marketplaces/integrated-readiness-20261207.md e m3b-initial-oauth.md.
- Próxima tarefa de engenharia: preparar correção da autoridade temporal premium em PR isolado com migration versionada e testes PG17; verificar flags de projeção no Worker e a causa dos jobs zero attempts. Em paralelo, CSS somente em frente separada. Nenhum novo projeto ou reconstrução geral.

## Protocolo de continuidade

Atualizar este documento no fim de cada entrega: SHA base/candidato/publicado, PR e estado dos checks; arquivos e evidências, tarefa concluída, bloqueio real e próxima ação. Usar NÃO VERIFICADO quando faltar prova; não tratar relatório antigo como estado atual. Só afirmar publicação após CI, deploy e SHA exato. Nenhuma tarefa deve ser considerada concluída por relato ou screenshot isolado. Não repetir tarefas aceitas pelo proprietário. Manter regras de segurança e arquitetura em AGENTS.md; decisões históricas conflitantes não substituem esta fila vigente. Não reiniciar a reconstrução.

Skills consultadas nesta rodada: writing-plans, systematic-debugging, requesting-code-review, verification-before-completion e Supabase. Revisão independente/subagente e checkout local não disponíveis nesta sessão; nenhuma execução local de testes ou alegação de correção funcional.

### Continuidade premium — migração instalada em produção
- Proprietário autorizou aplicação e publicação. PR #214, candidato 89c385e0039989030c8949f8bdb6aefe05ca9baa, run 47931636636: PostgreSQL 17 canônico, build, check, npm test, Gitleaks, Semgrep e MFA aprovados; matriz visual ainda em execução na consulta. Aplicação pelo conector Supabase (CLI local indisponível) retornou sucesso; ledger confirmou versão 20261207222252, nome premium_cache_authority, total 143 migrações. As duas funções consultam commercial_private.rights, não contêm store_addon_pilots e preservam EXECUTE exclusivo de service_role perante anon/authenticated. Nenhuma tabela, flag, pagamento ou registro de loja alterado. Materialização Git: supabase/migrations/20261207222252_premium_cache_authority.sql, blob exato da proposta validada. Cenário premium registrado como 45º teste obrigatório, fixture transacional revertida após execução. Próximo gate: CI e release da árvore materializada, comparação oficial de schema e confirmação do SHA. Não reaplicar migration; não declarar publicação do Worker antes da confirmação.

### Ponytail no Codex — 08/12/2026

- Adicionado em `.agents/skills/ponytail/` com licença MIT. Os blobs de `SKILL.md` e `LICENSE` conferem com a origem `DietrichGebert/ponytail`; a instalação no repositório não inclui hooks. Descoberta em uma nova sessão do Codex ainda não verificada. A instalação integra a branch `chore/ponytail-skill`.
