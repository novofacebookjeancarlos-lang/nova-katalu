# ADÃO — correção integrada, fronteiras e evidências

## Origem e escopo

Branch exclusiva `fundacao/adao-commercial-core`, base `9462c2b7e3f550588fc497ef53afb02b009727ba`. Branches lidas para alinhamento, **nunca modificadas**: Roberto `66d8075e405dfdd4027d36c62502cfcac8db2be3`, Eva `7b8df8724d304b154d6fa7a8c54fde73feee964f`, Felipe `5c3e3fd8125ae78018ed11746052373513e958d3`.

## Falha concreta reproduzida por Eva e correção

- `11-commercial-finalization.candidate.sql`: removida colisão entre variável `o` e alias `o` em `issue_quote` (`SELECT offer_row.* INTO selected_offer`). Isso elimina a referência PL/pgSQL ambígua `o.id`.
- `contracts.ts` usa `import type {FinancialObservation} from './coverage.ts'` em vez de `import('./coverage.ts').FinancialObservation` inline, evitando PartialParsing dos verificadores.
- Cotação e aceite só pelo banco; removida reserva JS alternativa, que não garantia idempotência transacional.

## Projeção econômica única

O **único escritor** da projeção comercial de cobertura/financeiro é o gatilho transacional de Roberto `billing_private.project_commercial_observation()` em `docs/fundacao/roberto/billing-commercial-integration.proposed.sql` (SHA citado acima). `commercial_private.financial_observations` continua como *projeção*, não autoridade paralela; leitura comercial obtém a observação mais recente diretamente de `billing_private.observations` ordenada por `observation_sequence` (sequência interna serializada, não versão do provedor). Uma observação atual `review`, disputa ou refund parcial sem decisão impede a concessão de novo direito por evidência paga antiga; recuperação exige nova observação válida. `source_job_id` é derivado de `evidence_id`, amarrado ao job por FK, sequência e identidade financeira. `contract_bindings` exige prova individual de cobrança/loja/conta; nenhum backfill automático de contratos históricos.

**Ordem SQL no PG17 descartável:** esquema oficial canônico da Eva → Roberto durable, reconciliation, ai-adjustments, cancellation, control → Adão `07` → Roberto `billing-commercial-integration` → Adão `11` → Adão `09` **somente após testes estruturais e auditoria de rotas**. Não aplicar no Supabase oficial nem colocar em `supabase/migrations`.

## Integração com Felipe

`public.commercial_save_catalog_product_cost` envolve, numa única chamada e transação PostgreSQL, a RPC já existente `save_catalog_product_cost` e a confirmação de uma reserva comercial. Nova criação exige reserva válida, titularidade via JWT, loja não suspensa, acesso e ambiente financeiro atual. Editar produto existente não consome uma unidade e a transação faz rollback completo se falhar. **Felipe precisa trocar exclusivamente o caminho de criação na integração**, homologar atomia/timeout e preservar a edição sem reserva; nenhuma alteração foi feita no `product-form.tsx` ou no estoque.

## Testes e limites da evidência

- Testes TypeScript puros/negativos: usar `node --experimental-strip-types --test tests/commercial*.test.mjs`.
- Typecheck isolado: `tsc --noEmit --target es2022 --module nodenext --moduleResolution nodenext --allowImportingTsExtensions --skipLibCheck src/features/commercial-core/*.ts`.
- CI na branch Adão chama workflow reutilizável da Eva e um job próprio de PG17 efêmero, `--network none`, sem secrets e sem banco real. Testa SQL 07/11, emissão, **duas sessões independentes** aceitando a mesma cotação, depois 09 e múltiplos adicionais sintéticos. Não fabricar cobrança paga/direito adquirido por INSERT manual.
- Uma validação PGlite ou checagem textual de SQL **não equivale** a compilação PG17. A homologação integral só existe após workflow verde para o SHA exato, revisão de auditoria das queries legadas por Eva e Roberto e o teste de produto com Felipe.

## Pendências de aprovação

1. Gateway Roberto: vincular `CommercialIntent` a suas RPCs financeiras com `operation_id` estável, GET/reconciliação antes de POST incerto e ligação `contract_id`. Adão não adicionou cliente Asaas nem cobra.
2. Política de períodos: Roberto calcula intervalos a partir de vencimento/anchor. Homologar último dia do mês, atualizações de contrato, cancelamento, lacunas e reembolso antes de ativar `commercial_read_coverage` como autoridade.
3. Limites e cortesias: comparar `commercial_read_grants`, `commercial_read_usage` e acessos antigos via shadow; não migrar autorização antes de provar paridade.
4. Código SQL 09 remove índice **apenas no banco descartável** após prova estrutural; na produção depende de revisão do acesso de todas as queries/RPCs, backup, janela e dupla aprovação.
5. UI: nenhuma interface alterada nesta rodada. Screenshots desktop/mobile só serão obrigatórios quando alguma tela real for modificada.

## Rollback

Suspender novas contratações via disponibilidade de oferta; **não parar** recepção financeira, reprocessamento nem apagar períodos pagos. Se já houver múltiplas assinaturas, não tentar restaurar o índice global `store_id` sem validar a cardinalidade. Histórico financeiro é imutável, não apagar efeitos para voltar ao legado.
