# Lote CSS — Control

**PR DRAFT. Não integrar sem CI, Playwright/axe e inspeção de diffs de pixels 375/768/1280.**

- 5 folhas CSS selecionadas pelo codemod agrupado; 220 declarações normalizadas.
- Dívida numérica fora da escala neste lote, medida contra a fundação #182: **2.062 → 1868**, redução de 194 ocorrências. Essa é a redução isolada do grupo; ao integrar vários grupos os budgets devem ser recalculados cumulativamente.
- Distâncias mapeadas à escala 4/8/12/16/24/32/48px usando distância numérica e desempate pelo passo maior; token de fonte e raio em grupos de painel, Control e landing. 
- O gate visual da fundação captura before/after e o diff de pixels com limiar de 12% dos pixels com delta RGB >24; exceções precisam de arquivo e justificativa e inspeção humana.
- Nenhum CSS órfão removido sem prova de zero uso; classes geradas dinamicamente impedem exclusão automática cega.
- Não houve alteração de contratos, pagamentos, SQL, contas ou plataforma antiga. **Não publicado.**

## Revisão real das capturas do Control

Comparados 30 PNGs (lojas, MFA e demais seções) antes/depois em 375/768/1280. **28 abaixo dos 12% padrão**. Os dois acima foram inspecionados visualmente e têm exceções **somente para estes arquivos**, com teto de 14% e 17%, sem esconder novos problemas. Em `control-lojas-375`, campos, ações e status permanecem. Em `control-mfa-375`, o título cabe em uma linha e o formulário continua completo. Prova: [artifact do runner](https://github.com/novofacebookjeancarlos-lang/nova-katalu/actions/runs/47812936390/artifacts/16056373418). O novo CI deverá validar a exceção.
