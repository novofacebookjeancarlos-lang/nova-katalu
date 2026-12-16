---
name: vitrina-design-system
description: Autoridade única da reconstrução visual da Nova Katálu, compatibilidade legada e aceite renderizado.
---
# Katálu — autoridade da fundação integrada (Emenda 11)

Leia [AGENTS](../../../AGENTS.md) e [contrato de fundação](../../../docs/reconstrucao/F1-FUNDACAO-INTEGRADA.md). Valores exclusivamente em `src/ui/tokens.css`; componentes públicos por `src/ui/index.ts`. A proposta desta branch exige aprovação do proprietário antes de virar a identidade publicada. Remote/TailAdmin são referências históricas do legado, não autorizações para criar outra paleta.

- Crie código novo somente com tokens semânticos `--ui-*`, primitivos `ui-`, padrões `pt-`, telas `sc-` de disposição. Ilha `.ui-root`; sem utilitários Tailwind novos, literal visual, estilo inline visual, !important, ID, seletor estrutural de outro componente.
- Reuse Field (rótulo separado da dica/erro, descrição ARIA), Button com estado ocupado, DataList responsiva, Dialog/Sheet e estados semânticos oficiais. Uma ação primária por contexto; confirmação destrutiva; foco e toque de 44px; tipografia base 16px; estados assíncronos somente após confirmação real do servidor; edição numérica admite vazio.
- Prévia e vitrine pública usam o mesmo renderer e a configuração efetivamente publicada. Preserve 1 a 5 colunas, responsividade real, persistência após salvar/publicar/reabrir, fontes, banners, identidade `--shop-*`; não antecipar Fase 8. Imagens de origem autorizada, nunca tornar bucket privado público.
- Técnicas de outras skills não prevalecem sobre este contrato. Não executar scripts de geração de design system ou instalar bibliotecas de UI sem autorização.
- Teste a ilha em 360/390/768/1024/1440/1920, CSS computado, teclado, foco, contraste, axe, modais, redução de movimento, paridade SPA, typecheck, build. Catraca do legado e linter novo devem passar. Não retirar gate antigo até prova de equivalência.
- Não excluir CSS em uso nem classe com consumidor literal ou dinâmico. Preserve licenças, contratos funcionais, segurança, isolamento multi-tenant, Asaas, Mercado Pago, Supabase e plataforma original katalu.com.br.

A descrição histórica anterior permanece no Git e em docs/fundacao/eva/ui-css-authority.md (marcada como compatibilidade).
