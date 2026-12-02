# Baseline — consumo e desempenho da Katálu

**Referência de código:** `main` em `6cca9ced68c6addd022487ed37cb4ea46d10e1cb` (02/12/2026).  
**Supabase:** projeto `nova katalu`, somente leitura.  
**Produção:** não alterada; todos os testes de carga devem usar fixtures ou preview isolado.

## Evidências já medidas

- Estatísticas acumuladas de `pg_stat_statements` para a chamada PostgREST compatível com `public_catalog`: **85 execuções; ~12.580,5 ms acumulados; ~148,01 ms por execução**. A janela é a janela desde o reset do PostgreSQL, não um período diário; não equivale a visitantes únicos.
- Assessoria de performance do Supabase consultada sem achados `warning` no momento da coleta. Isso não prova ausência de gargalos.
- Código anterior: `src/routes/loja.$slug.tsx` tinha `staleTime: 0` e `no-store`; `src/lib/supabase.ts` impõe `cache: "no-store"`. Não havia cache público de conteúdo.
- `src/routes/api.storefront.status.ts`: uma leitura de `stores` e quatro leituras paralelas de tabelas de configuração/assinatura por acesso, quando acionado.
- `src/routes/api.media.ts`: toda imagem pública passa pelo handler e S3 do R2, embora o navegador receba `immutable`.
- Conciliação Asaas: enumeração de assinaturas e histórico inteiro por execução, ainda sem limite operacional apropriado por lote.

## Indicadores ainda não medidos

| Métrica | Baseline | Como obter |
|---|---|---|
| Chamadas Supabase por primeira visita | não medido | Playwright em preview com fixture |
| Chamadas Supabase por revisita | não medido | Playwright + Network |
| Egress por 1.000 visitas | não medido | Supabase Observability + teste controlado |
| Invocações Workers por visita | não medido | Cloudflare Workers Metrics |
| CPU Workers | não medido | Cloudflare Metrics |
| R2 Class B por visita | não medido | R2 Metrics |
| Cache HIT | não medido | Cabeçalhos diagnóstico/Cloudflare Analytics |
| p95 carregamento | não medido | Lighthouse/Playwright com amostras |
| Erros | não medido | Cloudflare/Supabase Logs |

## Operação/rollback do cache público

- `CATALOG_CACHE` é uma variável **runtime** do Worker. Com valor ausente/`off` (padrão) não há cache na Cache API.
- Com `on`, somente a representação JSON pública derivada da RPC `public_catalog` pode entrar na Cache API do Worker.
- TTL de loja ativa: **60 segundos**. TTL negativo: **30 segundos**. A mudança de acesso por suspensão/vencimento pode levar até 60 s para refletir no mesmo POP; validar em preview.
- Cache API do Worker é regional ao POP, não global. A primeira requisição em um POP pode consultar Supabase.
- Cache API **não evita a invocação do Worker**: a redução de custo de Worker dependerá da evolução para Workers Caching/CDN validada.
- **Não há stale-while-revalidate nem promessa compartilhada entre requisições neste primeiro lote:** compartilhar I/O de um request entre contextos Workers pode causar erro de contexto. Documentar medição antes de decidir por mecanismo de coordenação adicional.
- Não usar o cache para autorização, pedidos, preços finais, estoque final ou pagamentos.
- Se houver falha de cache, consultar normalmente o Supabase; se o banco falhar, não entregar snapshot expirado ou privado.

## Verificações exigidas

```bash
npm ci
npm run check
node scripts/check-architecture.mjs
npm test
npm run build
node scripts/check-client-secrets.mjs
npm run check:ui
```

**Estado nesta revisão:** não executados localmente: ambiente atual não possui dependências instaladas e não tem acesso de rede ao GitHub/npm. Consultar CI do PR e não declarar aprovação antes de ver os resultados.

## Dados necessários dos painéis

- Supabase: Reports/Observability (requests por endpoint, egress, CPU e I/O), Query Performance.
- Cloudflare: Workers `nova-katalu` Metrics (invocações, CPU, erros), R2 Metrics (Class A/B) e analytics por rota/hostname.
- Registrar os valores sem incluir credenciais, nomes de clientes ou dados pessoais.
