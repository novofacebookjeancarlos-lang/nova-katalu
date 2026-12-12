# Matriz de migração do MVP

Referência examinada em cópia do ZIP Katálu e no índice da auditoria anterior. A coluna de execução se refere ao ambiente local da auditoria original.

| Módulo | Katálu e dados | Permissões, erros e aceite da nova marca | Evidência original |
|---|---|---|---|
| Catálogo e produto | src/lib/public-catalog.functions.ts, src/components/public/store-catalog.tsx, produtos e variantes | Anônimo lê configuração publicada e produtos de loja ativa. Loja suspensa oculta vitrine. Busca e produto inexistente têm estados próprios. | Cache de suspensão falhou com fixture; integração de layout passou |
| Painel de produtos | src/routes/_authenticated/_app.products*, src/lib/products | Lojista da própria loja. Validar preço, estoque, fotos, categoria e variantes. | Código |
| Tema e domínio | src/lib/domains.functions.ts, src/lib/storefront | Dono edita rascunho. Publicação explícita. Domínio deve ter posse verificada antes de rotear. | Código; roteamento público local passou |
| Pedido | src/lib/commerce e src/lib/public-order.functions.ts | Validar estoque e preço no banco. Pedido WhatsApp é intenção; compra online é pendente até confirmação do provedor. | Integração SQL de comércio passou |
| Checkout SaaS | src/lib/commerce/embedded-checkout.server.ts, src/lib/billing-acquisition | Usuário autenticado. Mensalidade confirmada libera acesso. Tentativa repetida, confirmação atrasada, estorno e conciliação. | SQL isolado passou; releitura de valor falhou |
| Admin | src/routes/_authenticated/control.financial.tsx | Papel de plataforma explícito. Listar lojas, assinaturas e cobranças. | Código |
| Onboarding | rotas onboarding e src/lib/onboarding | Confirmar mensalidade, seguir etapas, salvar progresso e publicar após primeiro produto. | Código |

## Painel do lojista

| Fluxo | Implementação | Evidência |
|---|---|---|
| Visão geral | Identidade da loja no cabeçalho, atalhos do catálogo, indicadores dos dados carregados e pedidos recentes | Chromium local, 1440 e 390 px, com dados fictícios. Nenhuma violação axe na visão geral. |
| Navegação | Seções acessíveis pela barra lateral e pelo menu recolhível. URLs próprias por seção e destaque do destino atual. | Navegação local entre visão geral, cadastro de produto, pedidos e listagem, em ambas as larguras. |
| Operação | As telas existentes de catálogo, pedidos, estoque, categorias, importação, configuração e prévia usam o mesmo painel. | TypeScript, testes do projeto e build. Homologação autenticada no Worker pendente. |

## Reconstrução de Produtos

A sessão autenticada da Katálu foi inspecionada nas telas Todos os produtos, Adicionar produto e Editar produto, incluindo informações, fotos, preços, estoque simples, variações e publicação. Na Vitrina, o editor foi dividido nas mesmas etapas funcionais, com validação que abre a seção do campo inválido. A listagem ganhou paginação dos produtos carregados. O editor usa a mesma transação de gravação e mantém a visibilidade existente. A troca de capa rearranja as fotos no cadastro. Endereço editável, múltiplas categorias, Pix, destaque, ações coletivas e as opções avançadas da Katálu requerem trabalho adicional para paridade.

A validação automatizada de interface cobre mudança de seção, preservação do nome, preço obrigatório e abertura da área de variações, com uma loja fictícia.
