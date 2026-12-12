# M2a — motor comum e contrato falso (MOCKADO)
Proposta isolada, nenhuma rota, cron, migration, flags ou cliente real ligados. Não é M2 concluída. R6: o código deste PR não consulta o schema M1 nem está importado pelo runtime; o bind real só após a M1 autorizada e aplicada. Não criar tabelas, filas ou rotas paralelas.

## O que existe
Contrato de adapter para verificação de webhook e operações autenticadas, orquestrador de admissão e lote máximo cinco, escopo de conta/loja/ambiente, revalidação antes de buscar token, validação de snapshot, rate limit/cooldown, retry/backoff, quarentena e recusa de retry cego de escrita ambígua. Chave canônica de estoque e margem de oferta. Fixture exclusivamente sob tests/, sem persistência real, sem providers reais.

## O que NÃO existe
- Bind de commerce_connections / oauth-crypto / provider-token: preservar broker e guard existentes; registro de canal e direitos somente por integração canônica; não ampliar enum sem resolver os ternários MP/ME dos handlers existentes.
- Claim/finish de marketplace_jobs ainda não é RPC real; lease, cooldown e concorrência são simulados. M2b exige RPCs restritas, fencing transacional, SKIP LOCKED, relógio servidor, expiry, jitter e pausa persistente; revisar budget Workers. Sem cron ou endpoints novos neste PR.
- Importação/estoque real ainda não existe: reconcileOrder é um contrato de transação, não implementação. Usar orders, commerce_order_listings e a versão final da commerce_apply_stock_operation (20261205130016), sem escrita direta. Retorno só após caso inspecionado e autorizado; devolução financeira não é devolução física. Provar concorrência PG17 em dois processos e repetição de efeito após commit perdido. O mock não prova integridade do banco.
- OAuth e publicação, alteração, pausa, encerramento, preço/estoque e consulta incremental de cada provedor continuam bloqueados por docs completas e aprovação. A operação genérica execute não promete sucesso de capability.
- Definir política de pedidos recebidos após perda de direito/conta revogada: não abandonar pedidos existentes; reconciliação autorizada e encerramento seguro de ofertas devem ser modelados antes de M2b.

## Testes
node --experimental-strip-types --test tests/marketplace-engine.test.mjs, incluído no npm test existente. Testes de assinatura inválida, duplicidade, concorrência mock, token mock, 429, isolamento, falha no lote, cancelamento/retorno mock, margem e limite. Não contar como homologação real.
