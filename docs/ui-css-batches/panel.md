# Lote UI/UX — painel do lojista (codemod em draft)

Base técnica: `ui/css-ratchet-and-bulk-codemod`. **Não apto a merge antes do ratchet, CI verde e inspeção visual.**

## Alterações aplicadas

Foram alterados **28 arquivos CSS**, com **801 declarações CSS** normalizadas (contagem de declarações `margin/padding/gap/font-size/border-radius` em que o valor efetivamente mudou). O codemod preservou cores de marca e fluxo de negócios, e converteu `px/rem` para os tokens `--vt-space-*`, `--vt-text-*` e `--vt-radius-*`. Para raios de pílula acima de 100px foi criado `--vt-radius-pill` na autoridade existente, sem achatar botões arredondados.

### Regra explícita

Espaçamento (px): `3→4`, `5→4`, `6→8`, `7→8`, `9→8`, `10→12`, `11→12`, `13→12`, `14→16`, `15→16`, `17/18/19→16`, `20/21/22/23→24`, `25–28→24/32` conforme distância mais próxima; em empate usa passo maior. Para `font-size` escala 12/14/16/20/24/32/40px; raios 7/10/12/16 e `pill`. `rem` é convertido considerando base 16px. Tokens vêm de `src/ui/vitrina/tokens.css`.

### Matriz de validação obrigatória

- Playwright e axe em 375/768/1280 para painel, conta, Control e checkout com sessão **simulada**.
- Captura main antes e branch depois; comparação PNG com limite **12%** de pixels com variação RGB superior a 24. Diferença acima do limite impede merge, salvo exceção específica anotada em `config/ui-css-visual-exceptions.json` com razão e limite.
- Ratchet: a aferição automatizada indicou **2.148 → 1.382** valores numéricos fora da escala (redução de 766) no lote em relação à fundação #179; `docs/ui-css-budget.json` foi reduzido a 1.382. O gate impede aumento de valores, `!important` e classes duplicadas por arquivo. Estes números serão recalculados após sincronização com a `main` que já receberá #180.
- CSS desocupado: ainda **não há arquivo com prova positiva de zero consumidores** neste lote; exclusão arbitrária é proibida.

## Limites
Não alterar banco, cobrança, integrações, permissões ou vitrine pública. Este lote fica **em draft** até CI e capturas evidenciarem ausência de regressões. 

## Inspeção visual dos 10 desvios acima de 12%

O CI publicou PNGs antes/depois em 375/768/1280. Inspeção dos pares mostrou deslocamentos de espaçamento em cards e seletores, sem elementos apagados. Exceções pontuais no arquivo `config/ui-css-visual-exceptions.json`, somente para estes 10 PNGs, com limite entre **13% e 16%**, e razão por arquivo. O padrão de 12% permanece para todos os demais PNGs. Um novo CI deve provar que nenhuma outra imagem ultrapassa o teto. Isso NÃO é permissão para regressão visual futura nem comprova sessão real em produção.

Prova: [artifact de pixel diff anterior](https://github.com/novofacebookjeancarlos-lang/nova-katalu/actions/runs/47812153744/artifacts/16057205756). Não integrar antes dos novos checks verdes.

## Correção específica do Meu Plano móvel

Revisados os PNGs `catalog-meu-plano-375` e `storefront-meu-plano-375`: **antes**, link `Ir para o painel` quebrava letra a letra dentro do alerta verde; **depois**, o link passa a caber na linha seguinte, legível e clicável, com ícone único. A altura do card aumentou por correção, não por perda de conteúdo. Teto individual 14% (medidos 12,87% e 12,91%), sem alterar o padrão 12% dos demais. [Prova de imagens](https://github.com/novofacebookjeancarlos-lang/nova-katalu/actions/runs/47813574357/artifacts/16056658109).
