# Missão 01 — relatório técnico para o auditor independente
**Estado: candidato em rascunho. NÃO autoriza merge/deploy.** 14/12/2026.
O objetivo foi reduzir a amplificação de leituras da mídia sem modificar contratos comerciais, arquivos de clientes, plataforma antiga ou infraestrutura de produção.

## A. Identificação e rastreabilidade
- Repositório: https://github.com/novofacebookjeancarlos-lang/nova-katalu
- Branch: performance/01-media-cache-cdn.
- Base inicial: 207665fc55dd186eb045ce724ddb3ef5d20b6cc4.
- SHA do código submetido à primeira rodada de CI: d69897db6797d3631ff052f4396f27474e733700. O SHA final de entrega deve ser lido no HEAD do PR, pois este documento e eventuais correções posteriores também geram commits.
- PR rascunho: https://github.com/novofacebookjeancarlos-lang/nova-katalu/pull/304
- Lista integral e imutável de commits por SHA: https://github.com/novofacebookjeancarlos-lang/nova-katalu/pull/304/commits
- Commits centrais: 3d161e6 (autoridade indexada), b7b43e6 (cache), db69b4c (flag/runtime), c0e9dac (integração), 89d763d (tuning GIN), 1fd9218/23fbb49 (prévia privada), d147461/036fae4/e48510f (banners), e74aaa6 (testes de cache), 514cff6/6e96c17 (replay PG17), 693897f (CI isolado).
- DAD-03, SEG-03, SEG-07, ARQ-03. Consultadas AGENTS.md, STATUS, skills de Supabase, Supabase/Postgres, Workers e auditoria Cloudflare. Sem aprovação independente até esta entrega.
- Produção somente SELECT/pg_get_functiondef/pg_stat_statements; mutações de schema apenas no sandbox PG17.12 ebqzpnvibsxyexpfsqmg; fixtures em transações revertidas. A Katálu de um U não foi alterada. GitHub retornou 404 para os quatro arquivos legados solicitados, portanto a arquitetura legada descrita no prompt foi referência conceitual, não código efetivamente acessado.

## B. Diagnóstico (causas e fronteiras)
Leitura de produção em 14/12: public_media_reference_allowed = 9.305 chamadas, média 292,65 ms, 2.723,09 s acumulados, 73.670.820 buffers. Os números de 9.304 chamadas/292,68 ms e 4.065 referências/3.577 URLs no prompt são evidências anteriores do proprietário; não são uma nova contagem desta sessão. A definição instalada foi conferida, e os campos hero/middle/bottom V2 estão na migração posterior 20261212211959_vitrine2_page_sections.sql, não somente 20261212210357.
- src/features/commerce/media-service.server.ts, getMedia (base linhas ~26–52): valida chave/owner, chama RPC de publicação por imagem, GET R2, resposta sem cache; uma imagem anônima implica uma consulta pesada e um GET. A sessão de owner mantém auth.getUser e verificação de sessão/titularidade, nunca substituídos pelo cache público.
- src/features/security-foundation/media-cache-policy.ts, linhas 1–8: private, no-store para todos, inclusive público.
- RPC instalada: UNION ALL de todas as fotos permitidas dos produtos visíveis, categorias com produtos visíveis e referências de layout publicado; public_product_photo_urls aplica ordenação/deduplicação/cap. shop_available chama store_access_allowed, que chama rights; a própria RPC também chama rights. A busca de uma chave não é indexada por objeto.
- src/features/security-foundation/private-preview.tsx (base usePrivatePreviewState): fetch autenticado do blob ocorre antes de montar img, portanto loading=lazy do thumbnail não adia a requisição; repetição simultânea de uma URL não era coalescida.
- Vitrine2 home.tsx (~276–283) monta slots desktop e mobile ao mesmo tempo, com container query CSS em 850 px; BannerCarousel priorizava a imagem inicial de ambos. Clássico tinha banners inferiores eager.
- Consumidores: ProductThumbnail/ProductPhotoContent -> ResilientImage -> usePrivatePreviewState serve listagem, categorias, variações, estoque (inventory.tsx), pedidos (merchant-orders/order-details), capa/editor, layout clássico, segmentos/moda, V2 e carrinho. PreviewImage/usePrivatePreviewSrc serve editor, logo, aparência, detalhes e zoom. BannerCarousel serve banners. prepare-catalog-image.ts já reduz JPEG/PNG estático para WebP .84 quando economiza bytes, com tamanho máximo por tipo e fallback; não recomprimir ou duplicar imagens existentes. IA usa mídia de studio/bulk privada e promove por apply-image.server.ts; sem alteração de seus endpoints. Feed/marketplace e URLs externas permanecem sem reescrita; auditoria exaustiva de todos os conectores externos ainda pendente.
- src/start.ts preserva legacyMediaResponse antes da rota customizada; custom-domain/domain-routing.server.ts lê registro de hostname R2 por requisição em domínio próprio e valida tenant. Não removemos esse controle: domínio próprio ainda pode ter uma operação R2 de roteamento mesmo num hit da imagem.

## C. Implementação e alternativas
1. Migração aditiva 20261214231000_indexed_public_media_authority.sql: funções privadas de normalização idêntica aos dois formatos aceitos (api/media, img.kataluu.com.br); GIN parcial de galerias visíveis, B-tree por loja/chave/produto para variantes, B-tree loja/chave/categoria e loja/categoria visível. A consulta do GIN usa CTE MATERIALIZED antes do filtro de loja para impedir o plano de scan por tenant; fastupdate=off evita varredura de pending list no teste. A chave inclui UUID da loja e o filtro SQL por loja continua obrigatório. As referências são as linhas originais, não tabela materializada com sincronização assíncrona: inserção, edição, exclusão e ocultação atualizam os índices na mesma transação. Reutiliza a projeção canônica public_product_photo_urls somente nos produtos candidatos, incluindo prioridade e quantidade de fotos. A nova RPC service-role-only avalia rights uma vez e exige allowed e publicAllowed, equivalentes à dupla verificação anterior conforme store_access_allowed instalado; loja suspensa ou não publicada falha. Logo/banner e categorias seguem as mesmas condições, selecionando apenas o layout publicado. RPC antiga não foi substituída.
2. public-media-cache.server.ts + public-media-runtime.server.ts + media-service.server.ts: flag KATALU_PUBLIC_MEDIA_CACHE_ENABLED=true é exigida; ausente/false volta integralmente ao caminho antigo. Com flag, cache lookup de GET anônimo precede autorização SQL indexada e R2. Sem cache disponível, autorização indexada ao vivo. Cache somente status 200, tipo de imagem permitido, Content-Length conhecido, de 1 byte até 5 MiB, sem Set-Cookie ou Content-Range. Sem flag nenhuma configuração de infraestrutura mudou. Não retornar 206 como 200. Upload/limpeza mantêm private,no-store.
3. private-preview-pool.ts + private-preview.tsx + resilient-image.tsx: pool de requisições em voo por instância de provider, path e token; não reutiliza resultado concluído, cancela último consumidor e revoga object URL, nunca compartilha com sessão/loja distinta. IntersectionObserver do pai de marcador oculto, rootMargin 200 px, adia fetch quando loading=lazy, inclusive CSS-hidden; fallback em navegador sem IO. Decoding async. BannerCarousel prop lazy/priority; V2 usa lazy em ambos os dispositivos e prioridade hero; clássico defere banners inferiores. Sem mudança de CSS/desenho, sem transformação paga.
4. Alternativas descartadas nesta etapa: bucket inteiro público (violaria privacidade); duplicar milhares de objetos num bucket público (custo/revogação/migração sem aprovação); CDN direta por URL imutável sem purge (URL antiga não revogável); TTL de horas/dias (suspensão e cap); replicar referências via cron (inconsistência e consumo); cache privado compartilhado; nova fila/serviço pago. Cache API mantém Worker invocado, mas elimina RPC e GET de imagem nos hits; CDN direta com bucket separado e purge comprovado pode ser avaliada posteriormente pelo auditor, não ativada. Não criadas miniaturas físicas, pois exigiriam objetos extras e análise de custo/qualidade; thumbnails existentes continuam com dimensões de layout e originais WebP quando disponíveis.
5. Arquivos de mídia temporária media-temporary.server.ts, media-temp-eviction.server.ts, private-r2-import.server.ts, media-cleanup.server.ts e exclusão product-delete.server.ts/product-media-delete-r2.server.ts foram inspecionados quanto à fronteira; não modificados. Importador, recuperação, idempotência, staging R2 e exclusão definitiva/outbox permanecem; nenhum DELETE adicional contra R2. A cache expira após alteração/exclusão, não amplia a autorização por retenção do objeto.

## D. Política de cache e revogação
| Tipo de mídia | Acesso, cache e armazenamento |
|---|---|
| Produto/variação/categoria publicados | RPC indexada valida loja e cap no miss; R2 privado, 30 s no máximo de cache de autorização positiva |
| Logo/banner publicado | Só referência do layout publicado; mesma política pública |
| Miniatura pública | Mesma URL e política; sem novo objeto |
| Rascunho/oculto/arquivado/excesso de foto | Negado no caminho público ao vivo; owner autenticado mantém verificação de sessão e private,no-store |
| Preview privado | Sem cache público; dedupe de promessas em voo por provider/token, blob revogado |
| Import temp/ZIP/IA privada | Namespaces e rotas existentes, nunca entram no cache público; não mudar expiração atual |
| Erros, upload, 206, Range, Authorization, Cookie, no-cache/no-store/refresh | Não admitir no cache. Falhas de cache voltam ao vivo; SQL/R2 falham sem autorização implícita |

Chave interna: cache namespace katalu-public-media-v1; Request GET com origin atual + /api/media?key=<chave normalizada com UUID loja>&__public_cache=v1. Apenas a chave validada; cabeçalhos de credencial, query arbitrária, cookies e conteúdo de outras lojas não são parte de um cache compartilhado. Host separado (incluindo legacy); aliases de query não fragmentam. Na rota legacy, credenciais são deliberadamente descartadas antes de consultar a mídia pública, como na base.
Janela absoluta de 30.000 ms inicia antes da autorização, não após GET R2. Deadline interno é verificado no hit, nunca renovado; resposta expirada mesmo se cache local devolver stale é descartada. Miss que demora além do prazo não é cacheado/servido como público cacheável; erro 503 nesse caso. Browser usa private,max-age=segundos restantes,must-revalidate, Date/Expires, Vary Authorization,Cookie; Cloudflare-CDN-Cache-Control e CDN-Cache-Control no-store para não adicionar outro cache público. Cache API interna usa public,max-age restante. Não existe stale-while-revalidate/stale-if-error. Explicit refresh ignora cache. A revogação de uma autorização positiva se efetiva na próxima leitura após prazo; sem purge global instantâneo nesta etapa. O limite de 30 s é de admissão de novas respostas/reutilização sob semântica HTTP, não apaga bytes já baixados, exibidos ou em trânsito. Auditor deve aprovar essa exposição residual, em particular suspensão, despublicação, revogação comercial, mudança de cap e exclusão.
Cache API local a cada região/colo: primeira requisição por chave e região consulta banco/R2; hits posteriores na mesma região não. Cold burst pode repetir miss concorrente (não usar promessas globais entre requests Workers). Sem garantia de hit em outra região. Rollback flag false deixa de consultar o cache da borda; browsers ainda podem manter o prazo restante. No Worker, cache.match ainda conta uma invocação, não confundir com CDN que entrega sem executar script; browser cache pode evitar invocações, não medido em tráfego real. Nenhuma nova cobrança habilitada.
Referências técnicas consultadas: https://developers.cloudflare.com/workers/reference/how-the-cache-works/ ; https://developers.cloudflare.com/workers/runtime-apis/cache/ ; https://developers.cloudflare.com/cache/interaction-cloudflare-products/r2/ ; https://developers.cloudflare.com/r2/buckets/public-buckets/ .

## E. Segurança e paridade
- Nova RPC não é concedida a anon/authenticated. SECURITY DEFINER com search_path vazio e tabelas qualificadas. Nenhuma RLS desativada, nenhuma credencial no frontend, nenhuma permissão R2 ampliada. A autorização não depende da posse de URL.
- Teste sandbox em PG17.12 comparou a função atual de produção (extraída de 20261212211959 e instalada só dentro da transação revertida) com a nova: imagem pública, foto excedente/variação, URL codificada e legacy, tentativa entre tenants, chave privada inválida, rascunho, substituição, ocultação/categoria, troca de layout, suspensão, exclusão, despublicação e ACL. PASS. Sandbox possuía schema antigo (sem archived_at e normalizador de temas diferente); não afirmar que esse teste comprovou o arquivamento ou todos os banners V2 na versão final. Teste PG17 completo da branch tem fixtures canônicas, arquivamento, expiração de concessão e projeção com limite reduzido; ver status CI.
- Limites comerciais não modificados; os caps globais atuais continuam definidos na função rights, não nesta migração. Teste de redução usa projeção de cap 1; redução real de plano/rights e simultaneidade transacional exigem validação adicional.
- Cache testou deadline, duas regiões simuladas, credenciais e cookies ignorando cache, tenant/host/versionamento, cache indisponível, erro/ausência R2, tamanho desconhecido, conteúdo parcial, resposta com cookie, no-cache e 50 hits concorrentes.
- Semgrep detectou **eva.worker-public-cache** na linha 44 do novo módulo. O gate de segurança falhou na primeira rodada. Não marcar como falso positivo nem alterar a política de CI para contornar o alerta; requer análise e aceitação explícita do prazo de exposição pelo auditor, ou alteração arquitetural e novos testes. O registro de SECURITY DEFINER representa revisão do executor, não aprovação independente.
- Nenhuma alteração em pagamentos, planos, login, autorização de marketplace ou RLS. Não foi feito teste físico R2/Worker de produção. Risco de janela residual e custo de manutenção de GIN nas importações são bloqueios de GO até validados.

## F. Evidências e medições
### Microbenchmark de lookup (PG17.12 sandbox, tabelas temporárias, dados sintéticos)
Comando: docs/performance/mission01-media-index-benchmark.pg17.sql; EXPLAIN (ANALYZE,BUFFERS,FORMAT JSON). 4 fotos de galeria + 2 variantes por produto, 5% ocultos; demais lojas têm 100 produtos. Compara enumeração de referências e probe indexado, sem reconstrução de direitos/rank, sem rede. Execução de cada cenário após ANALYZE, não média de várias amostras.

| Lojas | Produtos loja-alvo | Total | Cenário | Antes ms | Depois ms | Buffers antes → depois | Índice |
|---:|---:|---:|---|---:|---:|---|---|
| 1 | 100 | 100 | hit | 8,464 | 0,062 | 10 → 4 | sim |
| 1 | 100 | 100 | miss | 8,369 | 0,055 | 12 → 5 | sim |
| 10 | 500 | 1.400 | hit | 3,070 | 0,061 | 36 → 5 | sim |
| 10 | 500 | 1.400 | miss | 40,968 | 0,062 | 498 → 7 | sim |
| 100 | 1.000 | 10.900 | hit | 86,376 | 1,492 | 102 → 5 | sim |
| 100 | 1.000 | 10.900 | miss | 81,363 | 1,230 | 105 → 7 | sim |
| 500 | 5.000 | 54.900 | hit | 434,816 | 2,139 | 497 → 6 | sim |
| 500 | 5.000 | 54.900 | miss | 406,464 | 1,314 | 500 → 8 | sim |

O primeiro protótipo (GIN com pending list/scan tenant) deu 29,662 ms no maior hit e 546 buffers. Foi rejeitado, ajustado e remedição acima. O maior cenário mostra redução de aproximadamente 99,51% (hit) e 99,68% (miss) no componente de lookup, não na aplicação inteira. Custo depende do número de produtos candidatos que realmente compartilham a mesma chave (caso extremo de imagem excessiva compartilhada ainda pode exigir muitos rank checks); o microbenchmark usa chaves únicas. Carga de escrita/importação, alto compartilhamento e latência integral permanecem gates.
### Tabela antes/depois solicitada
| Indicador | Antes | Depois | Redução | Método/limite |
|---|---|---|---|---|
| Consultas Supabase por imagem | 1 RPC anônima pesada (código base) | 0 no hit, 1 RPC indexada no miss | 100% no hit | inspeção + teste Node com backend mock |
| Consultas Supabase por página | Não medida | Não medida | ND | precisa trace HTTP completo mobile/desktop |
| Tempo médio de autorização integral | 292,65 ms produção histórica | Não medido | ND | pg_stat_statements base; tentativa de benchmark integral no sandbox atingiu 57014 (timeout) na preparação/execução; não misturar com microbenchmark |
| Latência P95 HTTP/RPC | ND | ND | ND | sem amostra real confiável |
| Operações R2 de imagem | 1 por GET anônimo (código base) | 0 no hit, 1 no miss | 100% no hit | mock: 100 leituras repetidas, 1 R2 e 1 autorização; domínio próprio pode manter leitura metadata de rota |
| Requisições Worker | 1 por GET | 1 por GET no Cache API | 0% na borda; browser ND | arquitetura; não houve tráfego real |
| CPU Worker | ND | ND | ND | necessita analytics no Worker isolado |
| Cache hit ratio | sem cache reutilizável (base) | 99/100 em simulação de chave única, região quente | 99 pontos percentuais no cenário | teste Node; não é métrica real multi-região |
| Bytes transferidos | ND | ND | ND | nenhum upload/recompressão de arquivo real; medir egress separado de transferência visitante |
| Tempo carregamento imagens | ND | ND | ND | fixture privada carregou em 367 ms (isolada, uma medição, sem baseline equivalente) |
| Consumo memória | ND | ND | ND | blobs deduplicados em voo; falta medir browser/Worker com carga |

### Testes, comandos e evidências verificáveis
- npm run check; npm test; npm run build; node --experimental-strip-types --test tests/mission01-media-cache.test.mjs tests/media-cache-policy.test.mjs tests/legacy-media-route.test.mjs; node tests/ui-eva-private-preview.cjs; node tests/ui-mission01-responsive-media.cjs; bash scripts/reconstrucao/pg-replay.sh --final (Docker PG17 sintético).
- Sandbox: docs/performance/mission01-media-parity.sandbox.sql (pré-requisito RPC anterior igual ao instalado, arquivo da migração 20261212211959); docs/performance/mission01-media-index-benchmark.pg17.sql; docs/performance/mission01-media-rpc-benchmark.sandbox.sql (tentativas de benchmark integral expiraram, não usar como prova positiva). Nenhum teste de carga em produção.
- CI do SHA d69897d: [Missão 01](https://github.com/novofacebookjeancarlos-lang/nova-katalu/actions/runs/49419128062) PASS: cache simulado 99% hit, 1 consulta/1 R2; Chromium preview uma requisição duplicada, lazy, logout revoga blob, modo anônimo sem header, zero chamadas externas; uma imagem correta por dispositivo em 390/768/1440/1920. [Screenshots sintéticos, artifact 16824095046](https://github.com/novofacebookjeancarlos-lang/nova-katalu/actions/runs/49419128062/artifacts/16824095046). Capturas de fixture, não auditoria visual integral de telas reais.
- [Architecture review](https://github.com/novofacebookjeancarlos-lang/nova-katalu/actions/runs/49419127836) PASS; [operations](https://github.com/novofacebookjeancarlos-lang/nova-katalu/actions/runs/49419127832) PASS; [security](https://github.com/novofacebookjeancarlos-lang/nova-katalu/actions/runs/49419127953) FAIL por política public cache; [checkout](https://github.com/novofacebookjeancarlos-lang/nova-katalu/actions/runs/49419128837) PASS e [grade/replay PG17](https://github.com/novofacebookjeancarlos-lang/nova-katalu/actions/runs/49419128041) PASS, confirmados após a coleta inicial. Total: cinco workflows aprovados, um reprovado (security). Os resultados são do SHA de código d69897d; os commits posteriores desta entrega atualizam somente o relatório. Resultados por SHA devem ser conferidos no PR.
- Visual-authority-gate.yml é workflow_dispatch no repositório, não disparado automaticamente; precisa executar/comparar antes do GO. Não foi feita captura real de todas as telas com produtos de cliente nem aprovada qualidade visual independente. Não afirmar missão concluída.

## G. Implantação, rollback e critérios do auditor
1. Auditor revisa a equivalência da função instalada, o caso de URL compartilhada/excedente em muitos produtos, ACL e DDL, custos de GIN fastupdate=off no importador. Verifica sincronização de efeitos de direitos, layout e revogação, incluindo corrida de atualização. Revisar todos consumidores externos e compatibilidade dos layouts.
2. Reproduzir scripts em PG17 disposable; testar benchmark de RPC integral com amostras/p95, análise de EXPLAIN, baseline antes/depois e carga de escrita 100/500/1000/5000 (5000 somente sintético). Verificar checks no SHA final; não rodar fixtures no banco oficial.
3. Worker e R2 reais em ambiente dedicado, com flag true e objetos sintéticos; confirmar cache API por colo, max-age real, ausência de conteúdo privado no cache, ref antiga, expiração, R2/Supabase indisponíveis, testes simultâneos, revogações e dois layouts. Capturar screenshots/trace, CPU, bytes, memória, taxa de acerto e chamadas por página. Validar comportamento de Content-Length real, Custom Domain e legacy. Auditor decide se janela de 30 s é aceitável ou exige purge/arquitetura alternativa. Nenhum serviço pago obrigatório.
4. Somente após GO explícito e aprovação do proprietário: migração aditiva no banco oficial, em janela controlada. CREATE INDEX não concorrente tem lock_timeout de 5 s; medir impacto, planejar CREATE INDEX CONCURRENTLY em sessão separada se necessário (não executar dentro de migration transaction). Não trocar schema em produção sem revisão. Deploy com flag desligada, confirmar health e funções. Habilitar flag em piloto autorizado após teste real, monitorar latência, errors, operações e revogação. Nenhum objeto existente precisa migrar/reimportar.
5. Rollback: remover/false flag; caminho legado retoma, caches internos deixam de ser consultados e cache navegador expira no prazo restante (até 30 s). Não remover dados/imagens. Manter índices aditivos se inofensivos; eventual remoção revisada da RPC paralela, índices e helpers, nessa ordem, só após confirmar ausência de consumidores. Não mexer na função antiga. Sem merge/deploy realizado.
6. Riscos abertos: alerta de segurança obrigatório, P95/RPC integral/HTTP real não medidos, cache em Worker real e multi-região não demonstrados, compartilhamento extremo, carga escrita, visual gate integral, revisão independente. **NO-GO de publicação nesta entrega**, não por falha de implementação específica presumida, mas por gates ainda não satisfeitos. Não iniciar Missão 02.

---

# Resposta à auditoria independente — Missão 01-B (14/12/2026)

**NO-GO. PR #304 continua em rascunho.** Esta seção prevalece sobre a arquitetura de cache e o estado de CI da Missão 01 acima, que ficam preservados como histórico. Base auditada: b69c58bdfa537522c60afb9490818c1f70f35981. Candidato de código/testes observado: 055891f3586da17837289a4a828eeee3effcb03f. O HEAD do PR identifica o SHA definitivo, inclusive commits documentais. Nenhuma publicação, merge, DDL de produção, serviço pago, alteração da Katálu antiga ou avanço para Missão 02.

## P01 — Separação de autorização e cache
- Problema: uma flag condicionava duas funcionalidades e um rollback retornava à RPC cara.
- Correção: src/features/commerce/public-media-runtime.server.ts:3–19 e media-service.server.ts:28–62. KATALU_PUBLIC_MEDIA_INDEXED_ENABLED é independente. No #304 não há implementação de cache público, mesmo se a flag de cache for solicitada; diagnóstico explícito. A experiência completa foi preservada no PR #305, branch performance/01-media-cache-experiment, e não será integrada sem autorização.
- Matriz #304: 0/0 legado; 1/0 indexado sem cache; 1/1 indexado sem cache + PUBLIC_CACHE_AWAITING_AUDIT; 0/1 legado seguro + CACHE_REQUIRES_INDEXED. Matriz experimental #305: 0/0 legado; 1/0 indexado sem cache; 1/1 cache + indexado; 0/1 legado seguro + diagnóstico. A segunda flag nunca constitui aprovação de segurança.
- Commits bcba169, 5a37fbf, e46ac5a, e1c32d7; experimental cd29525, 0a97e01. Testes de combinações e seleção da RPC passaram no job de mídia do run 49422301130. Experimento mock aprovado no SHA df056ffddfb9a0b241db8e3bf5735a0a392530b1, run 49422176029. Limitação: rebase e revisão específica antes de qualquer integração do #305.

## P02 — Compatibilidade
- Problema: conversão da requisição legada descartava headers de revalidação.
- Correção: src/features/security-foundation/legacy-media-route.ts:4–28; allowlist Cache-Control, Pragma, Range, If-None-Match, If-Modified-Since, If-Match, If-Unmodified-Since, If-Range. Não encaminha Authorization, Cookie nem outros segredos. HEAD revalida ao vivo e não devolve corpo. GET condicional/Range segue autorização atual e contrato existente de resposta integral, sem prometer 206/304.
- Commits 58f65bd, e1c32d7; experimental 5ea7cfad, 6e01f11, df056ffd. Testes de rota + política e integração experimental rota/cache, incluindo bypass no-cache/no-store/max-age=0, condição, Range e HEAD: runs 49422301130 e 49422176029. Corrigida fixture de teste que reutilizava Response consumida. HTTP Cloudflare real ainda não verificado.

## P03 — Revogação e segurança
- Problema: a janela residual positiva de 30 s era incompatível com aprovação ainda inexistente. Regra eva.worker-public-cache detectou risco real.
- Correção: cache e armazenamento de autorização retirados do #304 (e46ac5a, 5a37fbf); autorização pública ao vivo com private,no-store. O índice continua transacional nas tabelas originais, sem projeção assíncrona de permissões. Não se enfraqueceu Semgrep/RLS/ACL. Segurança passou nos runs 49421630002, 49422301215, 49422742452.
- Experimento separado: tests/mission01-media-cache.test.mjs no #305, commits 7f489db e df056ffd; mocks de revogação após autorização positiva, nunca publicado negado, bypass, deadline antes da consulta, escrita atrasada, mudança de relógio, regiões distintas, falhas SQL/R2 e rollback com entrada existente. O teste reproduz exposição residual, não a elimina. Bytes previamente baixados não são revogáveis. Nenhum uso de cache público aprovado; o experimento não é evidência física multi-região.
- Autoridade ao vivo: paridade SQL, acesso negado entre lojas, visibilidade, categoria/layout, expiração de concessão, cap de fotos, exclusão, despublicação e suspensão. Arquivamento agora parte de visível e permitido, usa merchant_archive_product e verifica negação pelas duas RPCs (e277b5b). Redução comercial real e concorrência de todos os tipos de revogação não foram validadas em Cloudflare; permanece bloqueio para o #305. Alternativa econômica imediata: índice sem cache. Alternativa futura: CDN de objetos exclusivamente públicos, versionados e com revogação/purge comprovados, nunca bucket privado aberto nem cópia indiscriminada. Revalidação ao vivo continua necessária quando não há garantia de revogação distribuída.

## P04 — Benchmark integral comprovado (PG17 descartável)
- Problema: timeout misturava preparação com medição e microbenchmark não mede autorização integral.
- Correção: docs/performance/mission01-full-rpc-benchmark.pg17.sql:1–180 (3e2c160); replay canônico em Docker isolado. Preparação, aquecimento, medição, EXPLAIN, resultados e rollback separados. 100/500/1.000/5.000 produtos, 20 amostras pareadas por cenário/função, ordem alternada; RPC real como service_role. Concessão/limite sintético de preparação somente no clone, função canônica restaurada antes da medição; nada no banco real. 68 linhas agregadas, 1.360 chamadas medidas. Todos os dados de média, mediana, P95, máximo, buffers e planos JSON estão no log e artefato. O job posteriormente falhou em etapa independente de importação; os resultados da RPC foram emitidos antes disso.
- Evidência: https://github.com/novofacebookjeancarlos-lang/nova-katalu/actions/runs/49421629942/job/152123272819 ; https://github.com/novofacebookjeancarlos-lang/nova-katalu/actions/runs/49421629942/artifacts/16824602221 .

| Produtos | P95 foto produto antes (ms) | P95 depois (ms) |
|---:|---:|---:|
|100|10,919|0,793|
|500|45,983|0,941|
|1.000|107,336|1,055|
|5.000|667,868|1,185|

| Cenário 5.000 | P95 anterior (ms) | P95 indexado (ms) |
|---|---:|---:|
| Foto produto |667,868|1,185|
| Foto variação |678,535|1,206|
| Categoria |673,241|0,488|
| Ausente |665,495|0,718|
| Acima do cap |650,247|1,142|
| Logo |0,336|0,189|
| Banner |0,362|0,203|
| Suspensa |0,045|0,015|
| Sem acesso |0,403|0,287|
| Compartilhada |0,866|2,581|

Foto de produto: redução 99,82% no P95 de 5.000 e buffers 405.403→103. O caso muito compartilhado regride 1,715 ms: caminho anterior termina cedo, enquanto o índice produz múltiplos candidatos/deduplicação. Não prometer ganho universal. Não confundir resultados SQL com latência HTTP/produção. Suspensão/sem acesso medidos no maior cenário. O teste integral não é benchmark de 500 lojas ativas na rede.

## P05 — Custo de gravação (gate em aberto até resultados)
- Problema: fastupdate=off pode aumentar amplificação de escrita.
- Correção: docs/performance/mission01-import-benchmark.pg17.sql:1–151 (00a832e, 2164c5a, bf18fb9), scripts/reconstrucao/pg-replay.sh (257fcd0, 055891f), docs/performance/mission01-concurrent-fixture.pg17.sql e mission01-concurrency.pg17.sh:1–106 (a16c6e3, 7d587a7). Baseline sem novos índices, GIN on, GIN off; importação canônica commercial_import_catalog_atomic de 100 produtos por lote com authenticated, checkpoints 100/500/1.000/5.000, EXPLAIN ANALYZE BUFFERS WAL JSON, ms total/por produto, tamanho de índices, contador e fotos. Mutações SQL de galeria/variação/visibilidade/arquivamento e RPC de exclusão em lote service_role com sessão sintética; locks e CPU do container (inclui preparação/rollback, não CPU pura de cada query) quando cgroup disponível. Clones separados executam leitores enquanto importador real mantém transação aberta e antes/depois do commit de arquivamento. Escrita direta das mutações no benchmark não é prova de permissão do lojista.
- Primeira tentativa falhou COMMERCIAL_PRODUCT_MISSING: savepoint cria subtransaction xid diferente do txid_current exigido por commit_product_usage. Verificado por leitura da função canônica. Corrigido harness para uma transação superior independente por modo, sem alterar guard comercial. Nenhuma medição de escrita inventada.
- Runs 49422301130 (repetição de importação corrigida) e 49422742445 (mutações/CPU/locks/concorrência). Em andamento na coleta. Resultado P05 NÃO VERIFICADO; não selecionar fastupdate definitivo nem aceitar regressão significativa antes da evidência. Comparação B-tree para variantes/categorias e GIN para arrays sem tabela duplicada permanece alternativa adotada; tabela de projeção com triggers adicionaria escrita e sincronização e não foi medida.
- Plano DDL futuro, somente após aprovação: inventariar tamanho/duplicidade e dependências; medir lock_timeout e duração no clone; avaliar CREATE INDEX CONCURRENTLY separado de transação da migração para os grandes índices, verificando indisvalid/indisready, falhas e índices inválidos. Usar sequência de índices/RPC/flag separada com monitoramento de locks, WAL, CPU e latência; se a ferramenta de migração envolver transação, não executar CONCURRENTLY nela. Exige plano versionado aprovado; nenhuma DDL executada em produção.

## P06 — Cloudflare/R2 reais: acesso faltante
Não há acesso verificado a Worker isolado da Nova Katáluu, endpoint de homologação, bucket R2 sintético/binding/credencial restrita, analytics desse Worker/R2 ou host customizado/legacy de homologação. O workflow de diagnóstico disponível referencia ambiente de produção; não o usei para gerar carga. Não usar credenciais de produção ou imagens de clientes. Não contratar serviço adicional.
- P50/P95 HTTP, TTFB, CPU Worker, invocações reais, operações R2, cache HIT/MISS físico, chamadas Supabase, bytes, memória, Content-Length, concorrência fria/quente, imagem próxima a 5 MB e hosts reais: todos NÃO MEDIDOS. Mock e SQL não substituem este gate.
- Futuro ensaio autorizado: objeto sintético controlado, 1 B/150 KB/~5 MB, rotas anon/owner/legacy/domínio próprio em staging, frio/quente por região, revogação real, erros e concorrência; usar analytics e request IDs para reconciliar Worker, R2 e SQL. Cache API conta invocação do Worker mesmo no hit; CDN direta só após prova de revogação e isolamento.

### Projeção, não medição de consumo
Hipótese: 20 visitas/loja/dia, 2 páginas/visita, 12 requisições de imagem/página, 30 dias; 1 RPC e 1 leitura de objeto por requisição de imagem sem cache. Uma invocação adicional por página é hipótese simplificada; APIs, admin, bots, custom-domain metadata e retries excluídos. 200 produtos × 3 imagens × 150 KB por loja. RPC resposta 0,5–2 KB estimados, sem outros egresses.

| Métrica | 100 lojas | 500 lojas |
|---|---:|---:|
| Requisições mídia/dia |48.000|240.000|
| Páginas/dia |4.000|20.000|
| Worker/dia, cenário simplificado |52.000|260.000|
| Leituras R2 e RPCs/mês, cada |1,44 milhão|7,2 milhões|
| Armazenamento de imagens |9 GB|45 GB|
| Egress estimado resposta RPC/mês |0,72–2,88 GB|3,6–14,4 GB|

Franquias públicas consultadas: Workers Free 100 mil req/dia, R2 Standard 10 GB-mês, 1 milhão Class A e 10 milhões Class B/mês; Supabase Free 5 GB egress uncached + 5 GB cached, banco 500 MB. Fontes: https://developers.cloudflare.com/workers/platform/limits/ ; https://developers.cloudflare.com/r2/pricing/ ; https://supabase.com/pricing . Não se garante permanência no free, especialmente 500 lojas. Um hipotético hit de 90% reduziria RPC/leitura R2 de imagem a 144 mil/720 mil por mês, mas não a invocação do Worker, e NÃO é parte aprovada do #304.

## P07 — Auditoria visual e transição de arquivamento
- Problema: cobertura inicial com mocks reduzidos, fila cancelada podia ficar pendente, identidade do blob precisava escopo do provider, gate visual não disparava automaticamente.
- Correção: src/features/security-foundation/private-preview-pool.ts:1–70 (d3561a7), private-preview.tsx:6–79 (1aa3e42), testes de fila 5f37e3a; fixtures/teste de lifecycle e2d8471, 9547380, b160575. Arquivamento e277b5b. Workflow visual PR e2c1141a mantém checks.
- Evidência job media 152125610073, run 49422301130: uma requisição para duplicata simultânea, lazy/scroll, revogação de URL no logout, troca de conta/loja, fallback para imagem ausente, fixture PNG 120×80, latência artificial 180 ms, seis requisições iniciadas/seis canceladas na fila; zero object URLs ativas ao final. LCP 744 ms mobile e 484 ms desktop, CLS 0 em ambos, somente fixture. Banner correto em 390/768/1440/1920. Screenshots e dois traces: https://github.com/novofacebookjeancarlos-lang/nova-katalu/actions/runs/49422301130/artifacts/16824138657 .
- Gate integral executado, NÃO aprovado: run 49422301190 (marketplace nas quatro larguras passou; jornada forms parou em tests/ui-forms.cjs:258, aguardando texto de onboarding antigo "Escolha como quer vender."). Artefato parcial 16822554284. Run 49422742514 também falhou na jornada completa. O fluxo atual é seleção vitalícia e aprovação manual; não alterar produto/comercial para satisfazer fixture antiga. Não afirmar que todas as 12 telas passaram. Falta harmonizar fixture ao contrato vigente e concluir o gate completo. Arquivamento ao vivo aprovado no replay antes do benchmark RPC; teste concorrente específico ainda pendente. Sem comparação visual real de produção.

## P08 — Gatilhos e CI exato
- Correção: .github/workflows/mission01-media.yml:3–18,56–80 (a77de6a, e2d8471) inclui migrations, serviço/runtime e rota legacy; .github/workflows/visual-authority-gate.yml:3–11 (e2c1141a) inclui PR e base correta sem retirar verificações. Sem supressão do scanner, sem baixar severidade.
- SHA de código 055891f3586da17837289a4a828eeee3effcb03f, consulta antes dos commits deste relatório:
| Workflow | Run | Resultado observado |
|---|---:|---|
| Segurança |49422742452|PASS|
| Arquitetura |49422742448|PASS|
| Checkout |49422742435|PASS|
| Operações isoladas |49422742497|PASS|
| Visual |49422742514|FAIL|
| Missão 01 |49422742445|media PASS; pg-benchmark em andamento|
| Grade/persistência |49422742473|em andamento|

Os resultados acima não são o CI do novo SHA documental. Conferir HEAD do PR e todos os checks desse SHA antes de decisão. Não há GO enquanto houver job incompleto/falha e P05/P06/P07 pendentes. Não repetir release nem merge automático.

## Implantação incremental e rollback (proposta, não executada)
1. Auditor aprova código, ACL/RLS, benchmark de escrita e plano de DDL; concluir staging Worker/R2, visual e CI do SHA definitivo. Flags desligadas.
2. Após autorização específica, criar índices aditivos em ordem segura e RPC paralela; verificar fingerprint/ACL e paridade. Sem remover autoridade antiga. Validar ambiente piloto isolado, ativar somente KATALU_PUBLIC_MEDIA_INDEXED_ENABLED, observar P95, erros, locks, WAL, R2 e limites. Expansão gradual só após aceite.
3. KATALU_PUBLIC_MEDIA_CACHE_ENABLED continua rejeitada no #304. #305 exclusivamente experimental, requer revisão e autorização independente, incluindo política de exposição residual e rollback.
4. Rollback do índice: desativar flag indexed para retornar à RPC original, sem DDL destrutiva, sem perda de produtos/fotos. Rollback do cache experimental: desligar cache mantendo indexed; entrada existente deixa de ser consultada, mas browser já servido pode reter bytes durante prazo residual. Nenhum cache desse experimento foi ativado. Reversão DDL só em plano separado após medir dependências. Não alterar permissões comerciais.

**Parecer do executor: NO-GO.** P01/P02 implementados e testados, P03 resolvido para a fase sem cache, P04 comprovado em SQL. P05, P06, P07 integral e P08 final permanecem gates. Evidências são verificáveis no GitHub, não certificação independente. A decisão pertence exclusivamente ao auditor.
