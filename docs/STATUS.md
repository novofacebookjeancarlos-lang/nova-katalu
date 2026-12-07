# STATUS — Nova Katáluu
Atualizado: 2026-12-07 — frente UI exclusiva.
Main de referência: `244e095c80be2b45c91a05569346df6230c018b2`.
PRs #169 e #171: integrados à main.
Migration `20261206233011_canonical_storefront_layouts`: presente no ledger do Supabase. Os 9 registros em `public.stores`: **0 draft geral, 0 published geral, 0 layouts não canônicos**. Momento exato de aplicação em relação ao merge #169 não confirmado pelo ledger sem timestamp de aplicação.
UI em andamento: PR exclusivo `ui/fundacao-css-unificada-20261207` para `src/ui/vitrina/layout.tsx`, `layout.css`, tokens centralizados e gate.
Diagnóstico: `docs/ui-css-diagnostico.md`; 70 arquivos CSS no repositório (inclui fixture).
CI: workflow `ui-css-evidence.yml` cria screenshots de fixture antes/depois em 375,768,1280, além de typecheck/build e gate; execução e resultado dependem de abertura de PR. Capturas autenticadas de todas as telas pendentes.
Não alterar banco, migrações, cobranças, credenciais, plataforma original nem flag de vendas.
Riscos: aliases/valores legados com consumidores, sem remoção até prova. CSS gate inicialmente incremental, não prova dívida zero.
Próximos passos: (1) CI e evidência no PR fundação, (2) inventário completo por arquivo e seletor, (3) PR isolado `/checkout` e financeiro.

## Revisão de autoridade única (antes do merge)
- A autoridade já existia: `docs/fundacao/eva/ui-css-authority.md`, `tests/design-system-authority.test.mjs`, `.github/workflows/visual-authority-gate.yml`.
- Desfeita a criação paralela de `docs/ui-css.md`, `ui-css-evidence.yml`, `layout.tsx` e `layout.css`; responsabilidades fundidas a `primitives.tsx/.css` e ao gate existente.
- Aliases sem prefixo e `--ref-*` removidos do token oficial depois de migrar consumidores CSS identificados; teste de regressão verifica todos os CSS em `src/`.
- Corrigido `margin-top + margin-top:0` de `.commercial-action-bar`; autoridade de espaçamento fica no `Panel`.
- 37 workflows originais: nenhum workflow histórico removido sem prova; sobreposições inventariadas na autoridade visual.
- Gate incremental de escala rodará em CI; dívida histórica ainda não está zerada. Screenhots em 375/768/1280 são capturas de interface renderizada com fixtures, não autenticação real de cliente.
- PRs #179 e #180 abertos; **sem merge, sem deploy** até checks e inspeção de evidências.

## PR #180 checkout/financeiro (dependente de #179)
- Componente ActionBar único via primitives; nomes amigáveis usam mapa canônico existente.
- CSS do grupo `commercial-ui`, `initial-checkout` e `pix-checkout` agora usa escala vt sem valores fora da escala, hex soltos ou !important; teste `ui-commercial-css-scale.test.mjs` impede regressão.
- Provas de tela renderizada e CI completo ainda devem ficar verdes e ser inspecionados. Nenhuma regra financeira mudou.

### Release da fundação #179 — evidência de produção
- Merge main: `2889b3fa6a75b052e396a74508e3c099ac10fa5e`.
- GitHub Actions release `47803852421`: `homologar/candidate=success` e `publicar=success`.
- Etapas do Worker: Wrangler deploy **success**, `/api/health` com SHA publicado **success**, conferência de flags financeiras **success**.
- A verificação financeira recorrente é independente do healthcheck e ainda pode falhar; **não** abrir quarantined jobs por este deploy.
- #180 é o próximo grupo visual, pendente de CI green/merge/healthcheck; #181 docs separado.

## Releases #179 e #180 — auditoria de publicação
- #179 merge `2889b3fa6a75b052e396a74508e3c099ac10fa5e`, release `47803852421`: Wrangler e `/api/health` aprovados.
- #180 merge `676cbd82ba439efb046f8e9b0b311b11d10c250c`, release `47806354085`: primeira tentativa falhou por divergência de SHA no health; reexecução do job aprovou Wrangler, saúde e conferência de bindings no mesmo SHA.
- #181: exclusivamente relatório de dependências e diagnóstico financeiro em leitura; sem mutações em faturamento, banco, chaves ou filas.

## PR #182 — catraca e codemod (ainda não publicado)
- Gate versionado `scripts/check-css-ratchet.mjs` compara TODOS os CSS contra `origin/main` por arquivo e total; orçamento exato em `docs/ui-css-budget.json` = 2.062 fora da escala, 37 ocorrências `!important` distribuídas em 25 linhas, 131 classes duplicadas e 69 folhas CSS.
- A cada redução o teto exato deve baixar no mesmo PR; aumento por arquivo ou aumento do total reprova. `scripts/ui-css-codemod.mjs` processa lotes com exceções justificadas. `scripts/ui-css-pixel-diff.py` compara screenshots 375/768/1280 com tolerância e registra diferença de altura.
- Matriz dos 37 workflows em docs/fundacao/eva/ci-workflows-consolidation.md. Nenhum removido sem paridade. PRs de lotes #183-187 em draft, ainda não integrados.

## Bloqueio do release #182 — correção de segurança de tooling (sem bypass)
- #182 foi integrado na `main` (SHA `fe658c951ecc644eef313aaa7e754732e5e626ad`), com quatro checks de PR verdes, **mas NÃO foi publicado**: release `47818494370` reprovou no scanner Semgrep obrigatório antes do deploy.
- Evidência em `semgrep/review.json`: três operações novas de escrita em scripts de UI (`check-css-ratchet.mjs` e `ui-css-codemod.mjs`) e parsing parcial da expressão de SHA base em workflow. Aprovações antigas de testes GoTrue/loopback permanecem válidas; não são a causa do bloqueio.
- Correção nesta branch: ferramentas de CSS ficam estritamente read-only, emitem orçamento JSON ou patch para revisão explícita, e o workflow recebe SHA base por `env`. Não há mudança de regras ou exceções do scanner.
- Não publicar a nova fundação sem homologação do scanner, deploy e `/api/health` no mesmo SHA. A produção anterior (#181) permanece a última publicação confirmada.

## Marketplaces M1 — 07/12/2026
- Proposta aditiva em PR independente da M0 #190: CHECKs de conexão/tentativa, identidade externa, vínculo e fila/inbox única, RLS/ACL. Workflow PG17 isolado com fixture e backup/rollback sintético; aprovação exige resultado do SHA e revisão independente. Nenhuma alteração no banco real; aguardar OK explícito antes de aplicar. M2 não iniciado. Ao integrar M0/M1, preservar ambas as entradas de STATUS.

## Marketplaces M2b — 07/12/2026
- M1 #191 integrada em e6095101b5ffcc491542ddde0d6665e9f892b7b3, migration instalada por autorização expressa do proprietário sem backup real; ledger 139/139, 2 conexões e 21 tentativas preservadas. Release oficial 47826694750: homologar/candidate e publicar aprovados; SHA e6095101b5ffcc491542ddde0d6665e9f892b7b3 no Worker, diagnóstico financeiro separado em andamento. M2 #192 atualizado com persistência por RPCs sobre marketplace_jobs, commerce_channels, orders, commerce_order_listings e commerce_apply_stock_operation, broker único de OAuth e composição sandbox fail-closed. Duas migrations M2 (RPCs/estoque e projeção) apenas em branch, sem aplicação real. Gates e ensaio concorrente PG17 pendentes. M3/M5 sem APIs inventadas, M4 ainda pendente. Financeiro #193 independente.
- Próximos passos: (1) validar replay/concorrência M2b em PG17 e revisar segurança/fluxo de token; (2) aplicar nova migration somente após aprovação específica e gates, antes do código dependente; (3) integrar cron/rotas quando existir adapter documentado e direitos canônicos. Nenhum canal homologado.

- M2b CI inicial 47828853382 reprovou em chamada SQL de reconciliação (qualificação indevida de variável event_key, sem alteração de dados reais); corrigida para stock_key inequívoca. Adicionados testes PG17 de projeção de estoque, margem, ACK fenced, supersessão de versão e cron inerte. Revalidar SHA final integralmente. #191 publicado, não ativar nenhum canal.

- Adicionada intenção de publicação e ACK transacional genéricos, sem tabela/rota nova; terceiro SQL M2 e teste de publicação fake antes do ciclo de pedidos. CI deste candidato ainda não verificado. Nenhuma migration M2 aplicada.

## M2 — correção obrigatória do gate de release
- Migrations M2 instaladas com autorização do proprietário, ledger 142/142, 14 RPCs restritos, 2 conexões/21 tentativas OAuth preservadas. PR #192 integrado em 12dff873a331b8df0d00bb2444805cdce9726983. Release 47832666057 reprovou somente na etapa final verify-results.mjs: contagem fixa 43 versus 44 cenários registrados. O teste integrado MARKETPLACE PG17 PASS, testes e matriz visual executados; Worker não publicado. Prova: https://github.com/novofacebookjeancarlos-lang/nova-katalu/actions/runs/47832666057/job/146675321294.
- Correção incrementa o mínimo exato de 43 para 44, exige correspondência de chaves e os dois testes obrigatórios do novo cenário, preserva todos os demais checks/recuperação. Não reexecutar migration nem alterar flags. Novo candidato precisa passar CI e release completo antes de declarar publicação. M3 ainda exige documentação OAuth integral e callback seguro; callback atual só aceita MP/ME, não registrar como ML funcional.

- Release 47846785815: novo bloqueio obrigatório Semgrep (eva.file-execution, scripts/reconstrucao/verify-results.mjs:34). Revisão existente vinculada a blob/linha antigos; não atualizar exceção por conta própria. Removida a capacidade de escrever arquivo do verificador, que passa a produzir JSON em stdout exclusivamente após todas as mesmas verificações. Workflow grava em caminho fixo do runner. Nenhuma regra de scanner, evidência, contagem, SQL ou runtime reduzida. Revalidar candidato.

- Callback: #197 reserva três endereços definitivos no host app, um único ingress que rejeita qualquer código/estado enquanto não houver adapter homologado. Ver docs/marketplaces/oauth-callback-addresses.md. Por decisão de execução, integrar #196 e #197 num único candidato para evitar duas publicações concorrentes e liberar os endereços mais cedo. Nenhuma credencial, flag, conta ou fluxo financeiro alterado. Confirmar CI do candidato conjunto e GET/HEAD no Worker antes de cadastrar; OAuth ainda não funcional.

- M5 draft #194: atualizado sobre M3 (#199), preservando release M2. Contratos de OAuth TikTok e Shopee, seleção de identidade TikTok e token individual Shopee isolados; assinatura e testes sintéticos anteriores preservados. Sem ligação ao runtime. Revisar docs/marketplaces/m5-oauth-preparation.md. Aprovações externas pendentes. Não publicar nem ativar.


## Continuidade M3–M6 — 07/12/2026 (auditoria de transferência)
- Base publicada: `ca6f2ada40c3706991a5e3dc10487cacd8207736`, release [47850255073](https://github.com/novofacebookjeancarlos-lang/nova-katalu/actions/runs/47850255073): candidate e publicar success. Cloudflare painel de deployments: versão ativa df52d790, 100% do tráfego, criada 15:23:30 UTC. Não confundir o ID do Worker com SHA Git.
- M1 #191 e M2 #192 já integradas. Consulta SQL agregada agora: 142 migrations, 2 conexões, 21 tentativas OAuth, 0 marketplace_jobs e 0 commerce_order_listings. Migrations 20261207123000, 20261207140000, 20261207140100, 20261207140200 presentes. Não reaplicar. Restore de backup real e smoke autenticado MP/ME não comprovados; dispensas anteriores constam no #191, não se estendem a futuras migrations. M0 #190 continua aberto.
- M2: prova histórica [47830828157/job/146668942727](https://github.com/novofacebookjeancarlos-lang/nova-katalu/actions/runs/47830828157/job/146668942727): 436 testes, MARKETPLACE PG17 PASS com adaptador falso, concorrência, idempotência, isolamento, 429 e ciclo de publicação/estoque. Não é homologação dos canais.
- #203 reúne #194/#199/#200/#201/#202. SHA de código revisado `57d6ad523d7be9b15f3cb664b750d6c2a0275810`: quatro workflows concluídos success, visual [47876085354](https://github.com/novofacebookjeancarlos-lang/nova-katalu/actions/runs/47876085354) ainda em execução na consulta. O commit de continuidade somente documental exige conferir o CI de seu SHA; não reaproveitar checks do anterior. M3 publicação de teste exige atestação de criação a zero, vendedor test_user e readback; não registrada. UP/famílias, edição, preço, cancelamento/devolução e admissão de notificações não finalizados. M4 consulta e preparação de produtos apenas, sem botões operacionais fictícios; falta inspeção humana das capturas 390/768/1440/1920 e fluxo autorizado. M5 contratos parciais; Shopee readback/detail/publicação e TikTok pedido completo/webhook oficial pendentes. M6 nenhum canal homologado. Não ativar flags ou operações reais.
- Fontes de handoff recuperadas na biblioteca: Kataluu-marketplaces-autorizacao-e-webhooks.md e Kataluu-marketplaces-schemas-complemento.json (documentação coletada 07/12). As páginas oficiais Mercado Livre de publicação, User Products, vendas e notificações não abriram integralmente nesta sessão; não implementar contratos por memória. A fórmula e ACK de webhook TikTok continuam sem confirmação primária. 
- Financeiro P0 separado no #193: diagnóstico natural [47850255073/job/146748121417](https://github.com/novofacebookjeancarlos-lang/nova-katalu/actions/runs/47850255073/job/146748121417) em 15:30 UTC confirmou billing_account, billing_wallet, durable_queue, incremental_scan OK e internal_http 200. Consulta atual: 5 IDENTITY_MISMATCH, 6 PAYMENT_RECONCILE em quarentena; 2 domain e 2 google_feed queued com zero tentativa. Cron saudável nessa observação não prova reparo dos pagamentos. Não reabrir filas, mudar flags ou disparar jobs. 
- Próximos três passos: (1) P0: correlacionar identidade dos 11 pagamentos somente leitura em PR financeiro separado, obter prova de vínculo e causa antes de qualquer reprocessamento; (2) #203: validar CI do SHA efetivo, inspecionar artefatos visuais, revisar propostas RPC e direitos comerciais, completar ações internas seguras e ensaio PG17 sem publicar; (3) recuperar contratos oficiais faltantes, completar adaptadores e executar M6 na ordem ML → TikTok → Shopee apenas em contas de teste autorizadas. Evidência por canal: identidade/scope, anúncio, pedido, estoque antes/depois, cancelamento/devolução, reconciliação, IDs sanitizados e logs; manter status NÃO HOMOLOGADO até ciclo real.
- Limitação desta sessão: acesso a GitHub via conector, checkout local não disponível (DNS do container não resolve github.com); não foi executada nova suíte local. Nenhum novo código operacional, deploy, migration ou alteração de produção nesta auditoria.


## Decisões — UX centrada no lojista (07/12/2026)
- Proprietário autorizou continuidade de marketplaces/UI e rejeitou CSS sobreposto e linguagem técnica. P1 financeiro homologado pelo proprietário; P2 backup adiado. Não tocar financeiro, DB, flags, credenciais ou Katálu original.
- UI-ACTION-01 / F5 / F8: merchant-guide.tsx expunha contagens técnicas e estado repetido (severidade média de usabilidade); merchant-workspace.tsx usava rótulos técnicos e botão sem feedback textual; navegação chamava Marketplaces. Escolha: Canais de venda, Em breve, instruções acionáveis, lista do que completar, estados vazio/consulta falhou, nenhuma promessa de anúncio aprovado. Reutilizar Vitrina (Panel, Stack, StatGrid, ActionButton); zero folhas CSS novas. Alternativa descartada: novo tema, CSS local de remendo ou tela que simula conexão. Reversão: revert deste commit.
- Gate visual existente reforçado, sem retirar passos/tolerâncias: executa também jornada completa UI em 390/768/1440/1920 e anexa capturas de canais/estados. Fixture de marketplace verifica tamanho, contraste indireto via axe, borda, espaçamento, texto e ausência de ação falsa. CI do novo SHA PENDENTE; não publicar antes de inspeção de imagens e contratos oficiais. Skills lidas: vitrina-design-system, frontend-design, ui-ux-pro-max, bencium-controlled-ux-designer (decisão delegada pelo dono), composition-patterns, react-best-practices, web-design-guidelines, verification-before-completion.


## Decisões — gate visual ampliado (07/12/2026)
- #203 run 47885046032 e #183 run 47885217413 falharam na primeira asserção de login do check:ui histórico: esperado rgb(243,245,249), efetivo rgb(245,247,251). Causa comum: teste anterior à paleta Vitrina, que em main ca6f2ada já usa --vt-canvas:#f5f7fb e access.css usa var(--vt-canvas). Todos os passos anteriores de geometria/pixel diff completaram. Corrigir a asserção para resolver o token no DOM e exigir cor opaca, não restaurar CSS aposentado; sem remover asserções de contraste, tipografia, geometria ou jornada. Testes históricos de onboarding/checkout ainda podem conter contratos substituídos; revisar com evidências, sem pular testes.
- Adicionar execução focada de marketplace no script visual atual, reutilizando o fixture canônico de loja paga (não o contrato legado de planos) e o checkMarketplaceWorkspace existente, 390/768/1440/1920, antes das capturas mais caras. Modo explícito adicional; execução normal e baseline não alterados, check:ui completo continua obrigatório. Evidências anexadas pelo mesmo workflow. Alternativa descartada: novo workflow, duplicar fixture, retirar o teste completo ou publicar com falha. Reversão: revert do commit. Novo SHA não validado; nenhuma alteração no runtime, produção, banco ou financeiro.


## Correções comprovadas de UX no gate ampliado — 07/12/2026
- #203 run 47887951493/job 146870057929: jornada marketplace 390px passou; 768px falhou ao verificar foco no botão após Escape. Artifact 16090899649 baixado, quatro PNGs 390/768; revisão visual da tela confirma composição e mensagens, mas botão Atualizar espremido no cabeçalho. UI-ACTION-01/F5/F8, severidade média: não inferir causa exclusiva do foco a partir de uma falha. Capturar explicitamente o elemento acionador no evento, fornecê-lo ao WorkspaceDrawer opcionalmente, recuperar foco após fechamento sem deslocar a página; manter fallback antigo para outros consumidores. Teste exige foco real com espera do ciclo do Radix, sem force ou retirar asserção. Mover Atualizar para Cluster existente com largura intrínseca e testar geometria. Nenhum CSS novo.
- #183 run 47887845935 mostrou sobreposição real da colagem da landing (artifact 16092500179, forms/landing-390.png). Mesma correção de experiência e teste do #183 incorporada ao candidato, sem alterações de paleta/contratos, contenção da imagem decorativa. Alternativa rejeitada: ignorar timeout ou desativar testes. Reversão: revert deste commit. Todos os grupos de CI e revisão visual do SHA novo continuam necessários; não ativar canais ou publicar enquanto falha. Dados de teste exclusivamente; nenhuma alteração financeira, DB ou flags.


## Diagnóstico de suíte histórica e atualização do contrato de teste (07/12/2026)
- #183 run 47890831930 e #203 run 47890961125: colagem/clique corrigidos, 132 comparações aprovadas; jornada ampliada falhou em Ver comparativo completo, ação retirada da landing pela reconstrução comercial anterior. #203 MARKETPLACE_UI 390/768/1440/1920 OK. Inspeção de código confirmou contratos antigos de plano, onboarding e Pix na mesma suíte (ui-forms.cjs), incompatíveis com src/components/merchant.tsx, landing/commercial.tsx e commercial-ui/initial-checkout.tsx atuais. Não alterar preço, fluxo de cobrança, flags, direitos, runtime financeiro nem produção para satisfazer teste histórico.
- Atualizar fixtures de UI para /api/commercial e projeção financeira canônica, com dados exclusivamente fictícios, identidade da operação, quote/accept/pay/recover, QR sem ativação, observação de confirmação injetada antes de direitos, bloqueio de operação antiga. Comparativo/FAQ usam cards e perguntas vigentes; cadastro único, bloqueio até contratação, prévia/layout e persistência verificadas no painel pago; navegação por grupos atuais. Preservar testes de produto, estoque, compras, integrações, configuração, vitrine pública, axe, geometria, fotos, zoom, sacola e campos numéricos. Link de vitrine confirma URL/host atuais; contrato de abrir em nova aba não está presente na implementação reconstruída e deve ser decidido separadamente, não fingir que foi preservado.
- Mover a jornada completa para antes das capturas caras no mesmo workflow (fail-fast), sem retirar qualquer etapa ou tolerância; acrescentar paths dos arquivos de teste. Revisão e CI do novo SHA obrigatórios. Alternativa rejeitada: restaurar checkout/layout/fluxos antigos, desativar teste, alterar autorização financeira, permitir merge com falha. Reversão: revert do commit. Não houve execução local: container sem acesso DNS ao GitHub, CI é a prova de execução.

- #203 mantém a execução focada de canais antes da jornada ampla, e mantém a chamada do fixture marketplace dentro da jornada completa. A mesma atualização de contratos históricos do #183 foi aplicada por igualdade exata do arquivo anterior, preservando o único delta marketplace. Sem alteração runtime.


## Decisões — M5 descoberta de pedidos limitada (07/12/2026)
- ARQ-03/04, SEG-02/07: leitores de página existentes detectavam somente cursor imediatamente repetido e pedidos duplicados dentro da página. Nova coleta única reutiliza request builders e decoders existentes de Shopee/TikTok; deduplica/recusa IDs entre páginas, recusa ciclos não adjacentes, limita 20 páginas/1000 pedidos por janela, só devolve resultado completo, não avança cursor ou grava pedidos. Limites internos conservadores, não limites do fornecedor; lote acima do teto exige janela menor, sem progresso parcial. Transportes injetados, sandbox e identidade verificados pelos builders já existentes. Nenhuma nova rota, tabela, escopo, contrato remoto, registry ou integração de produção.
- Fontes oficiais tentadas novamente: https://partner.tiktokshop.com/docv2/page/get-authorized-shops-202309 e /authorization-overview-202407 retornam shell JS; https://open.shopee.com/developer-guide/20 e https://developers.mercadolivre.com.br/pt_br/realizacao-de-testes/autenticacao-e-autorizacao inacessíveis. Não inferir contratos ausentes nem registrar chamada nova. Base: contratos já existentes no #203, fixtures e coleta anterior parcial. Este lote melhora segurança da composição, não comprova o contrato Shopee nem homologação.
- Alternativa rejeitada: retornar lotes parciais, aceitar ciclos/duplicação ou conectar endpoints diretamente no painel. Reversão: revert do PR de preparação. Testes novos de sucesso, limite, ciclo, duplicação, falha, escopo, PII ausente e duas páginas por adaptador; CI e execução ainda pendentes. Nenhum efeito de produção.

- #209: CI 47886791187 no SHA ca615916 aprovou 497/497 testes, inclusive os cinco de paginação; TypeScript/build/PG17 verdes. Reintegrar somente mudanças do ancestral #203, preservar blobs do coletor e testes. Nenhuma ativação. Novo SHA exige CI próprio. Reversão: revert da integração da branch.

- #209 incorpora revisão de foco, Atualizar e contenção de colagem do #203. Blobs de paginação e testes preservados. CI anterior 47890085719 verde; novo SHA deve ser validado. Sem publicação, operação externa ou mudança de flag.

- #209: sincronizado com as correções da jornada atual e estoque inicial vazio; lote preservado. CI no novo SHA obrigatório.
