# Planos personalizados e vídeos — plano de execução

**Escopo:** Nova Katálu, repo nova-katalu, Supabase kzimrbknxnmczssirguu, Worker nova-katalu. Não alterar hello-world-simple. Não mesclar main (dispara publicação Cloudflare), não aplicar migrations hospedadas nem criar cobranças reais. O PR #70 já prepara contratos independentes, mas ainda é rascunho e não está no banco hospedado. Não criar um segundo ledger concorrente.

## Fase 1 — Fundação, sem efeito comercial
- Configuração versionada, valores em centavos (DAD-04), teto de 10.000 produtos/30 fotos, dois pacotes obrigatórios para vídeo.
- Faixas de fotos sem sobreposição: 1–5, 6–10, 11–20, 21–30. Faixas superiores limitadas; acima, atendimento.
- Decisão provisória explícita: arredondar o plano base para cima ao próximo final ,90, com teto. Ex.: R$ 15,40 vira R$ 15,90. Detalhamento inclui ajuste. Pacotes de vídeo somados sem arredondar novamente (o requisito de ,90 não se aplica ao total combinado, pois os dois itens são preços exatos).
- Cotação de referência provisória R$6/US$ para margem, não para cobrar; custos Stream são os informados pelo proprietário, sujeitos a validação antes da fase 6.
- Anual desativado. Carência proposta de cinco dias. Não altera R$5 atual, checkout ou limites em produção. A seleção usa limites superiores numéricos; navegador nunca envia preço.
- Teste: node --experimental-strip-types --test tests/personalized-pricing.test.mjs; npm run check; npm test; npm run build; CI. Assinatura antiga conserva snapshot e versão; mudança de tabela cria nova versão, jamais recalcula uma cobrança emitida.

## Fases seguintes — entregas e gates
| Fase | Contrato de implementação | Aceite |
|---|---|---|
| 2 | PlanBuilderCard compartilhado em public-plans, landing, onboarding, Meu plano e aviso de limite. Feature flag desligada. Seleção URL/session persistida e validada novamente no checkout. | Mobile/desktop, teclado, estados de erro, preview igual à função; não chamar Asaas. |
| 3 | Revisar PR #70, aproveitar identidade de contrato e ledger; proposta de migrations versionadas com snapshot de seleção/preço, direitos de vídeo e contadores. Submeter SQL completo para aprovação antes de aplicar. | PGlite, RLS duas lojas, restrições/FK composta, backfill não destrutivo; nenhuma escrita hospedada. |
| 4 | Asaas existente, sem trocar gateway. Reutilizar reserva/idempotência, validação da cobrança oficial e ambiente; checkout recalcula quote a partir dos identificadores. Persistir snapshot antes do POST. | Sandbox: pago, atraso, cancelamento, retry, evento duplicado/fora de ordem, valor e contrato divergentes. |
| 5 | Enforcement transacional na criação/importação de produtos, fotos e variantes, inclusive IA e upload R2. Lock por loja para concorrência e reconciliação de contadores. Avisos 80/100%; downgrade verifica uso máximo por produto. | Teste concorrente e isolamento, importação em lote, carência de 5 dias, leitura pública sem exclusão. |
| 6 | Vídeos de até 10s: direct creator upload, reservas, validação pós-processamento, exclusão remota recuperável, analytics Stream, franquia por ciclo, URLs assinadas, capa quando esgotado; sem excedente automático. Integrar feed comprável já planejado. | Duas lojas, tentativa acima do limite, token expirado, job idempotente, falha/retry de exclusão, métricas reais vs estimativas. |
| 7 | Histórico, e-mails PT-BR, auditoria Control, rollout por piloto, acessibilidade e segurança. | CI integral verde, sandbox homologado e aprovação explícita para deploy. |

## Divergências a resolver antes do checkout/banco
- O prompt novo prefere uma cobrança única quando possível, mas o escopo anterior exige um contrato Asaas por direito (PR #70). Preservar independência: proposta de um contrato para plano e um para vídeo (hospedagem + views detalhadas no mesmo contrato de vídeo). Mostrar total consolidado sem prometer uma fatura única; decisão comercial antes de integrar.
- O prompt novo pede suspensão em modo leitura após carência; regras atuais de shop_available/publish_store e paid_until precisam revisão coordenada, não alteração incidental de acesso.
- Vitalícios permanecem na plataforma antiga, intocada. Para eventual migração explícita, flag de legado e limites contratados verificados; não classificar automaticamente os três registros da base mensal como vitalícios.
- Não adicionar cobrança anual ou outros upgrades nesta fase; preservar domain, bulk_ai, google_feed e erp_export do #70. O checkout em produção continua inalterado até aceites.
- Imagens existentes usam R2; manter provedor único. Revisar compressão, cache, variantes e importação antes de definir contadores, não usar Supabase Storage para novas imagens.
- A métrica oficial do Stream é tempo entregue, não contagem exata de visualizações; validar a conversão, limites e atraso dos analytics antes de prometer bloqueio exato. Contabilização por ciclo pago em São Paulo, e não simplesmente mês civil.

## Inventário confirmado antes deste lote
React/TanStack Start/TypeScript, Supabase Auth/RLS, Asaas Pix, Cloudflare Worker e R2. Tabelas subscriptions, billing_events, billing_charges e products já existem. Supabase novo saudável: 34 tabelas públicas com RLS habilitada na listagem, três assinaturas, sem branches de desenvolvimento. main publica em produção; somente PR separado. Revisados AGENTS, plano executável, especificação, skills writing-plans, asaas-billing, verification-before-completion e requesting-code-review. Auditoria integral do repositório, revisão independente, ambiente isolado de banco e CI completo ainda necessários. Não afirmar conclusão dessas fases.
