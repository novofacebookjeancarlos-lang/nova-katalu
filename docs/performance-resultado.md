# Resultado da otimização — relatório incremental

**Branch de trabalho:** `otimizacao/consumo`; **PR:** https://github.com/novofacebookjeancarlos-lang/nova-katalu/pull/48

| Indicador | Antes | Depois | Observação |
|---|---|---|---|
| Chamadas Supabase por visita | não medido | não medido | Medir em preview com loja fictícia |
| Egress por 1.000 visitas | não medido | não medido | Reports/Observability |
| Invocações Workers por visita | não medido | não medido | Cloudflare Metrics |
| CPU Workers | não medido | não medido | Cloudflare Metrics |
| Operações R2 Classe B | não medido | não medido | R2 Metrics |
| Cache HIT | não medido | não medido | Flag padrão off; sem testes de produção |
| p95 de carregamento | não medido | não medido | Playwright + rede de preview |
| Erros | não medido | não medido | Logs/CI |

## Instrumentação disponível

`node scripts/measure-calls.mjs` mede apenas a **camada visível no navegador**, classificando requisições de servidor e Supabase no browser. Não contabiliza consultas Worker→Supabase; para isso comparar com estatísticas do Supabase/Cloudflare e logs agregados de preview.

Variáveis opcionais: `MEASURE_BASE_URL`, `MEASURE_CATALOG_PATH`, `MEASURE_ALLOW_PREVIEW=yes`. O script rejeita o domínio comercial da Katálu.

## Projeção econômica (sem números inventados)

Defina `V` = visitas/mês, `I` = imagens distintas por visita, `H` = taxa HIT de cache público, `E` = bytes do catálogo em resposta fria, `R` = operações R2 por visita fria, `W` = invocações Worker por visita.

- Egress Supabase dos catálogos = `V × (1-H) × E` (antes de outras APIs).
- Leituras R2 aproximadas = `V × (1-H_imagens) × R`.
- Requests Workers = `V × W`, mesmo com Cache API interna (ela não reduz invocações).
- Custo mensal deve usar tarifas oficiais vigentes e descontar franquias específicas de cada plano; sem aferição não há previsão confiável.

Os cálculos para V=10.000, 100.000 e 1.000.000 só podem ser preenchidos após as medições.

Referências tarifárias oficiais:
- https://supabase.com/pricing
- https://developers.cloudflare.com/workers/platform/pricing/
- https://developers.cloudflare.com/r2/pricing/
