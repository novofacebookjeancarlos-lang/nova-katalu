# Emenda nº 12 — reconstrução integrada do painel do lojista

Autorização do proprietário: reconstrução integral sem aprovações intermediárias; entrega única e publicação somente após autorização final. Substitui a publicação por tela. Branch `reconstrucao-visual/lojista-integral`, derivada de #335 `19ea7be2b04b79a9567576356cc987e70d9431c2`, incluindo #332 `d4677039b650ae6630e863d367f1e82d8cdfade4` e fundação publicada `9f4a9678ec035ead014461c31081f59a27574c92`. PRs originais preservados. Main/produção intocadas.

Referência: 117 imagens do ZIP Flux oficial; desktop Flux, mobile conforme Dashboard aprovado. Inter 400/500/600, rail 240px, um AdminShell, componentes oficiais, skeleton antes do primeiro paint. Não alterar RLS, consultas, permissões, APIs, pagamentos, assinaturas ou vitrines públicas. Recursos em standby permanecem desativados.

## Inventário inicial (navigation-model.ts, shop-editor.tsx e rotas)

| Área | Destinos/estados reais | Referência Flux | Situação |
|---|---|---|---|
| Dashboard | visao-geral, métricas, gráficos, erro, skeleton | overview/dashboard.jpg | herdado, dirigido aprovado |
| Aparência | configuracao/aparencia, layouts, cores, fontes, banners, prévia/publicação | system/settings--appearance.jpg, apps/files.jpg | herdado, dirigido aprovado |
| Produtos | produtos, novo, edição, duplicar, arquivar/restaurar, filtros, seleção, lote, fotos, variações | commerce/products*.jpg | listagem/lote/formulário migrados; validar |
| Categorias | categorias, busca, capa, contagem, criar/editar/excluir | commerce/products--category.jpg | migrado, validar |
| Clientes | clientes, busca, CSV, CRUD, histórico | commerce/customers*.jpg | migrado, validar |
| Estoque | estoque, movimentações | commerce/products.jpg | migrado, validar |
| Importação | importar, planilha/ZIP, erros, progresso | apps/files.jpg | migrado, validar |
| Compras | compras/fornecedores | commerce/orders.jpg | migrado; validar |
| Pedidos | pedidos, catalogo-pedidos, loja-pedidos, detalhes | commerce/orders*.jpg | listagem, detalhes e envio migrados; validar |
| Financeiro | faturamento, contas-pagar, relatórios | finance/billing.jpg, overview/charts.jpg | migrado; validar |
| Minha loja | configurar-loja, configuracao/configurar, catalogo-config, loja-config, loja-frete, loja-integracoes, marketing, dominio, previa | system/settings.jpg, apps/wizard.jpg, apps/forms.jpg | Dados/contatos, pagamento/entrega, configuração inicial, frete, integrações e domínio, cupons/campanhas e prévia migrados; validar |
| Recursos | marketplaces, ia, upgrades, bling, google_feed, bulk_ai, erp_export | system/settings.jpg | standby: não habilitar; inventariar componentes |
| Conta | /conta, dados, email, senha, privacidade, suporte, /checkout redireciona ao painel | profile/profile.jpg, system/support.jpg | conteúdo da conta migrado; validar |

## Progresso
- Integração iniciada no SHA acima.
- Categorias e Clientes: migração da apresentação a UiIsland, DataList responsiva, Dialog, Field/Input, Button e componentes compartilhados. Mesmas funções de leitura e escrita, sem mudanças de contrato. CSS compartilhado antigo mantido onde outros consumidores ainda usam. customers.css deve ser removido após auditoria de importadores.
- Validar escopo exato da fundação para candidato integrado; nenhuma exclusão ampla. Revisar sete ocorrências Semgrep herdadas (dois scripts de relatório) sem dispensar verificações.
- Não considerar conclusão antes de todos os módulos, evidências em sete resoluções, testes críticos e autorização final.

- Produtos: listagem, filtros, seleção, ações e paginação migrados à fundação; cadastro/edição e editor em massa mantidos como próximos consumidores a migrar. Não alterados writers, consulta paginada, limites ou rotas.

- Estoque e movimentação, importação (ZIP/CSV/JSON) e lote: componentes oficiais, data lists responsivas, modais e campos; preservados processamento, locks, confirmação, retomada e limites. Validação dirigida ainda necessária.

- Editor de produtos: seis etapas, validação nativa e foco, capa/fotos, variantes e seleção de atributos, estoque inicial, preços, frete, lançamento, prévia e envio com o mesmo RPC. Migrados para ilha e componentes oficiais. Testar os fluxos e revisar consumidores dos CSS removidos dos imports.

- Dados e contatos, opções de pagamento e entrega e conteúdo de Minha Conta migrados à fundação, preservando configurações, publicação, email e recuperação. Mantida navegação de Aparência e RemoteSettingsShell para preservar consumidores. Corrigido teste estrutural de currentSection conforme mudança aprovada de carregamento e contrato visual de miniaturas.

- Pedidos: filtros, ordenação, paginação, confirmação/cancelamento, vínculo de cliente e envio migrados; ações e RPC/API originais mantidos. Ordenação acessível também no mobile, sheet compartilhado.

- Financeiro, despesas, contas a pagar e vendas por canal, compras e fornecedores migrados. Preservados cálculos e filtros, confirmação de recebimento/cancelamento e mutations. Corrigidas tags de fechamento das configurações após falha de TypeScript. Validar novamente.

- Integrações de pagamento/frete, domínio (DNS, copiar, conectar/desconectar), modo de entrega, dimensões individuais/em massa e assistente de configuração inicial migrados. Mesmas autorizações, APIs e locks. Não habilitados conectores em standby. Validação pendente.

- Cupons/campanhas (incluindo validade, condições, compartilhamento) e Minha Vitrine migrados. Prévia usa o slot light DOM da mesma fundação, preservando os layouts públicos. Corrigido fechamento JSX de settings com substituição por função (MerchantSettings e SalesSettings separadamente).

- Revisão de integração: tratamento de carregamento/erro dos destinos migrado para Skeleton/Card/State oficiais. A matriz dirigida acrescenta todos os destinos habilitados nas duas modalidades, em sete larguras, com capturas, abertura de detalhes e formulários; não constitui validação de todas as mutations. A catraca integral aceita exclusivamente a união exata dos seis caminhos de Dashboard/Aparência já revisados, mantendo o motor da base e sem exclusões novas.

- Revisão das capturas iniciais: o reset de `hidden` tinha precedência menor que a grade do formulário; os fieldsets de etapas agora são ocultados explicitamente na camada de padrões, com asserção de uma etapa visível. O shell do lojista identifica foco profundo em shadow roots para teclado móvel; Control permanece com comportamento original.
- Semgrep: revisão técnica individual dos 7 achados (5 localizações) de escrita de artefatos CLI já presentes na main. Registrados blobs/linhas e chamadas exatas na lista de revisão existente, sem alterar scanner, regras, gate ou classificador. Revisão feita pelo agente executor, não por auditor independente; falta comprovação do scanner do candidato.
- Inventário de consumidores CSS: job lê referências com git grep em src/tests/scripts/workflows antes de qualquer remoção física; manter consumidores externos.

- Auditoria de consumidores (run 49708228385, job 153122190401) encontrou zero referências em src aos 12 CSS substituídos. Remoção física de 12 arquivos (64.950 bytes originais); testes de autoridade/contraste atualizados para verificar componentes efetivamente renderizados e preservação dos proprietários de CSS compartilhados. A matriz divide as sete larguras em jobs independentes, sem fail-fast, sem remover casos.

- Catraca CSS: run 49708470837 confirmou 93 offscale, 19 important, 37 classes duplicadas e 73 arquivos. Atualizada a referência exata de 97/19/49/85 para refletir exclusivamente reduções medidas, sem alterar motor ou limites.

## Retomada do executor — 16/12/2026

- HEAD auditado `30e730157bd883dd08c790ae3b49d462a90455db` (PR #336). O run 49708921672 está bloqueado: job 153124329670 (735/736) exige ActionButton anterior; 153124330745 e 153124330842 repetem a mesma falha. 153124329864 usa seletor legado e não chega às interações; 153124334458 registra 10 botões Editar com white-space normal em 375px. O job 153124330785 tem uma amostra fria de 24 com page-error `Event`, sem stack; larguras home/PDP 390px. Sem diagnóstico definitivo desse evento. Semgrep (153124329469): 459 achados, 6 pendentes, zero erros do scanner; não equivalem a seis vulnerabilidades confirmadas.
- Candidato de correção P01/P02/P03: teste estrutural do editor acompanha Button oficial, toolbar extraída, publicação semântica e lock; teste de navegador mantém contraste, altura, variantes, hierarquia, overflow e verifica a cor Flux; Button oficial conserva dimensões durante feedback, estado explícito, bloqueio e redução de movimento, com slots invisíveis fora da árvore de acessibilidade; harness UX monta a ilha real, mantém checks legados. Marketing aplica nowrap somente às ações tabulares e resolve descrições ARIA no shadow root. Arquivos: src/ui/primitives/button.{tsx,css}, src/components/merchant/product-form.tsx, src/features/marketing/lists.tsx, tests/reconstruction-design.test.mjs, tests/ui-panel-layout.cjs, tests/fixtures/ux-01-action-harness.tsx, tests/ui-ux-01.cjs, tests/ui-marketing-visual.cjs. Nenhum gate removido; nenhum contrato de negócio ou backend modificado.
- Validação pendente no SHA deste commit: suite unitária, UX-01, marketing visual, arquitetura/autoridade e testes de navegador. P04, P05, F04, autoridade visual, fluxos completos de escrita e revisão independente permanecem abertos. Próximo passo: ler CI do novo HEAD e corrigir seletores F04 para a nova DataList sem excluir cenários; investigar demais falhas renderizadas e obter ocorrências exatas de Semgrep. Não fazer merge/deploy.

## Retomada — causas comprovadas no SHA ec85ace1d2b183cda002406312d5cbe624f6fe1e

- UX-01 (153296967474): a transição de 120ms foi amostrada em 0.970106 em vez do endpoint 0.97. A verificação agora aguarda a transição real de transform, exige estado ativo, ausência de transição em execução e ambos os eixos no endpoint exato (1 com reduced motion). Sem ampliar tolerância nem suprimir asserts.
- Marketing (153296967352): a regra de suporte já aprovada em merchant-operations.css dependia de um marcador no light DOM. A migração moveu esse marcador para o shadow root e retirou o import. Restaurados o marcador externo e import original; sem mudar a regra de posicionamento, o suporte de outras telas ou a aparência Flux.
- SEG/CI: 153296966708, 459 ocorrências, seis pendentes. Três são tags mutáveis no workflow appearance-flux-development.yml; substituídas pelos mesmos SHAs imutáveis usados por lojista-integral-development.yml, sem alterar steps, triggers ou gates. Outras três eram entradas existentes com SHA de blob de 36 caracteres incorretamente transcrito para scripts/classify-visual-homologation.mjs, linhas 105/127/132. Tree 10fd5bfa6c3d58600dc1380b6086fcd4902915ff (2197 entradas, não truncado) e leitura do arquivo confirmam o blob 1791d5f824fdaca7ea75a9a43393bed0f93b9173. Corrigida apenas a transcrição nas três entradas; classificações e autoria originais preservadas, revisão independente continua pendente. Conferidos os destinos fixos dos três relatórios CLI; nenhuma chamada HTTP ou dado de tenant determina os nomes.
- F04: portados os seletores de tabela/filtro e detalhe do pedido para nomes semânticos do novo sistema e shadow DOM, mantendo as seis resoluções, filtro, dados preenchidos, navegação, contraste, capturas e verificações de geometria existentes. F02 residual (153296969730) repetiu erro Event sem stack na primeira amostra fria; não aprovado e não dispensado.
- Verificação do novo commit por CI pendente. Felipe operações isoladas, arquitetura, checkout unificado/transparente, Control e mobile shell aprovaram no SHA anterior, conforme runs 49761408715/49761408741/49761408716/49761408666/49761408845/49761408934. Não extrapolar para novo SHA. Próximo: ampliar testes de escrita e persistência reais da UI com fixtures isoladas e verificar os gates restantes. Sem merge/deploy.

## Cobertura de escrita — continuação

- No SHA 4baaf2244c1fcaa73a52cf405cdb835dd8f9fc8c, UX-01 run 49762777598 e segurança Semgrep run 49762777694 concluíram com sucesso; arquitetura run 49762777567 também aprovada. Restantes em execução na consulta, sem aprovação antecipada.
- Ampliação da matriz dirigida (sete larguras preservadas): criação com validação obrigatória, rascunho após recarga, acesso negado, falha do servidor, bloqueio de múltiplos submits, identidade estável no retry, preço em centavos, estoque inicial, edição com saldo não editável, duplicação com IDs novos, preço de dois produtos em lote, arquivamento/restauração e exclusão definitiva somente após confirmação. A fixture Node mantém dados após reload e intercepta todos os endpoints de escrita e origens externas; relatório registra asserts separados. Categorias/clientes agora verificam persistência após editar/excluir e recarregar. São provas de UI/contratos HTTP em ambiente simulado, não prova de gravação física em PG17/R2. Locks síncronos compartilhados adicionados a alterações de visibilidade/arquivo e lote, sem modificar API ou regra de negócio. Arquivos: tests/ui-merchant-integrated.cjs, tests/fixtures/merchant-product-write-fixture.cjs, tests/merchant-product-write-journey.cjs, src/components/merchant/products.tsx, src/components/merchant/bulk-product-editor.tsx.
- Validação dos novos cenários ainda depende dos runs no SHA que contém estas alterações. Cobertura restante: upload/fotos/variações, importações, estoque, pedidos, compras/fornecedores, financeiro, configurações, integrações, domínio e Minha Conta. Continuar sem merge/deploy.

## Retomada — matriz de escrita e isolamento do CI

- SHA 27d414a6b37163d27ad2feaeeadd805fb7fc9118: matriz dirigida 9/9 jobs no run 49763310459 (typecheck, consumidores legados e sete larguras); produtos 12 asserções de escrita e persistência, categorias/clientes CRUD + recarga. UX-01 49763322093, marketing 49763322094, segurança 49763322007 e arquitetura 49763322047 aprovados. Scanner: 456 achados classificados, 0 erros, 56 falsos positivos revisados, 400 fronteiras privilegiadas revisadas; revisão independente ainda necessária.
- F02 residual: artefatos 16981193521 e 16980459451 mostram falha Event sem stack com home/PDP 390px e mesma navegação. Na segunda execução (job 153301805032) a falha foi no par 9 frio, não apenas no primeiro. Todos os requests que falharam nessa amostra eram CSS remoto de fontes bloqueado por DNS conforme a política offline. As capturas mostram substituição do link global /src/styles.css por /src/styles.css?t=... durante a amostra, e os logs Vite exibem repetidos HMR após o início da geração de artefatos. A pasta artifacts/ não era ignorada no Git e não contém arquivos versionados; hipótese causal: Tailwind/Vite observavam a própria evidência produzida pelo teste, alterando a aplicação durante a medição. Correção de infraestrutura: excluir somente artifacts/ da descoberta automática de fontes e do watcher Vite, sem desligar HMR de código, sem trocar fontes, sem alterar CSS da vitrine. Coleta adicional registra motivo/target/href/stack de rejeições não tratadas sem impedir o comportamento padrão. Nenhum gate relaxado: mesmas 24 amostras, zero pageerror, mesma geometria, SSR, controle causal, cache e isolamento de rede. Confirmar hipótese no próximo run; se persistir, diagnosticar pelo novo motivo e não dispensar falha.
- Fluxos restantes e homologação consolidada ainda não concluídos. Sem merge/deploy.

## Escrita — estoque e pedidos

- Ampliação da matriz nas sete larguras: lote de duas variações selecionadas em buscas separadas, resposta perdida após commit simulado, retomada da mesma operação sem duplicar saldo/histórico, recarga com saldo/histórico, rejeição de saída sem estoque. Pedidos: falha de confirmação, duplo clique com requisição bloqueada, nenhuma confirmação otimista, Escape durante gravação, confirmação/cancelamento após recarga, saldo e receita no contrato simulado. Lock síncrono no commit de pedido usa helper já existente, sem alterar RPC/contrato. A fixture simula respostas e estado persistente em Node; não substitui prova PG17. Mantidos todos os casos anteriores e a verificação de número exato de jornadas (+2 por largura). Novos arquivos merchant-operations-write-{fixture,journey}.cjs. Validação CI pendente.

## Cobertura de escrita restante — continuação

- Expandida a matriz obrigatória para ZIP com foto, promoção/limpeza solicitada, resposta perdida após commit simulado, deduplicação por digest, CSV e leitura após reload; fornecedor criado/editado, compra em rascunho editada e recebida com estoque/despesa simulados; despesa criada após falha, editada, paga/reaberta; dados/contatos com conflito de revisão, publicação confirmada e reload; pagamentos e taxa manual, frete via CAS sem publicar tema; consulta/desconexão de integração; reserva/verificação/desconexão de domínio; alteração de e-mail pendente de confirmação. Sete larguras e modalidades existentes, mantendo cada caso anterior. Locks síncronos em despesa e solicitação de e-mail. Nenhuma chamada real a provedor, Auth, R2 ou banco de produção. A fixture simula a fronteira de persistência; testes PG17/backend existentes continuam obrigatórios.
- Revisão independente: consulta à lista de reviews do PR #336 retornou vazia. Executor não pode emitir parecer independente do próprio código. Não aprovar por inferência; manter gate aberto até parecer registrado. CI do candidato pendente. Sem merge/deploy.

- Estoque: run 49764431605, sete falhas no teste de perda de resposta após commit; pedidos aprovados na mesma matriz. Artefato 16982683790 demonstra que os dois saldos foram alterados (P 9, M 2), mas o diálogo desapareceu. Causa: refresh() marca dataReady=false e ShopEditor desmonta Inventory, destruindo o lote pendente em useRef antes de retomar. O mesmo ciclo desmonta Purchases após recebimento. Refresh pós-mutação dessas duas telas agora preserva o workspace e o estado; carregamento inicial/navegação conserva os gates anteriores; falha na recarga gera aviso explícito. Não alterar RPC nem contornar assert. Validação no novo SHA obrigatória.
