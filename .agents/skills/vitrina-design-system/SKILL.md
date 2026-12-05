---
name: vitrina-design-system
description: Mandatory design system and rendered acceptance process for Nova Katáluu.
---
# Nova Katáluu — autoridade visual
A referência Remote aprovada (https://mobbin.com/flows/5feb96ae-a312-46ea-ae3e-fd9177463f31) orienta composição, densidade, hierarquia e acessibilidade; não recrie seu shell nem importe estilos aposentados. A autoridade atual é src/ui/vitrina (tokens e primitives), com src/styles.css para fundação. Preserve a identidade Katáluu e os layouts públicos Moda e Clássico.
 
## Regras obrigatórias
- Antes de alterar componentes, consulte frontend-design, ui-ux-pro-max, bencium-controlled-ux-designer, composition-patterns, react-best-practices e web-design-guidelines conforme AGENTS.md.
- Elimine estilos substituídos e consumidores mortos; não mantenha dois shells, dois estilos de botão ou cascatas de remendos. Verifique referências reais antes de excluir. Não reintroduza remote-* nem seletores de shell aposentados.
- Use ActionButton para ações principais, secundárias e destrutivas; estado ocupado, foco, contraste AA e alvo de toque de 44px. Controles de grade precisam de opções reconhecíveis, rótulos, seleção visível e teclado.
- Prévia e vitrine pública usam o mesmo renderer e a configuração efetivamente publicada. Teste 1 a 5 colunas no desktop, responsividade real, persistência após salvar/publicar/reabrir, fontes e banners. Não confunda largura do painel com largura simulada do dispositivo.
- Imagens usam referências reais da própria loja e autorização de mídia; não mascare arquivo ausente com imagem arbitrária nem torne bucket privado público. Carregamento, falha e alternativas devem ser explícitos.
- Aceite somente evidência real em 390/768/1440/1920, com screenshots preenchidos, CSS computado, teclado, axe, typecheck, build e testes de persistência. Registre diferenças e lacunas; não declare aprovação visual sem inspeção.
- Preserve isolamento multi-tenant, contratos financeiros e plataforma original katalu.com.br.
