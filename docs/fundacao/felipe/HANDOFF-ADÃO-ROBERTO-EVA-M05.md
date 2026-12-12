# FELIPE M05 — contrato de integração para Adão, Roberto e Eva

**Escopo:** apenas `fundacao/felipe-commerce`. SQL candidato não aplicado ao Supabase oficial. Nenhuma alteração em main, produção, Cloudflare ou plataforma antiga.

## Fonte única de estoque
- `commerce_apply_stock_operation` é o único movimento físico, com ledger de operações, idempotência, SKU/trava por loja, saldo reservado, canal e provas de devolução física.
- `save_catalog_product` atualiza descrição, preço, nome e foto sem sobrescrever `variants.stock`; cria SKU com saldo inicial zero e o abastece por `receive` na mesma transação; edição stale não repõe vendas; remover SKU com saldo não zero falha explicitamente.
- `bling_apply_product_snapshot` usa CAS do saldo observado e operação `erp_set`, sem restaurar venda local ou passar por cima de reservas.
- `ai_apply_creation` usa a mesma autoridade em criação/ajuste/confirmação. Cancelamento de pedido confirmado não gera devolução fictícia: exige devolução física inspecionada via RMA.
- Estoque no formulário de edição é somente leitura; ajuste operacional permanece na tela Estoque. Os cards móveis compactos aprovados não foram alterados.

## Fronteira atômica do produto e consumo
- A **criação nova**, nunca a edição, invoca `commerce_reserve_product_creation(shop, auth.uid(), operation_id)`, adaptador estrito de `commercial_reserve_product_creation` do Adão.
- Após INSERT real do produto, sem sair da transação PL/pgSQL, chama `commercial_commit_product_usage(reservation_id, operation_id, product_id, actor)`. Falha revoga **produto, variantes, saldo e reserva** por rollback único.
- O adaptador exige conta/ambiente verificados de Roberto e dos candidatos de Adão 07 + 11; ausência/ambiguidade falha fechada. **Sem fallback permissivo** e sem segundo medidor de produtos.
- Adão mantém autoridade de termos, direito e consumo; Roberto mantém autoridade de conta e fatos financeiros. Felipe não atualiza assinatura, ledger ou cobrança.

## CI comprovado
- PostgreSQL 17 descartável: 104 migrações + seis candidatos, asserts estruturais, teste real de edição antiga após venda e reposição, MP inbox/refunds e concorrência de duas conexões pelo último SKU — run `47393825717` aprovado.
- Node/TypeScript + testes + build, checkout Pix/cartão com HTTP mock, ajustes de estoque/frete, Axe WCAG, foco teclado e capturas reais 390/768/1440/1920 — run `47393283072` aprovado.
- Prints e ZIP preservados como artifact GitHub `15869763672`. O teste de última versão visual é acompanhado separadamente.

## Pendência para aceite integrado de Eva
Ainda falta rodar **o conjunto de candidatos Roberto + Adão 07/11** no mesmo PostgreSQL 17, com contas sintéticas verificadas, duas criações simultâneas no limite e o fluxo de rollback da reserva, além da homologação formal da Eva. O PG17 acima valida os contratos de Felipe, mas **não demonstra** o direito Adão instalado; não ativar a migração oficial nem declarar o acesso comercial liberado até concluir essa integração.

Nenhuma funcionalidade ou marketplace novo foi criado.
