# Continuidade — auditoria de gates

Comparação exata dos 449 registros (regra, caminho, linha; multiconjunto ordenado) do job 152737676371 (PR #313) e 152771723802 (PR #317): listas idênticas, delta 0. Nenhum caminho dos 449 registros aparece nos 35 arquivos alterados no SHA f09b467. Os sete ainda não revisados pertencem a `supabase/migrations/20261215171000_whatsapp_checkout_mode.sql`, blob `f71866f71ade20030508e086d355dbd29f909e5c`, idêntico na base f6dd206 e no candidato. Não são novas ocorrências deste PR. O gate integral continua obrigatório.

| Linha | Função | Revisão estática e prova adicional necessária |
|---|---|---|
| 9 | save_checkout_delivery_mode | owner, sessão, lock e CAS; verificar ACL e negativas de titular/sessão |
| 36 | public_catalog | direitos, slug, shop_available, projeção; verificar ACL e loja inexistente |
| 77 | public_catalog_window | limites, slug e elegibilidade; verificar ACL e projeção |
| 163 | submit_order | delegação interna após modo e purchaseMode; conferir ACL |
| 178 | submit_catalog_order_internal | valida itens e estoque por loja, idempotência por loja; conferir ACL e caminho interno |
| 216 | submit_catalog_order_v2 | valida entrega/pagamento, chama escritor interno, pedido da loja; conferir ACL e repetição |
| 260 | start_storefront_checkout | runtime, quote por loja/request, reserva e valores no banco; conferir ACL e modo |

O PG17 anterior (job 152737676830) registrou PASS para pedido WhatsApp, projeção, preservação do plano e retorno aos modos online. Adicionadas provas explícitas de ACL/negative paths ao teste descartável existente; não alterar migrações, scanner, lista de revisões ou baseline CSS para forçar aprovação. Revisão independente/resultado das novas provas ainda necessários.

Checkout unificado: job 152771723863 falhou em tests/ui-reconstruction.cjs:35 com contexto de execução destruído por navegação; erro idêntico no job 152737676372 (PR #313). Investigar navegação real, não suprimir erro ou remover asserts.

CSS: novas regras de interação foram associadas a atributos de propriedade explícitos no DOM, mantendo classes antigas usadas pelos consumidores e testes. Reexecução dos gates em andamento.

## Evidências posteriores

- Job 152774876001: gate de escala passou (zero regressões novas, 18 folhas alteradas). Ratchet rejeitou apenas orçamento desatualizado herdado (104 vs 100 offscale, 91 vs 90 folhas). A origem foi corrigida sem alterar o orçamento: consolidada a folha de seleção em massa no workspace-list existente e substituídos 4 valores fora da escala por tokens. Revalidação pendente.
- Job 152776421399: PG17 isolado aprovado, incluindo ACL/search_path das sete funções e provas comportamentais adicionais. Revisão individual com blob e linha registrados no inventário obrigatório, sem suprimir regra ou modificar scanner. Aprovação independente não alegada. Regressão de criação online ainda deve passar.
- Checkout unificado: espera de fontes passou a usar polling do documento atual, preservando asserts de overflow, axe e screenshots, com identificação de jornada e rechecagem do heading. Reexecução necessária; não se declara resolvida a corrida antes do resultado.
