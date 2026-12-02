# Etapa 3 — experiência pública
Branch preparatória baseada na versão em validação do Control. Não publicar até aprovar a etapa 2.

| Área | Revisão | Validação |
|---|---|---|
| Sacola compartilhada dos cinco layouts | Uma área de rolagem, drawer/bottom sheet, feedback de registro e interações Motion/RippleButton | Pendente |
| Fechamento de pedido catálogo | Campos condicionais com movimento, preservados names, validação, pagamento, troco e entrega | Pendente |
| Banners dos layouts | Indicador animado e movimento contido, preservados pausa, navegação e imagens | Pendente |
| Página inicial e seções comerciais | Hero revisado, recursos em composição editorial com imagens existentes, guia Radix responsivo | Pendente |
| Autenticação e confirmação de e-mail | Botões Magic UI, estados específicos e modal Radix | Pendente |
| Onboarding | Primeiro cadastro, etapas de layout e ativação revisadas; prévia animada | Pendente |
| Produtos públicos, galerias e variações | Ampliação Radix, navegação por teclado, miniaturas e feedback de seleção preservando as cinco identidades | Pendente |
| Checkout loja virtual | Seleção de frete, formulário, estados de cotação e pagamento revisados | Pendente |
| Páginas legais, rodapés e responsividade | Políticas individuais em Radix; páginas legais comerciais ainda precisam de conteúdo aprovado | Pendente |

Mantidos os layouts individuais, imagens, identidade da loja, APIs e regras de pedido. Reutilizados Motion e RippleButton (Magic UI), já adotados no projeto. Sem alterações de banco, rotas, DNS ou produção. Testes de catálogo/checkout e comportamento da rolagem precisam ser executados.

## Home
Substituída a grade de quatro cards genéricos por duas superfícies editoriais com capturas reais e duas demonstrações conceituais de fluxo. Guia de escolha de plano migrou para Radix Dialog (mesma implementação base da biblioteca aprovada), com entrada/saída e bottom sheet no celular. Mantidas rotas, preços, textos de modalidade e demos. Removidos estilos concorrentes de cards em experience.css; animações de texto mantêm contraste. Validação ainda pendente.

## Acesso e primeiro cadastro
Ações de entrada/cadastro/recuperação/redefinição reaproveitam RippleButton. Confirmação de e-mail migra para Radix com foco modal, ação de fechar e apresentação responsiva. Primeiro cadastro tem estado de carregamento, indicação de etapa e endereço preliminar sem afirmar disponibilidade. Preservadas as chamadas de autenticação, origem dos callbacks, cadastro de loja e validação de slug. Não alteradas as etapas posteriores do editor. Testes pendentes.

## Checkout da loja virtual
Organização dos dados e recebimento, opções de entrega em cards com rádio nativo, transições de entrada e carregamento distinto para cotação e pagamento, mantendo endpoints, payloads e allowlist do Mercado Pago. Nenhuma alteração de disponibilidade comercial ou integração. Não considerar homologado antes dos testes.

## Galerias de produto
Ampliação reutilizável implementada nas galerias reais de Moda, Geral, Tênis, Beleza e Suplementos; foco gerenciado por Radix, navegação por setas e Escape, miniaturas e animação com redução de movimento. Mantidas a altura das imagens, a estrutura vertical de Moda/Suplementos, os preços, opções e estoque. Nenhuma foto nova ou fictícia foi adicionada. Validação pendente.

## Onboarding e rodapé
Etapas reais de escolha de layout e ativação ganharam indicadores, feedback de gravação e seletor animado de formato de prévia. Sem novas etapas obrigatórias nem mudança de valores. Políticas individuais da loja migram para diálogo Radix responsivo, mantendo conteúdo fornecido pelo lojista e arte original dos selos. Os documentos gerais /termos e /privacidade ainda contêm texto de homologação: conteúdo comercial deve ser aprovado pelo proprietário; não inventar termos. Testes pendentes.

## Cobertura e documentos gerais
Sincronizados os ajustes de testes da etapa 2 (financeiro e prévia de calçados). Incluída cobertura da ampliação real nas cinco demos em desktop e celular, com foto ativa, setas, Escape e retorno de foco. Políticas individuais restauram foco no botão original. Documentos gerais receberam shell responsivo e navegação, mas o texto de homologação permanece exatamente o existente. Conteúdo comercial é pendência explícita, não substituída por texto jurídico inventado. CI integral pendente.

## Integração final
Control integrado em main no commit b3422e8. Merge de main na branch pública preserva as correções de testes e o workflow; a asserção de nome na prévia passa a verificar a marca real (.seg-logo). Homologação habilitada para a branch pública, com os mesmos gates. Nenhum teste removido. Validação integral e produção ainda não confirmadas.

## Correção de contraste após integração
A rodada 46963371871 passou pelos testes de pedidos e Control, mas axe apontou contraste do texto no seletor Desktop da aparência. Causa identificada: CSS legado força texto branco sobre botão azul, enquanto o indicador Motion coloca uma superfície branca entre fundo e texto. Removidas as duas regras legadas concorrentes, preservando fundo animado e texto escuro em todos os estados. Nenhum teste de acessibilidade desativado; nova validação necessária.
