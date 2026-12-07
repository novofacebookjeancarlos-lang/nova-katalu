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


## Continuidade verificada — 07/12/2026 (auditoria somente leitura)
- Main e último release confirmado: `ca6f2ada40c3706991a5e3dc10487cacd8207736`; [run 47850255073](https://github.com/novofacebookjeancarlos-lang/nova-katalu/actions/runs/47850255073), candidate e publicar success, scanner obrigatório, PG17, prova de schema (142 versões), deploy e health aprovados; diagnóstico financeiro success. Outros jobs de homologação independent-security/joint-preview marcados skipped pelo workflow existente, não alterado nesta auditoria. Acesso HTTP direto desta sessão indisponível; não confundir log do release com novo smoke.
- Supabase oficial ACTIVE_HEALTHY, PG17.12, ledger 142. M1 `20261207123000` e M2 `20261207140000`, `20261207140100`, `20261207140200` instaladas; 1 conexão MP + 1 ME, 8 tentativas MP + 13 ME; marketplace_jobs/listings vazias. M1 #191 e M2 #192 integradas/publicadas antes desta sessão. A entrada histórica registra M1 aplicada sem backup real por autorização anterior; não comprova a condição de restore real do novo prompt. Não reaplicar.
- M0 #190 aberto, SHA 721593c4acac9a1cf04230838d4cdeeea3a2f4f9, arquitetura 47832830068 success; pesquisa PARCIAL. M3 #199/#201/#202, M4 #200 e M5 #194 em draft. #203 consolida estes candidatos; SHA 69ff3c9c5d56d9fc5785e96a1d02251254acd3df, 4 workflows success, visual 47877634569 em execução na consulta. Não ativar registro, OAuth, webhooks ou canais. Nenhuma homologação M6. Documentação oficial ML/Shopee não abriu nesta sessão, TikTok retornou apenas shell React; contratos integrais/schemas oficiais fornecidos pelo proprietário devem ser conferidos antes de admitir os protocolos, especialmente Shopee (fonte secundária mencionada no documento do #203). Revisão humana e independente ainda não comprovada.
- #179/#180/#181 já integrados; não repetir. Lotes CSS #183–188 continuam abertos; revisar evidência visual, orçamento cumulativo e conflitos antes de qualquer merge/publicação. Não alterar produção nesta frente.
- P0: `billing_private.accounts.production_sales_approved=true` (1 conta production), divergente do prompt de continuidade; não alterado. 5 jobs payment done, 5 IDENTITY_MISMATCH, 6 PAYMENT_RECONCILE, 2 domain e 2 google_feed queued (zero tentativa). Nos 11 em quarentena, 11/11 account_id coincidem, 0/11 têm binding por payment_id/ambiente em commercial_private.operation_payment_bindings, 0/11 observações em billing_private.observations; não prova campo remoto divergente nem origem real/teste. [Diagnóstico cron](https://github.com/novofacebookjeancarlos-lang/nova-katalu/actions/runs/47850255073/job/146748121417) 15:30 UTC: conta, carteira, fila e scan OK, HTTP 200; primeiro pagamento de homologação ainda pendente segundo log. Evidência registrada em #193 e #203. Não liberar, reprocessar ou alterar flags.
- Nenhuma migration, secret, cobrança, merge ou deploy realizado nesta sessão; este checkpoint é docs em branch isolada para não reiniciar CI do candidato #203.
- Próximos três passos: (1) conferir resultado visual do SHA #203 e revisão independente; conferir contratos oficiais integrais e lacunas antes de implementar/registrar adaptadores; (2) separar diagnóstico P0 (#193): obter snapshots Asaas sanitizados, localizar divergências por pagamento e obter decisão explícita sobre flag/vendas e homologação real; (3) revisar sequencialmente #183–188, evidência e budget, integrar somente gates aprovados e autorização; completar OAuth/direitos e M6 sandbox quando as dependências externas estiverem satisfeitas.

- Atualização após conclusão do CI: #203 no SHA `69ff3c9c5d56d9fc5785e96a1d02251254acd3df` tem 5/5 workflows success, inclusive visual [47877634569](https://github.com/novofacebookjeancarlos-lang/nova-katalu/actions/runs/47877634569). A revisão humana/independente, documentação integral e homologação externa continuam pendentes. #183 SHA `4c2e5d6ab8da7628046ccfec92b62dddf245024f` tem 5/5 workflows success (visual 47821726424), mas mergeable=false; resolver conflito contra main e revalidar, sem reutilizar CI de SHA antigo. Não mergear ou publicar automaticamente.


## Continuidade verificada — ciclo P1–P9 (07/12/2026)

Baseline de produção: ca6f2ada40c3706991a5e3dc10487cacd8207736; release 47850255073 success; 142 migrations no ledger, nenhuma aplicada nesta sessão. Decisão de vendas veio como placeholder; preservei production_sales_approved=true. Nenhuma cobrança, replay, DROP, alteração de flag, segredo ou cliente real.

### Entregas e bloqueios
- P1 #193 (02fa109b): 11 jobs individualizados; 10 têm cobrança legada, 2 jobs indicam paid local, 0 vínculos/coberturas/observações canônicas encontrados. Status remoto Asaas e perda efetiva de acesso não verificados. Quatro jobs de projeção elegíveis no banco, execução depende dos gates de efeitos e aprovação específica no Worker (valores não consultados). 503 anterior associado à falha durable_queue; cron 200 posterior comprovado, correção causal não comprovada. Observador existente de release não garante alerta contínuo; proposta documentada, não instalada. Roteiro Pix e pedido de aprovação no PR. Conflito documental com main pendente.
- P2 #205 (ec95269): baseline 13 auth users, 9 stores, 51 products, 8 orders, 8 subscriptions, 7 charges, 2 conexões, 21 OAuth attempts, 142 migrations. Restore real NÃO EXECUTADO: ferramenta de branch não copia dados; clone de backup físico exige procedimento/plano autorizado. RPO/RTO não medidos; Auth/R2 têm critérios próprios. Não reaplicar M1.
- P3 #206 (cc9c187): CADASTRO e INTAKE em draft; callbacks publicados em #197, resposta pública não verificada diretamente; notificações não implementadas, não inventar URLs. #203 SHA 69ff3c9c: cinco workflows verdes; artifact visual 16084249944 anexado por referência no PR, PNGs não inspecionados. Canais fail-closed/em preparação; contratos oficiais completos, verificação de build sem secrets e inspeção visual ainda necessários. Não publicado.
- P4 #183 SHA 5ae76c6: conflito resolvido preservando 31 blobs não conflitantes e as duas histórias de STATUS; branch atualizada sem force. Orçamento 2062 -> 1296 (-766); demais métricas inalteradas. CI deste SHA: Felipe - reconstruction operations (isolated)=success; PR de vitrine - segurança obrigatória=success; Architecture review=success; Autoridade visual — CSS e geometria=in_progress; Validar grade e persistência da vitrine=success. #184–188 aguardam sequência; não mergear sem CI completo e revisão visual.
- P5: rota legada também serve leitura financeira; GET /api/commercial ainda não serve finance. E5/#181 mapeia consumidores, callback Bling legado e links assinados de contador. Sem alias: trocar callback autorizado e verificar validade/reemissão de links, migrar consumidores e validar paridade antes de remover. Contagens: paid_upgrade_requests 1, trial_campaign 1, campaign_audit 0, ai_weekly_credit_exclusions 1, addon_catalog 4, store_addon_pilots 6, legacy_lifetime_grants 0. Funções instaladas ainda referenciam objetos; zero uso não provado. Nenhuma remoção.
- P6: RLS ligado nas tabelas ordinárias dos 3 schemas verificados; 58 sem policy, nenhuma com SELECT anon/auth ou INSERT/UPDATE auth nas permissões consultadas. Advisors mais amplos: 68 sem policy, 6 anon e 72 auth EXECUTE em SECURITY DEFINER; não presumir vazamento. Proteção contra senha vazada desabilitada. Revogação individual somente após mapa de consumidores/testes. Limite JSON existente 64KiB padrão; auditoria completa upload/rate/LGPD pendente.
- P7: 38 workflows na árvore (37 anterior a M1); checkout-transparent-ui e visual-authority têm teste comum, mas triggers, paths, npm ci e proteção de branch precisam de paridade. Não removidos.
- P8 #207 (1bb9ce7): roteiro das seis integrações atualizado; ciclos reais NÃO VERIFICADOS.
- P9 #208 (0c6225b): README/checklist e 14 nomes de variáveis financeiras verificados, comentados sem valores. Inventário ainda parcial; nenhum runtime alterado.

### Decisões
- Preservar flags sem escolha expressa; alternativa: desligar após decisão escrita; reversão somente mediante nova autorização.
- P1 usar somente leitura, não reconstruir vínculos sem evidência remota; alternativa descartada: replay automático. Sem mutação para reverter.
- P2 usar restauração isolada real, não confundir branch vazia com backup; sem mutação para reverter.
- P3 manter canais inertes e aguardar contrato/aceite; alternativa descartada: endpoint ou escopo presumido. Reverter PR documental se necessário.
- P4 merge de branch com ancestral comum e validação de blobs; alternativa descartada: force push ou sobrescrever STATUS. Reversão: revert do merge de branch após revisão, sem mudar main.
- P5 preservar rota e objetos até cutover demonstrado, backup e zero uso; alternativa descartada: DROP ou alias temporário. Sem mutação para reverter.
- P6 revisar ACL função a função, não abrir policy em tabela deny-by-default; alternativa descartada: REVOKE em massa. Sem mutação para reverter.
- P7 manter workflows enquanto não demonstrada equivalência de gatilhos e proteção; alternativa descartada: apagar por similaridade de nome. Sem mutação para reverter.
- P8/P9 atualizar documentos existentes e não duplicar fontes; alternativa descartada: simular homologação ou preencher secrets. Reverter PR documental se necessário.

Próximos três passos: (1) escolha do proprietário sobre vendas e prova remota dos pagamentos/restore isolado; (2) revisar CI e imagens de #183, depois integrar em ordem somente se gates satisfeitos; (3) obter INTAKE oficial, validar #203 e preparar corte P5 com evidência de consumidores externos. PRs novos em draft; checkpoint em #204, não main.


## Decisão superveniente do proprietário — 07/12/2026 (prevalece sobre P1/P2 anteriores)
- Proprietário confirma que não há clientes comerciais ativos: contas, lojas e pagamentos existentes são seus testes. Confirma ter efetuado Pix e observado a liberação correta. Não repetir contratação/Pix nem exigir nova homologação inicial como tarefa imediata.
- Verificação independente somente leitura: 2 billing_charges paid e 5 pending; 2 bindings initial em production; 5 jobs payment done referentes a 2 payment IDs distintos, 5 observações applied. Uma cobrança paid possui binding canônico, cobertura vigente e projeção confirmed/retain. A leitura STABLE de commercial_private.rights para a loja coberta retorna allowed=true e publicAllowed=true. Isso corrobora o aceite relatado, mas não é nova consulta Asaas nem novo teste UI. Grant histórico de autorização inicial ainda não aceito/vinculado; não confundir com o ciclo pago já confirmado. Flag production_sales_approved=true preservada, nenhuma alteração.
- P1: ciclo Pix inicial FUNCIONA conforme evidência local + aceite do proprietário; retirar da fila imediata. Os 11 jobs em quarentena permanecem registrados (5 IDENTITY_MISMATCH, 6 PAYMENT_RECONCILE), e 4 projeções queued; segundo proprietário são dados de teste, não incidentes de clientes comerciais. Não reprocessar, apagar, estornar ou alterar sem autorização; eventual regressão ou alerta de cron é tarefa separada, sem reabrir homologação já aceita. #193 histórico preservado.
- P2: ADIADO por ordem expressa do proprietário; não criar, restaurar ou contratar backup/clone agora. Nenhum backup executado. #205 é apenas documentação e não bloqueia trabalho de código/UI. Não inferir autorização de DROP, reset ou migration destrutiva; nenhuma operação de banco autorizada por esta decisão além de leitura. Exigências específicas de segurança para futuras migrations permanecem a avaliar no respectivo PR.
- Decisão técnica: priorizar P3 marketplaces e P4 CSS, depois P5–P9 nas condições existentes. Alternativa descartada: repetir Pix ou restaurar dados de teste sem necessidade comercial. Reversão: retomar recuperação preventiva antes de clientes reais mediante nova decisão do proprietário, sem apagar histórico. Nenhum deploy ou mutação financeira/DB nesta revisão.


## Continuidade — experiência do lojista e CSS (07/12/2026)
- #183 anterior SHA 5ae76c6: 5/5 workflows aprovados. Artifact 16086274046 efetivamente baixado; pixel-merchant 72 pares, control 30, public 27, fixture 3, zero falhas. Agente examinou mosaicos das 72 telas do painel em 375/768/1280 e comparação móvel de colunas. Não alegar revisão humana independente, nem cobertura visual integral. Novo SHA #183 9a17d87fdeb629c1e8cc823f73cea3737e00800f: removidas regras duplicadas flex:none e overflow/max-width; autoridade compartilhada preservada; novo teste de estrutura e orçamento 1296/37/130/69 (previsto, CI a validar). Gate visual também exige jornada completa 390/768/1440/1920 com screenshots. Sem folha CSS nova.
- #203 d5d02d30d37e73c73c52cad8e3008d20aeed9186: menu Canais de venda, estado Em breve, instruções de próximo passo, lista de informações faltantes, mensagens de conexão/erro e anúncio sem prometer funcionamento. Layout usa Vitrina; sem CSS novo. Fixture exige foco, axe, 44px, espaçamento, borda/fundo, sem overflow e não mostra ação falsa. Gate reforçado para screenshots específicos. Sem mudanças de APIs, financeiro, DB ou flags. A leitura de dois documentos anteriores de autorização/contratos complementares confirma lacunas em webhook TikTok e contratos completos; não repetir solicitação dos documentos já localizados. Sem homologação real.
- CI no momento do checkpoint: #183 PR de vitrine - segurança obrigatória=in_progress; Architecture review=success; Autoridade visual — CSS e geometria=in_progress; Felipe - reconstruction operations (isolated)=in_progress; Validar grade e persistência da vitrine=in_progress | #203 Autoridade visual — CSS e geometria=in_progress; Felipe - reconstruction operations (isolated)=in_progress; Validar grade e persistência da vitrine=in_progress; Architecture review=success; PR de vitrine - segurança obrigatória=success. Main ca6f2ada40c3706991a5e3dc10487cacd8207736; não houve merge/deploy nesta sessão.
- Decisões: priorizar remoção de redundância comprovada e interface orientada à tarefa, não arquivo CSS gigante nem ocultar falhas com remendos; alternativa rejeitada: criar design system paralelo ou apresentar conexão simulada. Reversão: revert dos commits nas respectivas branches. Próximos: (1) verificar CI e capturas dos SHAs finais; (2) integrar #183 e seguir #184–188 um por vez com healthcheck e revisão, respeitando autorização e provas; (3) integrar UI de #203 somente com contratos/flags e evidência visual, após resolver eventual conflito com main. Financeiro homologado pelo dono e backup adiado, não reabrir.
