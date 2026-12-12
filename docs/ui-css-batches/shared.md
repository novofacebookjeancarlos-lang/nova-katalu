# Lote final — CSS compartilhado e primitives (PR draft)

- Base: lote de vitrine #187.
- 12 arquivos CSS globais/compartilhados normalizados em lote pelo codemod: legal-shell, media-field, variant-picker, IA em lote, ERP, Google Feed, styles global, tabelas, motion, primitives, select e tokens.
- 181 declarações de espaçamento, fonte e raio transformadas na origem; teto cumulativo **374 → 190** valores fora da escala (sujeito à validação do CI). Não foi criado um design system paralelo.
- Própria regra: font-size usa tokens de 12/14/16/20/24/32/40px; border-radius 7/10/12/16px e pill; spacing 4/8/12/16/24/32/48px. 44px permanece mínimo de toque, não uma distância customizada.
- Restante previsto (~190): tipografia/raio da vitrine, deliberadamente isolados como branding de loja. Não automatizar mudança dessas propriedades.
- Screenshots em 375/768/1280, axe e pixel diff do workflow canônico são obrigatórios. Não usar somente orçamento verde como aprovação visual.
- CSS com classes dinâmicas não removido sem prova positiva de zero consumidores. Nenhum contrato, integração de cobrança, Supabase, deploy, ou plataforma antiga alterado.
- **Estado: DRAFT / NÃO PUBLICADO.**
