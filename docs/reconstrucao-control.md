# Etapa 2 — Control administrativo
Base: produção após merge do PR #42. Regras de autenticação, autorização e RPCs de banco preservadas; sem migrações novas. A etapa segue os componentes aprovados no painel do lojista.

| Área | Implementação nesta revisão | Validação |
|---|---|---|
| Lojas e proprietários | Filtros animados, totais por status, busca e paginação; confirmação de suspensão/reativação em WorkspaceDrawer | Pendente |
| Tabelas | Ordenação de colunas escalares, paginação e apresentação responsiva | Pendente |
| Visão geral | Métricas animadas compartilhadas, pesquisa de histórico | Pendente |
| Uso da plataforma | Ranking com seleção animada, skeleton e métricas | Pendente |
| Financeiro | Skeleton, estados e métricas animados, filtros e paginação existentes | Pendente |
| Detalhes da loja | Seletor animado e skeleton | Pendente |
| Autenticação e código administrativo | Shell exclusivo, identificação, código e acesso reservado reconstruídos | Pendente |
| Biblioteca, navegação e homologação | Biblioteca interativa, navegação Radix e gate de homologação | Pendente |

Componentes reutilizados: [Radix Dialog](https://github.com/radix-ui/primitives/tree/main/packages/react/dialog) em WorkspaceDrawer, [Motion Primitives](https://github.com/ibelick/motion-primitives) AnimatedBackground, [Magic UI](https://github.com/magicuidesign/magicui) RippleButton, conforme licenças registradas na etapa 1. A ordenação desta revisão é local à página de dados retornada; nenhuma mudança na paginação do servidor. Nenhum dado de produção foi alterado.

Navegação mobile do Control reutiliza o menu Radix do lojista, com contenção de foco e fechamento. Roteiro Playwright atualizado para as RPCs recentes (usage, finance, store detail), filtros, navegação e proteção de acesso. Transição de página conserva opacidade do texto para evitar contraste transitório. Validação do novo HEAD pendente.

## Continuação — acesso e biblioteca
Login administrativo, desafio de código e acesso reservado receberam shell independente, exibição opcional da senha/código, feedback de operação e layout responsivo. RPCs, limites de tentativas, bootstrap e autorização não foram alterados. Biblioteca interna passa a demonstrar Drawer Radix, RippleButton, seleção animada, switch e skeleton reais. Ajustadas animações compartilhadas de métricas e visão geral para manter a opacidade do texto durante o movimento, tratando a falha de contraste transitória observada na suíte de produção. Testes do HEAD ainda pendentes.

## Visão geral e desafio de acesso
Receita dos últimos 30 dias, distribuição por situação dos registros carregados e atividade recente em timeline. Os números vêm exclusivamente das consultas existentes; a distribuição não representa lojas fora da consulta. Teste Playwright estendido para desafio administrativo, exibição de código e rejeição de código inválido com RPC simulada. Link de retorno aponta ao site comercial, não à raiz do subdomínio administrativo. Sem alteração de regras de autorização. CI pendente.

## Relatórios e homologação
Financeiro distingue filtros em edição dos aplicados, impede período invertido, informa recorte e paginação, permite limpar e repetir consulta. Rankings e detalhes passam a ordenar números pelo valor real e repetir consultas em erro. Roteiro Playwright ampliado para período inválido e reset. Habilitada a branch do Control na homologação existente, condicionada ao CI e secrets, sem alterar o Worker de produção. Todas as áreas existentes receberam pelo menos uma revisão; validação visual/funcional integrada e acabamento permanecem pendentes.

## Verificação da rodada 46959365988
Testes automatizados, build e Playwright de pedidos nas seis larguras passaram. A suíte ui-forms avançou além do contraste anterior, mas parou na linha 353 porque procurava o relatório da loja virtual em uma conta de catálogo. Fixture atualizada para testar os dois modos, sem remover a asserção de faturamento da loja virtual. A suíte Control passa a executar mesmo quando a suíte de interface falha, desde que o navegador tenha sido instalado; falhas continuam bloqueando homologação. Login administrativo com rejeição simulada e verificação de campo de senha incluídos. Novo CI pendente. A etapa 3 foi preparada na branch separada redesign/public-experience, sem promover produção.

## Resultado da rodada 46960494349
TypeScript, arquitetura, build, testes automatizados, segredos, pedidos em seis larguras e suíte Control passaram. Playwright confirmou Control em 1440, 1920, 768 e 390 px: navegação, busca, suspensão simulada, auditoria e acesso negado. A suíte geral parou no seletor desatualizado da loja virtual (esperava Faturamento, componente usa Vendas confirmadas). Ajuste mantém as verificações de valor e canal. Homologação não publicada por causa desse bloqueio; nova rodada necessária. Evidências: https://github.com/novofacebookjeancarlos-lang/nova-katalu/actions/runs/46960494349/artifacts/15647069198.

## Resultado da rodada 46961801057
Novamente aprovados TypeScript, arquitetura, testes automatizados, build, pedidos e Control nas quatro resoluções. A suíte geral passou pelo financeiro nos dois modos e parou na prévia: procurava uma área inexistente chamada Categorias de calçados numa fixture sem categoria. Agora verifica explicitamente o layout sneakers, modo desktop, preservação do produto real e ausência de categorias não cadastradas. Mantidos os demais testes e gate de publicação. Nova rodada pendente.
