# FELIPE 04 — contrato de integração para não reintroduzir estoque vendido

**Candidato sem DDL oficial.** A proposta `2026-12-04_stock_authority.proposed.sql` passou no PostgreSQL 17 descartável, mas **não garante autoridade universal enquanto outras funções legadas mantiverem escrita direta em `variants.stock`**.

## Escritores legados comprovados no Supabase oficial (somente SELECT do código das funções)

1. `public.save_catalog_product(...)`: INSERT/UPSERT de `variants`, usando `stock=excluded.stock` também no UPDATE de variação existente. A UI `src/components/merchant/product-form.tsx` chama `save_catalog_product_cost` → `save_catalog_product_offer` → `save_catalog_product`. **Risco:** editar nome/preço com formulário desatualizado pode restaurar itens vendidos/reservados.
2. `public.bling_apply_product_snapshot(...)`: faz UPDATE direto de `variants.stock`, com comparação `observed_stock` e bloqueios quando exportações estejam pendentes. Esses controles antigos ajudam, mas não criam um efeito idempotente na autoridade nova.
3. `public.ai_apply_creation(...)`: deve ser revisada pelo dono do fluxo IA para que a criação de produto e a reserva/commit de cota de Adão ocorram no mesmo COMMIT; não copiar uma segunda medição de uso.

## Contrato obrigatório antes de habilitar módulo comercial

- **No cadastro/edição:** passar uma operação de escrita de produto com UUID idempotente e expectativa de versão/estoque de cada variante. Novo produto deve criar variante com saldo inicial autoritativo; edição de texto/fotos/preço **não** deve modificar estoque. Uma intenção de ajuste explícita entra em `commerce_apply_stock_operation`, com conflito se ocorreu venda concorrente. Toda criação e medição do limite de Adão precisam compartilhar o mesmo `BEGIN/COMMIT` com o produto: sem produto criado, sem consumo.
- **No Bling/ERP:** snapshot recebido contém `observed_stock` e identidade imutável `connection_generation/external_product/observed_at`; travar loja e variantes, validar geração ativa, estoque esperado e eventual venda/exportação pendente. Aplicar `erp_set` em efeito único, emitir histórico contábil, nunca resolver preço com saldo de estoque externo desatualizado.
- **IA:** delegar à mesma API de produto, sob quota Adão, e auditar o consumo de conteúdo sem duplicação.
- **Checkout MP:** a prova de pagamento pertence ao MP/inbox do Felipe; confirmação financeira e baixa só ocorrem transacionalmente e uma única vez. Não liberar estorno/retorno físico com base somente em status de reembolso: requer inspeção e quantidade aprovadas.
- **Contagens:** `variants.stock` continua o saldo físico único; `storefront_stock_reservations` representa holds vigentes, `commerce_stock_effects` é trilha de operações, e `stock_adjustments` conserva compatibilidade com histórico antigo. Evitar projeções concorrentes criando segundo saldo.

## Cenários de homologação multiagente

1. Duas abas editando preço enquanto um checkout MP vende última unidade: preço altera, estoque não sobe novamente.
2. Criar produto com limite na última unidade de uso e duas requisições concorrentes: somente uma criação e um consumo; rollback em qualquer falha.
3. Bling manda estoque observado X; venda confirma antes do snapshot: importação não repõe unidade já vendida.
4. Ajuste físico de perda com holds causa incidentes pendentes e não saldo artificial.
5. RMA parcial/duplicado/pendente não libera estoque antes da aprovação física; reenvio é idempotente.
6. Asaas não cria/baixa estoque do comprador; ele cobra somente o SaaS e adicionais separados.
7. Retentativa de HTTP do formulário (resposta perdida) encontra a mesma operação do produto, sem regravar quantidade antiga.

**Dono do aceite:** coordenador, Felipe + Adão (produto/medição), responsável Bling/ERP e Eva (segurança/migração). Até essa integração, **não publicar `stock_authority` como se todos os ingressos de estoque estivessem migrados**.
