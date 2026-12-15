# F02 — fronteiras visuais: revisão de correção, ainda NO-GO até todos os gates
Base original: 4e72b64a165ea6484db119f7ea2c3ae7b01309f4. PR #306, branch reconstrucao/f02-visual-isolation.

## Correções
- Overflow V2: fronteira CSS no elemento pai, não no container responsivo. Barras da página de detalhe pertencem à mesma fronteira.
- Sacola: a referência podia ser nula quando o usuário clicava antes de montar o componente lazy. Controlador neutro registra intenção de abertura e concilia na callback ref; fechamento nativo, Escape, remontagem e Pix restaurado tratados, sem temporizadores. Loja e prévia usam o mesmo controlador; três layouts apenas apresentam o diálogo.
- Apresentação local de mídia, carrosséis, zoom, variantes, sacola, formulários, Pix/cartão, contato flutuante e notificações. Rodapé institucional é a única exceção visual no grafo dos renderizadores.
- CSS de plataforma exclui fronteiras dos layouts, sacolas e portais. Inventário atualizado pela mesma fórmula da catraca (102 valores fora da escala, 22 important, 58 classes duplicadas, 90 folhas). Gates originais mantidos.
- Contratos e operações de checkout, cotação, sessão Pix, SDK de cartão, seleção múltipla, cálculo do subtotal e autorização de mídia centralizados.

## Evidência exigida
Workflow F02: 3 layouts × 6 larguras × 3 estados × 2 superfícies (público e prévia) = 108 PNGs antes e 108 depois, mesma fixture e base exata. Registro de geometria, abrir/fechar/reabrir, Escape, adição de produto e checkout simulado. SPA: 30 comparações de estilos e 18 mutações de stylesheet, com prova de que o documento não recarrega; Pix/cartão: 36 jornadas mockadas; compatibilidade Chromium/Firefox/WebKit. Os testes unitários do controlador cobrem solicitação antes da montagem, cancelamento, fechamento e eventos obsoletos.
A execução anterior revelou reload do otimizador Vite durante a captura e falha de abertura. O novo coletor aquece os módulos, aguarda condições reais de hidratação e mídia, coleta erros sem interromper a matriz e propaga falha do processo via pipefail. Não modifica tolerância de pixel, não adiciona exceções, não oculta overflow.

## Aceite
Este documento descreve código e critérios, não certifica resultados não observados. Aprovação depende dos artefatos e de TODOS os workflows do SHA efetivamente auditado; revisar equivalência visual e autoridade comercial antes do GO. Não fazer merge, deploy ou F03. Nenhuma alteração no banco, clientes ou plataforma antiga.

### Autoridade de preço, estoque e variantes
As três páginas de produto agora usam o mesmo controlador de seleção e agrupamento, inclusive escolhas indisponíveis; cartões, sacola e seleção múltipla consomem a mesma precedência de preço. Percentuais e Pix de exibição calculados em display-price, respeitando arredondamentos existentes e ausência de Pix promocional no checkout online. A autoridade financeira e validação de estoque no servidor não foram alteradas. Testes F02 verificam essas dependências e exemplos de estoque e preços.

### Revisão complementar de autoridade e fronteiras
- Total da cotação, valor enviado ao SDK de cartão, limites de quantidade, normalização de telefone/documento/UF e projeção de troco são calculados em autoridades neutras; as três interfaces apenas consomem o resultado. O servidor continua sendo a autoridade do pagamento.
- A paginação pública agora recebe exclusivamente dados e callbacks; cada layout apresenta seu próprio estado de carregamento, erro e ação de continuar, sem injeção de JSX comum pela rota.
- Estes ajustes não dispensam os gates de execução integral e comparação visual do SHA auditado.

### Referência visual: origem de viewport reproduzível
- A execução `49450304676`, SHA `e259b25a8ee37dbebde4cdb6bfdd593374c5d529`, completou a referência e o candidato (108 imagens cada), a matriz de checkout (36 jornadas) e a prova SPA. O comparador identificou três diferenças de 17,22%, 17,04% e 14,08% na prévia do PDP Clássico (375, 390 e 768 px).
- A inspeção dos PNGs brutos comprovou translação vertical uniforme de 14 px, sem pixels divergentes na região comum quando alinhada; os seis PDP públicos do Clássico tiveram diferença zero. A coleta agora registra o scroll efetivo, salva o PNG bruto separado e compara ambas as versões com scroll X/Y igual a zero, verificando a geometria antes e depois. Não há recorte, alteração de tolerância, CSS compensatório ou exceção ao comparador.
- O aceite depende de nova execução integral do SHA atualizado. A evidência anterior permanece disponível no workflow original.

### Pendência residual — retomada independente, NO-GO
- SHA de origem: `8143e743a94f94f79e68f51e08b6817ad363b157`. PR permanece draft, base main `4e72b64a165ea6484db119f7ea2c3ae7b01309f4`.
- Nove workflows de origem concluíram com sucesso, mas [primeira tentativa da geometria](https://github.com/novofacebookjeancarlos-lang/nova-katalu/actions/runs/49452495093/job/152229159145) falhou em 390 px, com scrollWidth 648, imediatamente após decode da foto do PDP Vitrine V2. O log não contém identificação do elemento; aprovação posterior não comprova causa.
- Evidências anteriores preservadas: [108 comparações](https://github.com/novofacebookjeancarlos-lang/nova-katalu/actions/runs/49452494653), 30 comparações SPA, 18 mutações, 36 jornadas simuladas, três engines. O estado do código e as contagens são os do SHA de origem, não uma certificação do próximo SHA.
- Instrumentação sem alteração de src: asserção original continua estrita; a largura e os elementos responsáveis são coletados na mesma avaliação síncrona, antes de qualquer espera, screenshot ou ajuste. No sucesso, a avaliação retorna apenas a largura. Novo job independente executa 12 pares cold/warm (24 medições), alternando histórico de layouts; guarda largura original, elementos e ancestrais, CSS, imagens, fontes, animações, frames e identidade do documento. Não há retries para obter verde nem espera artificial antes da asserção. Cold = contexto novo; warm = retorno SPA no mesmo documento. Não representa 12 inicializações frias de servidor Vite; o primeiro par inicia o servidor recém-criado.
- Resultado e causa ainda pendentes da execução; não foi realizada correção especulativa de CSS ou de regra comercial. Se o defeito não reaparecer, não inferir causa a partir de 24 resultados verdes. Preservar o NO-GO até prova causal e gates do SHA definitivo.
