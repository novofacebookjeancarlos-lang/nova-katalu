# Matriz de homologação comercial — 20 cenários (revisão final Adão)

A mesma matriz original foi atualizada, **sem duplicar matriz** e **sem simular pagamento real**.
PostgreSQL 17 descartável: `scripts/reconstrucao/adao-pg17.sh` recompõe migrations
históricas + M09 + propostas SQL 01–05. Runner aprovado no SHA
`277483ce5aabd03ebf9dedbfc0f9575ce905d042`,
[run 47523048151](https://github.com/novofacebookjeancarlos-lang/nova-katalu/actions/runs/47523048151).
Mudanças posteriores: reobservação financeira e agendamento (SHA `6c539a18`);
ajuste de não falsificação de trial por **loja** (SHA `f54bae89`).
É obrigatória execução final novamente; registro de sucesso do SHA anterior não a substitui.

| Nº | Cenário | Evidência executável e resultado observado | Situação |
|---:|---|---|---|
| 1 | Plano base pago | `tests/reconstrucao-adao-financial.pg17.sql`: M09 writer original, 3 itens e 1 assinatura | PASS PG17 isolado |
| 2 | Produtos, Pix proporcional e ativação | `tests/reconstrucao-adao-changes.pg17.sql` aceita intenção; writer proporcional de Roberto ainda não incorporado neste runner | BLOQUEADO integrado |
| 3 | Fotos, Pix proporcional e ativação | `changes.pg17.sql` testa projeção/limite e aumento agendado; sem observação proporcional paga | BLOQUEADO integrado |
| 4 | Domínio contratado depois | Quote Control, operação distinta; sem direito antes de pagamento | PASS negativo; liquidação pendente |
| 5 | Vários adicionais no mesmo ciclo | `changes.pg17.sql`: 3 alterações disjuntas + quarta agendada no mesmo contrato | PASS aceitação; liquidação pendente |
| 6 | Duas operações mesmo valor | Duas linhas de 600 centavos com IDs/cotações diferentes; sem vínculo por coincidência | PASS identidade; liquidação pendente |
| 7 | Pagamentos fora de ordem | Binding por `provider_payment_id`, não por ordem; falta prova da fila proporcional conjunta | NÃO HOMOLOGADO |
| 8 | Repetição/idempotência proporcional | `changes.pg17.sql`: retry de aceite devolve `reused=true` e única operação | PASS aceite; provider pendente |
| 9 | Pagamento tardio | `03-commercial-authority.pg17.sql`: verifica cobertura, expiração operacional e não promove pagamento expirado; caso real conjunto faltante | NÃO HOMOLOGADO |
| 10 | Renovação consolidada | `payment_binding_lines` sem duplicar itens; writer/sync PR #146 não executado com Adão | BLOQUEADO integrado |
| 11 | Cancelamento agendado | `changes.pg17.sql`: redução agendada, alteração só no fim do ciclo pago | PASS intenção; renovação pendente |
| 12 | Redução sem exclusão | `changes.pg17.sql`: capacidade paga preservada até vencimento; não há DELETE de produto/mídia | PASS isolado |
| 13 | Estorno somente do addon | `item_paid_at` por cobertura específica; writer Pix proporcional/estorno de Roberto não executado junto | BLOQUEADO integrado |
| 14 | Estorno integral plano | `refund.pg17.sql`: writer M09 real e direitos revogados, itens físicos preservados | PASS PG17 isolado |
| 15 | Cortesia de 30 dias | `trial.pg17.sql`: consentimento, idempotência, revogação e ausência de observação do próprio tenant | PASS até revisão de replay; repetir SHA final |
| 16 | Hash/termos adulterados | `changes.pg17.sql`: hash financeiro falso recusado | PASS PG17 isolado |
| 17 | Concorrência real | Lock comercial, loja, revisão, conflitos por offer; não há teste de duas conexões PG no mesmo instante | NÃO HOMOLOGADO |
| 18 | Isolamento entre lojas | Escopo owner e payment binding; falta fixture financeiro positivo multitenant | PARCIAL |
| 19 | Limites únicos produtos/fotos | `rights` e `current_limits` testados; Felipe precisa provar importação/cadastro simultâneos | PARCIAL |
| 20 | Corte de runtime antigo | `tests/reconstrucao-adao.test.mjs`, `05-retire-legacy-commercial.pg17.sql` e Node | PASS estrutural; integrar ACL final |

## Cobertura adicional após a falha em contract_once

`01-commercial-canonical-schema.pg17.sql` descarta **somente** o índice histórico
`commercial_operation_contract_once`; preserva `PRIMARY KEY(id)`, `UNIQUE(quote_id)`,
`UNIQUE(environment,account_id,store_id,idempotency_key)`, FK de contrato/loja
e adiciona `commercial_initial_operation_once` somente para o aceite inicial.
`commercial_accept_bundle` serializa loja/contrato, revisão, hash e conflito
de operação pendente **por código de oferta**, permitindo operações disjuntas.

`refund.pg17.sql` agora reobserva o mesmo pagamento via segundo job cercado por lease
e exige direitos retidos, antes do estorno posterior. A fonte de aquisição permanece
imutável; o estado financeiro atual vem da **última observação daquela cobertura**.
`changes.pg17.sql` aceita aumento `next_renewal` com preço financeiro sintético sem
gravar pagamento falso, confirmando que sua validade operacional não expira com a cotação.

## Gate de integração (Eva)

**Não declarar GO** até: writer financeiro definitivo Roberto #146 aplicado com SQL
Adão 01–05 no mesmo PG17; pagamentos idênticos fora de ordem, estorno de item e
renovação consolidada; Felipe #147 em sessões PG concorrentes, quota e estoque;
Miguel #149 consumindo `quoteDetails` e consentimento; revisão MFA/grants e
matriz integrada de Eva. Sem execução em Supabase oficial/Asaas real.
