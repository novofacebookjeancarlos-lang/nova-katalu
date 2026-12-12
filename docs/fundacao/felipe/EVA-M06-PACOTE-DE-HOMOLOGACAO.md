# FELIPE → EVA — Pacote M06, candidato à homologação integrada

**Disponível em `fundacao/felipe-commerce`**. Base homologada previamente: `f81f9aa830448a6423eb3c62fb4359bd5357767d`. Esta iteração modifica apenas interface, assets de marca, testes de navegador e documento de handoff; não altera a engenharia financeira nem as propostas de estoque.

## Arquivos para reconstruir em PostgreSQL 17 descartável

Após reconstruir as 104 migrações canônicas de Eva e aprovar a ordem dos módulos, Felipe entrega os **seis** SQLs candidatos:
1. `docs/fundacao/felipe/2026-12-04_orders_returns_channels.proposed.sql`
2. `docs/fundacao/felipe/2026-12-04_stock_authority.proposed.sql`
3. `docs/fundacao/felipe/2026-12-04_payment_webhook_closed_checkout.proposed.sql`
4. `docs/fundacao/felipe/2026-12-04_atomic_shipping_settings.proposed.sql`
5. `docs/fundacao/felipe/2026-12-04_mp_inbox_and_binding.proposed.sql`
6. **`docs/fundacao/felipe/2026-12-04_stock-writers.proposed.sql`** — adaptação dos escritores `save_catalog_product`, `bling_apply_product_snapshot`, `ai_apply_creation` e do vínculo transacional de consumo.

## Matriz de autoridades e provas exigidas

- **Estoque (Felipe):** toda entrada, venda, reserva, ajuste, perda, devolução física ou `erp_set` passa por `commerce_apply_stock_operation`; operação idempotente por canal/evento; tenant e SKU validados. O inventário local não pode ser reescrito por edição de metadados, mesmo com snapshot antigo.
- **Escritores legados (Felipe):** executar cenários de edição com saldo 10 observado, venda de 2, edição de nome/preço/foto, saldo permanece 8; repetir com reposição física e sincronização ERP atrasada. Criação AI e cadastro efetivo usam saldo inicial zero e `receive` na mesma transação; nenhum `UPDATE variants SET stock` fora da autoridade.
- **Ordem dos locks:** `stores FOR UPDATE` antes de `variants FOR UPDATE`, seguida de efeito e auditoria. Executar duas sessões PG17 com edit/checkout/ERP em ordem inversa e verificar ausência de deadlocks, mudanças duplas, perdas ou saldos negativos.
- **Adão (limite de produtos):** integrar **depois** de `07-commercial-core.pg17.candidate.sql` e `11-commercial-finalization.candidate.sql` revisados, com `commercial_reserve_product_creation` e `commercial_commit_product_usage` no mesmo BEGIN/COMMIT do INSERT de produto; colisões do último slot em duas conexões. Edição e exclusão não consomem unidades novas; falhas e rollbacks não deixam reserva órfã.
- **Roberto (conta e fatos):** manter `billing_private.accounts`, ambiente e evidência financeira como fontes únicas; testar assinaturas vencidas, bloqueadas, pagas e sem prova de conta. Nenhum status vindo do cliente autoriza consumo. Sem conta única verificada, **falhar fechado**.
- **Autorização (Eva):** isolamento cross-tenant, anon/authenticated/service_role, `SECURITY DEFINER` com search_path vazio, prevenção de bypass da função e replay idempotente. Rejeitar devolução de venda confirmada sem recebimento físico/inspeção.
- **Pedidos e checkout:** HTTP simulado, último SKU simultâneo, Pix e cartão, divergência de observação/refund, estoque e confirmação única.

## Evidência da etapa isolada de Felipe

- **PG17 anterior:** run GitHub Actions `47393825717` — seis propostas sintéticas, testes de saldo após edição, concorrência de duas conexões e leitura de efeitos. O sucesso **não** representa execução simultânea dos candidatos Adão+Roberto.
- **UI anterior:** run `47394035601` — typecheck, testes, build, WCAG e screenshots 390/768/1440/1920.
- **UI M06:** a etapa de screenshots deverá também mostrar logos oficiais, ações de conexão, estado conectado, foco de teclado e notificações sem cobrir abas mobile. Registrar o SHA exato da última rodada no relatório final.

**Proibição de ativação:** nenhuma proposta é migração oficial e nenhuma é autorização para main, Supabase oficial, Cloudflare, pagamentos reais ou ambiente antigo. Eva só deverá aprovar após conciliar integralmente os contratos de Adão e Roberto.
