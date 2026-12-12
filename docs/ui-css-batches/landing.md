# Lote CSS — landing

**PR DRAFT. Não integrar sem CI, Playwright/axe e inspeção de diffs de pixels 375/768/1280.**

- 4 folhas CSS selecionadas pelo codemod agrupado; 149 declarações normalizadas.
- Dívida numérica fora da escala neste lote, medida contra a fundação #182: **2.062 → 1881**, redução de 181 ocorrências. Essa é a redução isolada do grupo; ao integrar vários grupos os budgets devem ser recalculados cumulativamente.
- Distâncias mapeadas à escala 4/8/12/16/24/32/48px usando distância numérica e desempate pelo passo maior; token de fonte e raio em grupos de painel, Control e landing. 
- O gate visual da fundação captura before/after e o diff de pixels com limiar de 12% dos pixels com delta RGB >24; exceções precisam de arquivo e justificativa e inspeção humana.
- Nenhum CSS órfão removido sem prova de zero uso; classes geradas dinamicamente impedem exclusão automática cega.
- Não houve alteração de contratos, pagamentos, SQL, contas ou plataforma antiga. **Não publicado.**

## Correção de geometria responsiva
O diff real do run 47892573452 reprovou a landing em 375/768/1280. O mapeamento mecânico colapsou limites fluidos de clamp e a reserva de altura da galeria móvel. Preservados os valores responsivos e a escala editorial original, inclusive o marquee; mantida a contenção da colagem e as normalizações restantes. Não foram ampliadas tolerâncias. Orçamento cumulativo corrigido: 897; redução isolada 30. Exige novo gate visual.
