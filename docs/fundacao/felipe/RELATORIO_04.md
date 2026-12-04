**AGENTE FELIPE — RELATÓRIO 04**

**Repositório:** `novofacebookjeancarlos-lang/nova-katalu`
**Branch exclusiva:** `fundacao/felipe-commerce`
**Base:** `98c127005fff028b6dceddf6b549aea387be7e29`
**Status:** candidata isolada; não autorizada a integrar a `main` ou atender pagamentos reais.

1. **SQL PostgreSQL 17:** reconstrução efetiva das **104** migrações históricas e instalação sequencial das **5** propostas comerciais, incluindo `stock_authority`. PASS em [47386303165](https://github.com/novofacebookjeancarlos-lang/nova-katalu/actions/runs/47386303165) e [47387613763](https://github.com/novofacebookjeancarlos-lang/nova-katalu/actions/runs/47387613763). Apenas banco Docker efêmero sem rede.
2. **Concorrência transacional:** dois clientes PostgreSQL independentes disputaram 1 SKU; uma venda `applied`, a outra `insufficient`, saldo 0. Passaram os testes de variantes repetidas, idempotência de venda por pedido, conta/loja, recebimento financeiro extra parcialmente devolvido e isolamento de lojista.
3. **Estoque central:** `commerce_apply_stock_operation` preserva `variants.stock` e `stock_adjustments`, controla reserva, baixa, reposição física inspecionada, perda, ajuste e `erp_set`. Perdas com reservas produzem incidentes operacionais, sem esconder mercadoria perdida.
4. **Adoção efetiva:** `record_storefront_payment` passa pela autoridade central (SQL proposto); `adjust_catalog_stock_with_operation` e assinatura legada delegam a mesma autoridade, com operação idempotente e confirmação no inventário.
5. **Dependência de outros módulos:** IA, Bling e criação de produtos ainda escrevem estoque pelo caminho antigo; integração transacional definitiva exige patches conjuntos com os responsáveis. Não alegar autoridade universal habilitada.
6. **Mercado Pago:** webhook legado preservado durante transição, novo caminho exige marker e persistência, sempre processa pagamentos antigos mesmo sem novas vendas. Inbox fence + lease + token em vínculos, recuperação de preferência e dinheiro sem vínculo. Pagamentos extras parcialmente devolvidos não alteram o principal.
7. **Roberto:** `src/lib/durable-events.ts` importado byte-idêntico de `fundacao/roberto-billing` e usado no consumidor MP para `runBoundedWorkers`, `Lease` e limites. Asaas e receitas da Katáluu seguem inteiramente com Roberto.
8. **Adão:** consultado núcleo comercial e política de cotas na branch; não foi criado segundo contador. Reserva/commit de consumo de produtos no mesmo commit do cadastro depende da integração do SQL de Adão ainda não ativado.
9. **Salvamento:** `save_store_theme_patch` permite mudanças parciais por campo, revisão e conflito entre abas; `publish_store_if_revision` evita publicar mudanças simultâneas não revisadas; frete usa `save_store_shipping_settings_cas`, sem publicar banners.
10. **Revogação e autorização:** funções de loja exigem vínculo do dono, sessão viva, conta não bloqueada, loja ativa; GET readiness respeita suspensão/revogação.
11. **UI/UX:** mudanças limitadas à edição da loja, frete, inventário e formulário de checkout; design system mantido, campos numéricos não preenchidos automaticamente, mensagens em PT-BR e estados visuais.
12. **Playwright real:** Pix + cartão simulados em 390/768/1440 px, confirmação e retorno sem redirecionamento. Testes axe/WCAG automatizados, sem rolagem horizontal. Execução [47387064153](https://github.com/novofacebookjeancarlos-lang/nova-katalu/actions/runs/47387064153).
13. **Playwright lojista:** componentes reais de frete e inventário renderizados com dados e RPCs fictícios nos três tamanhos, salvar frete e ajuste confirmado, axe/WCAG PASS. Execução [47388048817](https://github.com/novofacebookjeancarlos-lang/nova-katalu/actions/runs/47388048817).
14. **Screenshots reais:** [12 screenshots checkout Pix/cartão em 390/768/1440](https://github.com/novofacebookjeancarlos-lang/nova-katalu/actions/runs/47387064153/artifacts/15866548689) e [12+ screenshots de checkout, frete e inventário](https://github.com/novofacebookjeancarlos-lang/nova-katalu/actions/runs/47388048817/artifacts/15868897549). Capturas são do aplicativo montado em Vite/Playwright isolado, não produção.
15. **Inspeção visual:** capturas do checkout foram efetivamente extraídas e visualmente verificadas; títulos e campos legíveis, cards compactos e correção dos 4px de overflow mobile. Inspeção de telas do lojista será reiterada no snapshot consolidado.
16. **Qualidade:** `npm ci`, `npm run check`, `npm test`, `npm run build`, scan de dependências e PG17 executados por workflows isolados da Eva/Felipe. O teste final exato do candidato é requerido; NÃO alegar CI todo verde sem conclusão dos jobs.
17. **Gates herdados:** histórico de migrations com 2 versões repetidas, auditoria do lock, semgrep, recuperar ACL/constraints de produção e integração transversal dos agentes são responsabilidade coordenada de Eva; não alterar migrações oficiais por conta própria.
18. **Pendências bloqueantes:** inspeção do resultado do CI consolidado; testes HTTP completos de todos os caminhos Mercado Pago/Melhor Envio e 3DS; adapters de estoque de IA/ERP/cadastro; cota de produtos Adão; prova de rollback com fila durável; testes reais sandbox homologados pelos provedores.
19. **Limites:** não modificar `main`, Cloudflare, Supabase oficial, produção antiga, financeiro Asaas ou branches de Roberto/Adão/Eva; nenhuma compra, estorno ou cobrança real.
20. **SHA final:** consultar commit de criação deste relatório em `fundacao/felipe-commerce`, registrar no parecer do coordenador; commits posteriores exigem nova validação no SHA final.

**Referências de implementação:** `docs/fundacao/felipe/INTEGRACAO_ROBERTO_EVA_M03.md`, `scripts/felipe/pg-isolated.sh`, `tests/felipe-sql/transactional.sql`, `tests/ui-commerce-merchant.cjs` e 5 `.proposed.sql`.

**Conclusão:** fundação comercial com evidências reais isoladas, porém **não homologada para integração/produção** até fechamento dos bloqueios pelo coordenador e Eva.
