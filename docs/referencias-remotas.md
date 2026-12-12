# Referência visual da Vitrina

Analisei individualmente os 25 PNGs de `Remote Web Onboarding.zip`. Cada original tem 1920 × 1320 px. As medidas são coordenadas aproximadas no raster original, com origem no canto superior esquerdo. O conteúdo útil termina perto de y=1200. A faixa de curadoria inferior fica fora das propostas da Vitrina.

## Medidas e decisões de composição

| Elemento | Observação do arquivo | Aplicação na Vitrina |
|---|---|---|
| Onboarding | Painel lateral de cerca de 640 px, um terço da captura, em `#173c98`. Fundo principal em `#f3f5f9`. | Duas regiões com hierarquia de progresso e tarefa atual. Adaptar proporção, densidade e marca para a Vitrina. |
| Formulários de conta | Campo de x≈926 a x≈1634, com cerca de 705 × 78 px e centro em x≈1280. Formulários de cadastro sobre branco e onboarding sobre gelo. | Usar largura máxima própria, com campo de aproximadamente 48–52 CSS px de altura e ajuda associada ao campo. As medidas CSS são escolhas de produto. |
| Espaçamento dos campos | Cadastro começa em y≈389, 533 e 677. Onboarding começa em y≈346, 490 e 634. Distância aproximada de 144 px entre inícios, incluindo texto auxiliar. | Criar ritmo consistente entre rótulo, controle, ajuda e erro. Agrupar campos relacionados e simplificar conforme o conteúdo. |
| Estado de ação | CTA `#285ff5` e estado processando `#8daaf7`. Fundo de erro `#fffaf9`. Linha ativa de menu `#e5e8ee`. | Azul com contraste verificado e diferenças de estado por rótulo, ícone e capacidade de interação. Usar mensagem por campo, erro de serviço e estado ocupado independentes. |
| Módulo administrativo | Barra lateral 328 px, ≈17% da largura. Área principal começa em x≈332 e conteúdo em x≈384. A margem direita fica perto de 52 px. Fundo da barra `#fafcff`. | Criar navegação agrupada, contexto de loja e superfícies claras. Priorizar pendências e operação com dados reais. |
| Hierarquia do dashboard | Faixa de aviso em `#fdfcf5` aproximadamente 1480 × 64 px. Área a seguir usa grade assimétrica e três colunas menores abaixo, com intervalos próximos de 30 px. | Usar aviso apenas para condições reais. Distribuir o espaço conforme importância operacional, com área principal e contexto auxiliar. |
| Modal | Nas telas 20–21, largura ≈596 px. Elevação perceptível, fundo escurecido e regiões de mensagem e ações. | Modal nativo com título, foco inicial, retorno de foco, botão de fechamento, estado ocupado e ação principal. Usar identidade e conteúdo da Vitrina. |
| Tipografia e ícones | Cabeçalhos sem serifa, arredondados e mais pesados que o corpo. Densidade mais alta na navegação do que nos títulos. Ícones lineares e contidos, com traço aparente de cerca de 2 px no raster em vários estados. | Fonte de sistema ou Inter, pesos aproximados 600–700 em títulos e 400–500 no corpo. Lucide com espessura visual uniforme. Fontes, pesos e espessuras exatos não foram confirmados. |
| Raios e sombras | Raio aparente em torno de 14–18 px nos campos rasterizados. Cards, menus e modais têm raios suaves e sombra de baixa intensidade. CTA usa forma de cápsula. | Raio de 8–12 CSS px em controles, maior em superfícies. Reservar sombra mais perceptível para sobreposições. |

## Leitura das 25 telas

| PNG | Estado e medida aproximada no raster | Adaptação funcional |
|---|---|---|
| 01 | Página comercial. A área principal vai até y≈1200. Prévia começa perto de x≈1028 e y≈198. Fundo `#520ff5`. | Referência da landing final. Usar prévia real da Vitrina e ações comerciais próprias. |
| 02 | Inicialização do cadastro. Divisão em x≈640 e carregamento em x≈1280, y≈595. | Manter composição estável enquanto a autenticação inicializa. |
| 03 | Primeiro campo obrigatório em erro. Caixa perto de y≈389–467. As outras duas permanecem neutras. | Associar mensagem ao controle com foco e sem trocar a estrutura do formulário. |
| 04 | Senha mascarada abaixo dos requisitos. Campo perto de y≈677–755, lista de requisitos em duas colunas a partir de y≈800. | Exibir os requisitos reais da Vitrina com texto e ícone. |
| 05 | Senha revelada. O controle mantém dimensões e posição enquanto o ícone muda. | Alternar visibilidade com nome acessível e preservar valor e cursor. |
| 06 | Senha válida, marcos da lista confirmados e ação primária ativa em y≈990–1054. | Exibir confirmação apenas dos requisitos atendidos. |
| 07 | Envio do cadastro. A mesma ação recebe spinner e tonalidade mais clara. | Impedir envio duplicado e anunciar o processamento. |
| 08 | Erro geral em y≈389–454 e erro local de e-mail em y≈618–696. | Separar falha da operação de validação do campo e preservar os valores. |
| 09 | Erro geral ainda visível, mas o e-mail editado retorna ao estado neutro. Formulário conserva a geometria expandida. | Distinguir erro ainda vigente de erro local já resolvido. |
| 10 | Inicialização das informações básicas. Título em y≈160 e progresso lateral em três nós centrados aproximadamente em y=389, 508 e 628. | Exibir etapa atual durante a leitura do rascunho. |
| 11 | Formulário inicial de informações. Controles em y≈346, 490 e 634. Duas opções abaixo, em y≈814 e 900. | Usar rótulos independentes e diferenciar claramente decisão necessária e opção facultativa. |
| 12 | Primeiro campo preenchido, com rótulo suspenso e ajuda abaixo. Seus limites permanecem em y≈346–423. | Preservar identificação do campo depois de preenchido. |
| 13 | Lista de país aberta sob o campo em y≈572–867. Opção ativa recebe fundo neutro. | Menu ancorado com foco visível, teclado e leitura acessível. |
| 14 | Busca digitada reduz o menu a três opções e a altura aproxima-se de 186 px. | Filtragem com opção ativa, resultado vazio e limpeza previsível. |
| 15 | País confirmado e menu recolhido. Segundo campo permanece em y≈490–567. | Manter valor apresentado e permitir alteração. |
| 16 | Menu de finalidade abre em y≈715–953, com quatro linhas. | Usar lista concisa para escolhas longas e permitir quebra quando necessário. |
| 17 | Finalidade confirmada e opções de consentimento ainda desmarcadas. | Preservar distinção visual e funcional entre consentimento necessário e opcional. |
| 18 | Aceite principal marcado em y≈813. Preferência opcional segue desmarcada. | Mostrar estado com marca de seleção e associação textual completa. |
| 19 | Envio da etapa. Botão ocupado em y≈1072–1136, com indicação adicional no topo. | Um estado ocupado coerente, com bloqueio de envio e persistência do rascunho. |
| 20 | Diálogo de e-mail pendente. Caixa em x≈662–1259, y≈206–996. Rodapé de ação separado. | Informar o próximo passo e oferecer reenvio somente quando disponível. |
| 21 | Reenvio confirmado. O diálogo cresce para y≈163–1038, com confirmação interna em y≈800–863. | Anunciar confirmação no próprio diálogo, sem encerrar nem perder contexto. |
| 22 | Retorno de verificação com aro animado, centro em x≈960 e y≈406, diâmetro ≈130 px. | Usar progresso apenas enquanto o estado de autenticação é confirmado. |
| 23 | Aro estático com marca de sucesso nas mesmas coordenadas. Ação em y≈846–898. | Exibir sucesso confirmado e destino explícito. |
| 24 | Dashboard com aviso em y≈139–203, tarefas a partir de y≈224 e área auxiliar à direita. Balão de ajuda aberto. | Mostrar tarefas e situação da operação com dados reais, além de ajuda contextual quando suportada. |
| 25 | Dashboard com a mesma distribuição e acionador de ajuda compacto. | Manter acesso à ajuda com baixo custo de espaço e sem sobrepor ações essenciais. |

As referências cobrem estados desktop. As versões de tablet e celular precisam de composição e validação próprias. O uso da referência consiste em observar relações de hierarquia, comportamento e densidade, com expressão visual e conteúdo da Vitrina.
