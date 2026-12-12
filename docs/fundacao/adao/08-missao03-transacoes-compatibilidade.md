# ADÃO 03 — fronteiras transacionais e compatibilidade (NÃO ATIVAR)

Repositório `novofacebookjeancarlos-lang/nova-katalu`, Adão `fundacao/adao-commercial-core`; base `eb2370caf2ab8140b06632e5bb85b6d864c4a2f2`. Branch Roberto `fundacao/roberto-billing` examinada em SHA `2fd0d0f8e1444c05adbb1a83bdb20afb8a361ede`; Eva em `54f05f5eb6c5edb4282cc0c2b242cd92d15dec8b`.

## Interface com Roberto (constatação, não suposição)

- Roberto criou `billing_private.accounts(environment,account_id,wallet_id)`, inbox/outbox e `billing_apply_fenced_payment`, no arquivo **PROPOSTO** `docs/fundacao/roberto/billing-durable.proposed.sql`. Essas propostas ainda não são autoridades implantadas.
- O SQL Adão 03 depende intencionalmente da identidade de conta da futura `billing_private.accounts`; se não instalada, **falha fechado** ao aceitar cotação e cobertura. Nenhuma chave secreta Asaas está no núcleo.
- Roberto mantém `apply_billing_snapshot` e `ai_observe_topup` como autoridades de pagamentos. Adão **não** insere em `billing_charges`, `ai_wallets`, `ai_ledger` e não faz HTTP para Asaas.
- Sequência de integração coordenada: oferta publicável autenticada -> quote imutável -> `commercial_accept_quote` (txn única, travamento por quote) -> `CommercialIntent` -> Roberto `prepareIntent` -> Asaas -> prova financeira Roberto -> `billing_charges`/observações/adjudicação -> cobertura -> `evaluateAccess` shadow -> homologação -> autorização real.
- Precisam ser construídos na integração: fonte comprovada de revision monotônica do financeiro; aplicação atômica de payment+coverage+observation; motor de gratuidade auditada; leitura de conta Asaas por `subscriptions`; limites de produtos via termos vigentes; ligação de commit/release de reservas às transações de produtos de Felipe.
- Divergência concreta: SQL de Roberto `billing_enqueue_asaas` requer `p_account`, mas `billing-durable-queue.server.ts` mostrado na mesma branch chama RPC sem esse argumento. **Roberto deve alinhar antes de ativar**. Também existem divergências de `billing_claim_job`/`billing_finish_job` quanto a `p_account`. Não modificar os arquivos dele.

## Matriz de autoridade

| Entidade atual | Estratégia de Adão | Dependência pendente |
|---|---|---|
| `subscriptions` | permanece contrato único; `operations.contract_id` aponta FK | remover índice global sem perder `one_base_plan`/`one_open_upgrade` |
| `billing_charges` | permanece única fatura; `coverage.charge_id` aponta pagamento | confirmar pagamento e contrato/tenant/ambiente na mesma transação |
| `addon_catalog` | flags/regras de venda existentes continuam autoridade; oferta versionada é snapshot canônico futuro | sincronizar flags/preço antes de habilitar venda |
| `personalized_contract_terms` | preserva revisões e preço contratado | mapear limites por contrato/versionamento, sem recalcular |
| `personalized_contract_state` | preserva active/pending, suporte | resolver transições e upgrades |
| `personalized_paid_upgrade_requests` | preserva fila já existente | agendamento e regra de reaproveitar intent |
| `personalized_usage_counters`/`personalized_product_photo_usage` | medidores autoritativos existentes | regra transacional dos produtos/fotos com Felipe |
| `personalized_video_cycles`/`personalized_video_usage` | medidor autoritativo existente | nova integração de reservas por ciclo |
| `personalized_trials`/`store_addon_pilots`/`legacy_lifetime_grants` | continuam direitos gratuitos auditados | projetar grants por escopo; **não** inferir pagamento |
| `ai_wallets`/`ai_ledger`/`ai_topups` | única carteira/ledger | Roberto mantém creditamento único por pagamento |
| `store_access_allowed` | autoridade antiga preservada | shadow por loja/dia/ambiente |
| `merchant_paid_access` | autoridade antiga preservada | diferenciar painel/catálogo/grace |
| `merchant_plan_limits` | autoridade antiga de limites | confrontar fonte canonical de uso |
| `upgrade_entitlement_allowed` | autoridade antiga de adicionais | verificar histórico/reversões, piloto e grace |
| `personalized_private.billing_state` | autoridade antiga de trials/grace | comparar antes de substituir |

## Problema índice confirmado diretamente no Supabase oficial (SELECT, sem DDL)

`subscriptions_legacy_store_unique` = `CREATE UNIQUE INDEX ... ON public.subscriptions USING btree (store_id)`, `indisvalid=true`, `indisready=true`, `indislive=true`; não é constraint SQL (`conname=NULL`). Impede plano + adicional simultâneo mesmo com `subscriptions_one_base_plan` e `subscriptions_one_open_upgrade` válidos. Solução candidata na proposta de substituição: verificar definições/restrições, garantir índice específico por plano e outro para adicionais abertos, somente depois remover índice legado (janela e migração aprovada, sem produzir efeitos em produção nesta missão). Histórico cancelado preservado; recontratação bloqueada se paid_until ainda ativo.

## Testes com duas conexões independentes ao PostgreSQL 17 (obrigatórios antes da homologação)

Executar em banco **descartável**, com snapshot saneado e mesmas migrações de base + proposta Roberto, sobre `07-commercial-core.pg17.candidate.sql` depois de revisão:

1. **A:** BEGIN; chamar `public.commercial_accept_quote` com a quote sintética Q, operação A; manter transação aberta.
2. **B (outra conexão):** BEGIN; mesma quote Q, operação B; confirmar que espera a trava advisory.
3. **A:** COMMIT; **B:** continuar e retornar `reused=true`, `operationId=A`; COMMIT; contar exatamente uma `operations` por Q.
4. Mesmo operationId em quote diferente => `COMMERCIAL_IDEMPOTENCY_CONFLICT`, sem criar nova operation.
5. Última unidade: sessão A reserva +1 produto para store sob trava; B mesma store e outro op aguarda. A confirma; B recebe `COMMERCIAL_LIMIT_REACHED`. Confirmar contagem 1, não 2.
6. Suspender loja ou revogar concessão após avaliação de UI e antes da reserva; a RPC deve recusar sob nova leitura.
7. Rolagem para preço v2 ou expiração durante bloqueio de quote; rejeitar primeira aceitação; repetição da aceitação já persistida recupera op anterior.
8. Injetar charge de outro `store_id`/outro `entitlement_id`/outro ambiente em `coverage` e observar trigger negar.
9. Dois adicionais com períodos e vencimentos independentes, histórico cancelado e recontratação; repetir em sandbox/production e comparar escopo.
10. Testar regressão de dados legados e retorno de `paid_until` individualmente.

**Estado:** nenhum banco PostgreSQL 17 local, descartável ou acesso remoto seguro está disponível neste executor. O SQL é candidato executável, não migração comprovada. Esta lista é roteiro, **não** resultados de teste PostgreSQL.

## Fluxos lojista (DTOs futuros, sem UI)

- `Meu Plano`: nome, ciclo, valor e versão contratada, data vencimento, limite/uso, elegibilidade de upgrade.
- `Serviços`: cada `serviceCode`/assinatura com preço/renovação/vencimento próprio; status `contratado`, `aguardando pagamento`, `em conferência`, `regularizar`.
- `Recursos`: `AccessDecision` traduzido para `disponível`, `limite atingido`, `acesso expirado`, `em análise` sem termos internos.
- `Pagamentos`: lista de `billing_charges` escopada e URLs Asaas validadas por Roberto; separado de receita do lojista no Mercado Pago.
- `Cancelamento`: desativar renovação sem apagar cobertura paga; administrativo ≠ inadimplência.

## Compatibilidade silenciosa

`compareCommercialAuthority` não habilita nem bloqueia acesso. Registro de divergências: `scenario`, `storeId`, `serviceCode`, `asOf`, `code`, valores anterior/novo; evitar PII e credenciais. Matriz de cenário (fixtures): plano pago/vencido, trial, cortesia, loja suspensa, cancelamento, adicional, limite atingido, upgrade, reembolso, atraso. Diferenças por concessão/legacy paid_until precisam investigação conjunta, **nunca** habilitação automática.

## Limites deliberados do candidato

- `commercial_read_grants` lança erro até prova de origem auditada; recursos distintos de `products` não reservam consumo. `commercial_read_usage` não oferece quota universal.
- `CommercialPostgresReadAdapter.loadContracts` consulta `commercial_verify_account` (registry Roberto) e bloqueia sem prova de escopo; a tabela `subscriptions` não tem coluna de conta. Ainda exige projeção financeira e limites contratuais homologados.
- A RPC `reserve_product_creation` NÃO altera contador canônico, nem implementa commit/release; são partes da transação de criação de produto de Felipe ainda não integradas.
- `financial_observations` é projeção/auditoria, não provedor de pagamento nem fatura paralela; só Roberto pode alimentá-la após provar evidências.
- Sem reembolso proporcional automático, sem ciclos novos, sem compra real, sem deploy.

## Proteção adicional entre cotações diferentes

`operations.service_code` e `cycle` fazem FK composta ao snapshot da cotação; o índice parcial `commercial_one_pending_recurring_service` evita duas reservas pendentes para o mesmo serviço/loja/ambiente/conta. A função de aceite trava a linha da loja antes de consultar assinaturas existentes, enquanto o índice `subscriptions_one_open_upgrade` existente protege contratos provisionados. Conflito por preço/serviço diferente não se resolve gerando outra assinatura.
