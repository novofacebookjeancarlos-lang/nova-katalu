# Refinamento global — fundação e primeiros fluxos

Base: f6dd20681612d7623c4c944962f535e45902a1fd. Status **NO-GO**. Nenhum merge ou deploy autorizado nesta missão.

## Implementação
- Design system existente: tokens de 100/160/200/240/280 ms, escurecimento sem blur de grandes superfícies, estados pressionado/processando/confirmado (confirmação explícita), ícone de sucesso, toast e foco.
- AdminShell preservado; navegação mais rápida, máscara leve ao abrir grupos, menu mobile, áreas de toque.
- Dialog nativo: retorno de foco e bloqueio de rolagem enquanto modal. Drawer Radix preservado, com entrada de 280 ms e safe area. Validar empilhamento e teclado.
- Auth: troca de ícone de senha, duração, overlay e área de toque.
- Publicação: confirmação apenas após retorno positivo e mesma revisão.
- Três layouts públicos: manter owners CSS/DOM; ripple de 80 a 400 ms, máximo de três ondas; sacola e galeria mais rápidas; confirmação de pedido existente com elasticidade reduzida.
- Helper puro de duração e teste unitário. Sem dependências, alterações de API, banco ou infraestrutura.

## Técnicas da missão (cobertura inicial, não homologação)
1. Pulsar: confirmação real e toast; expandir para fluxos restantes.
2. Expandir cartões: navegação de grupos; demais cards/accordions pendentes.
3. Ícones com desfoque: senha; outros estados pendentes.
4. Elástico: botão, switch, abas, sacolas.
5. Máscara: grupos de navegação; demais campos/menus pendentes.
6. Escurecimento: diálogo, drawer, menu, auth, sacolas e galeria. Validar overlays.
7. Frequência: pendente análise de fluxos, sem inventar telemetria.
8. Fitts: controles de fechamento, navegação mobile, senha e remoção da sacola; auditoria restante pendente.
9. Hick: pendente revisão individual dos formulários e hierarquia de ações.
10. 400 ms: limite de ondas e transições tocadas; demais animações finitas pendentes. Indicadores durante carregamento real não são transições finitas.

## Inventário
191 arquivos TSX, 91 CSS, 19 arquivos de rotas visuais (inclui raiz e redirecionamento). 33 arquivos de interface alterados; não equivale ao número de componentes ou jornadas homologados. Matriz em matriz-cobertura.md.

## Próximas etapas
Revisar cada rota e subseção do painel, Control, autenticação e editor; validar os três layouts em prévia e publicado, seis resoluções oficiais, movimento reduzido, interações rápidas, teclado, falhas de rede e formulários. Capturar baseline/candidato, gravações, medir LCP/CLS/INP e bundles. Executar gates existentes sem reduzir critérios. Referência textual das dez técnicas recebida; vídeo não disponível nesta sessão. Não declarar GO sem evidência.
