# Execução do plano de consumo — status por pacote (02/12/2026)

## Segurança da publicação
- `main` faz deploy automático de produção; somente `otimizacao/consumo` está sendo modificada.
- PR rascunho: https://github.com/novofacebookjeancarlos-lang/nova-katalu/pull/48
- Nenhum novo serviço Cloudflare foi criado; nenhuma migração executada no Supabase de produção.
- Flags desativadas por padrão: `CATALOG_CACHE`, `STOREFRONT_STATUS_CACHE`, `MEDIA_EDGE_CACHE`, `VITE_MEDIA_CLIENT_OPTIMIZATION`, `BILLING_RECONCILE_FAST_SETTLE`.

## Matriz

| Pacote | Entregue nesta branch | Pendente / impedimento |
|---|---|---|
| 0 baseline | `docs/performance-baseline.md`, aferição somente leitura de pg_stat_statements, script Browser Playwright | benchmark com fixture local/preview, Supabase egress/CPU e Cloudflare Metrics não acessíveis por este fluxo; executar script em preview |
| 1 catálogo | leitura via server function, Cache API por slug/loja, flags, TTL, testes unitários | teste Cloudflare real; anti-stampede entre requests e stale-while-revalidate com segurança; invalidação ativa em suspensão/publicação; SEO SSR em preview |
| 2 status | cache opcional por slug, retorno de boolean seguro e cabeçalho diagnóstico | RPC única e incorporação do status no snapshot do catálogo; checkout precisa de equivalência testada |
| 3 imagens | compressão client-side opt-in, buffer proporcional no upload, cache R2 opt-in, preservação URL antiga | miniatura, R2 bucket exclusivamente público, domínio de mídia, cópia verificada, CDN sem Worker; exigem configuração e aprovação |
| 4 Asaas | reduz leituras redundantes por cobrança sob flag opcional; webhook inalterado | migration `last_reconciled_at`, seleção incremental, cursor, cron, 45-60 dias e testes de equivalência pagas/estornadas; bloqueados até homologação |
| 5 painel | separa carregamento de pedidos das outras seções, polling diminui e pausa aba oculta | paginação servidor, RPC `merchant_bootstrap`, otimização de IA/Control com migrações, testes de interação completos |
| 6 higiene | `/api/health` leve, deep protegido; índices existentes verificados, sem criar índice inútil | limpeza rate_events, rate limiting Cloudflare por plano, Smart Placement, Observability métricas reais |

## Pontos explicitamente não resolvidos

1. A Cache API é por datacenter, não global; não evita invocação do Worker. `stale-while-revalidate` / `stale-if-error` não têm suporte nativo nos métodos Cache API.
2. Requisitos de autorização imediata para suspensão/assinatura devem ser homologados antes de cache ligado. Sem invalidação baseada em evento, garantia de 120s no mundo real ainda não foi demonstrada.
3. Compressão WebP não cria preview 480px; upload atual mantém URL/contrato legado. A separação da mídia privada `vitrina-ai/` é obrigatória antes de abrir domínio do R2.
4. A reconciliação ainda varre todo o histórico e precisa limite; a otimização atual reduz somente operações redundantes na aplicação. Não habilitar em produção até confirmar equivalência financeira.
5. `quality.yml` cobre typecheck, arquitetura, testes, build, secrets e Playwright; screenshots/testes de cache com tráfico Cloudflare real continuam pendentes.
6. O `release-production.yml` ainda usa checagem superficial de `/api/health` porque o segredo necessário para o deep não está disponível nesta automação, e já valida o marker do banco antes de deploy. Antes de modificar pipeline de produção, configurar autenticação segura para a checagem profunda.
7. Alertas do Supabase registram funções SECURITY DEFINER expostas intencionalmente ou não; revisar uma a uma antes de alterar privilégios/RLS. Leaked-password protection estava desabilitado no momento da auditoria.

## Fontes oficiais
- Cloudflare Cache API: https://developers.cloudflare.com/workers/runtime-apis/cache/
- Workers Caching pré-Worker: https://developers.cloudflare.com/workers/cache/
- Supabase pricing: https://supabase.com/pricing
- Asaas cobrança por assinatura: https://docs.asaas.com/reference/listar-cobrancas-de-uma-assinatura
- Asaas listagem com filtros: https://docs.asaas.com/reference/listar-cobrancas

## Portões de aprovação
- Permissão para criar bucket R2 público separado, configurar DNS/domínio e flags (criação de recursos mesmo gratuitos pode demandar autorização).
- Permissão para criar/aplicar migrações no banco de produção apenas após homologação.
- Plano Cloudflare e disponibilidade de rate limiting/Workers Cache.
- Aprovação explícita antes de merge na main, que publica produção automaticamente.
