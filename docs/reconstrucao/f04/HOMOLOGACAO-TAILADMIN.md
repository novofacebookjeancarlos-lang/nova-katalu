# F04 — revisão de contraste, densidade e regressão

Base F02: 46e0d20064c0cee31e7f4c74f89052ea6c9d0bcb. PR #308 em rascunho. F03 preservada.

## Achados verificados
- Job 152534410132: axe color-contrast no texto Visão geral ativo do menu Radix. Mantida a cor de marca #465fff e usado brand-600 #3641f5 no texto ativo sobre brand-50 #ecf3ff, também nos links do dashboard e avatar. Teste explícito de contraste no menu mobile; os testes existentes permanecem intactos.
- Referência real recuperada do artifact 16880153961: 117/120 capturas, incluindo Billing em 390 e 1440 px. Três exemplos de layout sem título reprovaram a condição de coleta; nova condição admite somente os exemplos identificados com shell visível e sem preloader. Não tratar HTTP 200 sozinho como evidência de renderização.
- Artifact 16879759204: candidato b52020b passou a jornada inicial em seis larguras. A comparação de produtos em 390 px mostra filtro vertical e segundo cabeçalho desnecessários. Novo cabeçalho mobile de uma linha, com ações da conta e loja disponíveis pelo menu de reticências, filtro de busca inteiro com categoria e ordem lado a lado, abas em trilha horizontal, menos padding. Cabeçalho e campos continuam com alvos de 44 px. Removida identidade genérica duplicada do menu lojista (identidade real permanece no header/menu de ações).
- Removidas duas regras redundantes: padding desktop de células de produtos idêntico ao da tabela canônica e definição repetida de .order-open consolidada na regra existente. Tokens continuam no Vitrina, sem segundo framework. Control não ampliado.
- Os nove workflows anteriores são acionados neste PR empilhado por ajustes exclusivamente de filtros de evento; nenhum comando de teste, tolerância, permissão de CI ou deploy é alterado. A comparação F02 continua obrigatória. O diff administrativo é intencional e deve ser avaliado pelo auditor; não marcar uma diferença visual como aprovada sem análise.

## Situação
Candidato com testes pendentes. Capturas de b52020b são referência antes do refinamento, não prova de aprovação do SHA novo. Nenhum merge ou deploy.
