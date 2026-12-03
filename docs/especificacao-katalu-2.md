# Katálu 2.0 — Especificação de construção

## Decisões de aplicação

**Contrato aprovado de construção — v1 (2026-12-01):** seguir [o plano executável](plano-acao-execucao.md) para as fases e testes. Cada conta de lojista controla uma única loja/catálogo (unicidade no banco), apesar de cada loja ser um tenant independente. A expansão para múltiplas lojas por conta é futura, e o botão de criar/trocar loja não é uma opção de operação. O cadastro e a pré-configuração do catálogo devem ocorrer antes do pagamento; a publicação depende de confirmação do provedor e de ao menos um produto visível. O campo `paid_until` representa o último dia de acesso inclusive, no fuso `America/Sao_Paulo`. Esta decisão prevalece sobre seções legadas inconsistentes; registrar migrações e testes antes da alteração de produção.


- Este documento rege a arquitetura, o produto, a segurança e a revisão. O [AGENTS.md](../AGENTS.md) é o ponto de entrada obrigatório. A especificação original, com todos os IDs, está abaixo.
- Prioridade atual: fundação e estrutura. Preserve os fluxos em homologação. O acabamento visual será retomado após a estrutura.
- Cloudflare Workers, R2 para imagens e Supabase para banco e autenticação são as escolhas já adotadas. Use apenas um provedor de armazenamento para as novas imagens.
- A assinatura SaaS usa hoje Asaas Sandbox. A seção 11.1 descreve Mercado Pago como alvo da especificação. Trate a troca como migração explícita do adaptador único de cobrança, com aceites registrados. O pagamento do comprador pela conta do lojista pertence à fase Loja Virtual e tem fluxo próprio.
- Decisão do proprietário de 03/12/2026: apenas Moda e Catálogo clássico ficam disponíveis para seleção no cadastro, painel e demonstrações da landing. Layouts anteriores permanecem renderizáveis nas lojas que já os utilizam, sem alteração automática de visual ou dados.
- O escopo de lançamento da seção 17 define a prioridade. Importação, promoções e banners já disponíveis em homologação são compatibilidade existente. Preserve-os durante a reorganização.
- PGlite, Node Test Runner e Playwright são o ponto de partida verificável. Vitest, Zod, CI e demais requisitos da especificação entram conforme a fase e permanecem pendentes até existir evidência.
- A seção 19 lista candidatas. Leia e revise cada skill ou integração antes de instalar. Use primeiro as skills já registradas no repositório.

## Especificação de referência

Katálu 2.0 — Especificação de produto, arquitetura e segurança
Documento de referência para construir e revisar a nova plataforma. Versão 1, 01/12/2026. Baseado na leitura do código atual (Katálu 1) e na auditoria.
0. Como usar este documento
• É a fonte de verdade. Se o código divergir dele, o código está errado (ou o documento precisa ser atualizado antes).
• Cada regra tem um ID (ARQ-01, DAD-02, SEG-03, PED-01…). Um agente revisor deve citar o ID em cada achado, com arquivo, linha e severidade.
• [LEGADO] marca comportamento que já existe e deve ser preservado. [NOVO] marca decisão nova, tomada para evitar problemas do sistema atual.
• “Deve” é obrigatório. “Pode” é opcional.
• O revisor deve conferir principalmente: tamanho dos arquivos (ARQ), isolamento entre lojas (DAD), valores calculados no servidor (PED) e segredos (SEG).
1. Visão e princípios
Plataforma SaaS multi-loja. O lojista paga um plano para a plataforma e escolhe como vender: Catálogo (cliente monta o pedido e envia pelo WhatsApp) ou Loja Virtual (checkout com pagamento Mercado Pago da própria loja e frete Melhor Envio).
1.  Cada loja é isolada. Nada de uma loja aparece em outra.
2.  Um núcleo único serve aos dois modos: produtos, clientes, pedidos e faturamento ficam nas mesmas telas.
3.  Configurações do catálogo e da loja ficam em menus, telas e tabelas separados.
4.  O servidor decide preço, estoque, frete, total e pagamento. O navegador só exibe e envia intenções (ids e quantidades).
5.  Arquivos pequenos, uma responsabilidade por arquivo.
6.  Sem IA no produto (sem recursos, textos, ícones ou rotas de IA).
2. Stack e estrutura do repositório
[LEGADO, mantido] TanStack Start, React 19, TypeScript em modo estrito, Supabase (Postgres, Auth, RLS), Tailwind 4, Zod. Armazenamento de imagens: escolher um provedor (R2 ou Supabase Storage). Testes: Vitest e Playwright.
src/
  routes/                  só compõem telas (rotas finas)
  features/
    products/              components, server, schema, hooks, tests
    categories/
    catalog-public/        vitrine, produto, busca, carrinho
    catalog-settings/      configurações do modo Catálogo
    storefront-settings/   configurações do modo Loja
    orders/  customers/  billing-reports/
    payments-store/        Mercado Pago da loja
    shipping/              Melhor Envio da loja
    platform-subscription/ assinatura do lojista na plataforma
    onboarding/  theme/  stock/
  shared/                  ui, utils, tipos do banco
  server/                  só servidor: clientes admin, cripto, webhooks
supabase/migrations/       única forma de alterar o banco
docs/                      este documento e decisões (ADRs)
ID
Regra
ARQ-01
Arquivo com até 300 linhas (componente até 250). Entre 200 e 300 é aviso; acima de 300 é falha.
ARQ-02
Função com até 50 linhas. Componente com no máximo 8 props.
ARQ-03
Rotas só compõem. Regra de negócio fica em features/*/server, nunca em componente.
ARQ-04
Uma feature não importa arquivos internos de outra; usa só o index público dela.
ARQ-05
Sem any, sem @ts-ignore, sem código morto ou comentado.
ARQ-06
Um provedor por assunto (um de pagamento, um de storage, um de e-mail).
ARQ-07
Banco só muda por migração versionada. Nenhum ajuste manual em produção.
ARQ-08
Código em inglês; textos para o usuário em PT-BR, centralizados em arquivo de mensagens.
ARQ-09
Configurações em colunas tipadas ou jsonb validado por Zod. Proibido blob solto sem schema (como o meta do legado).
ARQ-10
Cada menu do painel corresponde a uma feature e uma rota. Nenhuma tela mistura configuração de catálogo e de loja.
3. Multi-tenant (loja = tenant)
Todo dado de negócio pertence a uma loja (stores). Toda tabela de negócio tem store_id NOT NULL, índice e RLS.
Papéis (tabela store_members): owner, admin, editor, viewer. A função has_store_role(user, store, roles) é o único ponto de verificação. Admin da plataforma (você) é separado: tabela platform_admins, rotas em /platform, MFA obrigatório.
ID
Regra
DAD-01
RLS ativa em 100% das tabelas do schema public. Tabela nova sem policy não entra.
DAD-02
Policies e RPCs usam has_store_role. Nunca comparar colunas ad hoc. Lição do legado: uma RPC comparava stores.user_id, mas a coluna real era owner_user_id.
DAD-03
Relações entre tabelas devem pertencer à mesma loja (chave composta com store_id ou trigger). Ex.: produto e categoria de lojas diferentes são rejeitados pelo banco.
DAD-04
Dinheiro sempre em centavos inteiros.
DAD-05
Slug de produto e categoria é único por loja. Slug de loja é único global.
DAD-06
Existe teste automatizado de isolamento: usuário da loja A não lê nem escreve nenhuma linha da loja B, em nenhuma tabela.
DAD-07
O público nunca lê tabelas direto. Usa views ou RPCs public_* que expõem só colunas seguras de lojas ativas.
Endereços: slug.dominio e domínio próprio (verificação de DNS e certificado). Domínio é config da conta, não do catálogo.
4. Dois modos de venda: Catálogo e Loja Virtual
stores.sales_mode = catalog ou storefront. A Loja Virtual depende do plano (plans.allows_storefront). Trocar de modo não apaga dados: só muda menus e comportamento da loja pública.
Área
Catálogo
Loja Virtual
Produtos, categorias, variações, estoque
Compartilhado
Compartilhado
Clientes (mesma aba)
Compartilhado
Compartilhado
Pedidos (mesma aba)
Canal whatsapp
Canal storefront
Faturamento
Compartilhado
Compartilhado
Aparência (layout, cores, fontes)
Compartilhado
Compartilhado
Configurações do catálogo
Visível
Oculta
Configurações da loja
Oculta
Visível
Pagamento
Manual: o lojista confirma
Mercado Pago da loja, confirmado por webhook
Frete
Combinado no WhatsApp
Melhor Envio (ou retirada)
Status inicial do pedido
Pendente
Pendente até o webhook confirmar o pagamento
5. Menus do painel
A barra lateral é organizada por grupos. Cada grupo é uma pasta de feature (ARQ-10).
• Início: resumo de vendas, pedidos pendentes, estoque baixo, atalhos.
• Vendas: Pedidos, Clientes, Faturamento.
• Produtos: Produtos, Categorias, Variações (biblioteca de atributos e cores).
• Aparência: Layout, Cores e fontes, Logo e banners.
• Configurações do catálogo (só no modo Catálogo): Geral, Botões e visibilidade, Exibição dos produtos, Busca e ordenação, Pedido pelo WhatsApp, Compartilhamento, Marketing, Avançado.
• Configurações da loja (só no modo Loja Virtual): Geral, Pagamentos (Mercado Pago), Frete (Melhor Envio), Checkout, Políticas, Marketing, Avançado.
• Conta: Dados da loja, Domínio, Equipe, Plano e assinatura.
6. Modelo de dados
Todas as tabelas abaixo têm store_id (exceto as marcadas como da plataforma). Colunas padrão id, created_at, updated_at omitidas.
Loja e acesso
• stores: owner_user_id, name, slug (único), status (pending_payment, active, suspended, cancelled), sales_mode, plan_id, onboarding_completed_at, custom_domain.
• store_members: user_id, role.
• store_profile: logo_path, banner_path, contato (whatsapp, instagram, email), endereço (rua, cidade, UF, CEP), descrição.
• store_banners: path, link (validado, máx. 5 por loja), position.
• store_theme: layout_id, cor primária, secundária, fundo, texto, font_pair_id, card_style, button_style, border_radius.
• catalog_settings e storefront_settings: tabelas separadas, uma coluna por opção (seção 9).
Produtos
• categories: parent_id (2 níveis), name, slug, image_path, position, is_active.
• products: name, slug, description, price_cents, promotional_price_cents, cost_cents, pix_discount_percent, sku, barcode, stock_qty (mantido por trigger a partir de stock_movements), low_stock_threshold, min_quantity, has_variants, is_active, featured, position, specs (jsonb de pares rótulo e valor), effective_price_cents (coluna gerada: promocional ou preço).
• product_categories: product_id, category_id, is_primary. [NOVO] Substitui o products.category_id legado.
• product_images: storage_path, position (0 = capa), alt, size_bytes.
• attributes: name, position (único por loja). attribute_values: attribute_id, value, color_hex, position (único por atributo).
• product_variants: product_id, combination_name, sku, barcode, price_cents (nulo = usa o do produto), cost_cents, stock_qty, active, position, image_id.
• variant_attribute_values: variant_id, attribute_id, attribute_value_id, position.
• stock_movements: product_id, variant_id, delta, reason (initial, order_confirmed, order_reverted, manual_adjust, purchase), order_id, note.
Vendas
• customers: name, phone, whatsapp, email, document, notes, total_orders, total_spent_cents, last_order_at. Único por loja e telefone normalizado.
• orders: code (sequencial por loja), channel (whatsapp, storefront, manual), status, payment_status, customer_id, customer_name e customer_phone (snapshot), subtotal_cents, discount_cents, shipping_cents, total_cents, payment_method, notes, share_token, confirmed_at, paid_at, canceled_at, stock_debited_at.
• order_items: order_id, product_id, variant_id, name_snapshot, variant_snapshot, unit_price_cents, unit_cost_cents, qty, total_cents.
• order_events: order_id, type, from_status, to_status, actor (user, system, webhook), payload. Trilha de auditoria de cada pedido.
Pagamento e frete da loja (somente servidor; o navegador nunca lê)
• store_payment_accounts: provider (mercadopago), external_user_id, access_token_enc, refresh_token_enc, expires_at, status.
• payments: order_id, provider_payment_id (único), status, amount_cents, method, paid_at.
• webhook_events: provider, event_key (único), store_id, status, received_at, processed_at, payload.
• store_shipping_accounts: tokens criptografados do Melhor Envio. shipping_profiles: CEP de origem, medidas padrão. product_packages: peso e dimensões por produto ou variação. shipments: order_id, serviço, preço, código de rastreio, etiqueta, status.
Plataforma (sem store_id)
• plans: code, name, price_cents, max_products, max_images_per_product, max_storage_mb, allows_storefront.
• subscriptions: store_id, plan_id, provider_subscription_id, status (pending_payment, active, past_due, suspended, cancelled), current_period_end. subscription_events: event_key único, payload.
• platform_admins, audit_log.
7. Produto: campos e regras
[LEGADO] O cadastro é dividido em abas: Informações, Fotos, Preços, Estoque (só sem variações), Opções (tamanhos, cores e outras variações) e Publicar.
Campo
Regra
Nome
Obrigatório, mínimo 2 caracteres.
Slug (endereço do produto)
Gerado do nome, editável, único na loja.
Descrição
Texto simples. Nunca renderizar como HTML.
Categorias
Várias (N para N), uma principal. Só categorias da própria loja.
Preço
Obrigatório, em centavos, valor válido.
Preço promocional
Opcional. Deve ser menor que o preço.
Custo (quanto pagou)
Opcional. Usado no lucro estimado. Sem variações; com variações o custo é por variante.
Desconto no Pix (%)
Opcional, entre 0 e 100 (exclusivo).
Estoque, SKU, código de barras
Só sem variações. Com variações, valem os da variante.
Estoque mínimo / alerta de estoque baixo
Opcional.
Ativo, destaque, ordem na loja
Aba Publicar. Inativo some do público.
Fotos
Várias, a primeira é a capa, reordenáveis. Limite pelo plano.
Ficha técnica (specs)
Pares rótulo e valor, exibidos na página do produto.
Fotos: o navegador reduz antes de enviar (logo 768 px, banner 2400 px, produto 1800 px; JPEG e PNG; PNG animado e arquivos acima de 25 MB passam sem alteração). O servidor valida tipo real, tamanho e limite do plano (SEG-07).
Estoque: nunca se altera stock_qty direto. Toda mudança gera linha em stock_movements. Ao editar a quantidade, grava-se o delta com reason manual_adjust. Na criação, reason initial.
Variações [LEGADO, a parte mais valiosa]
1.  Há uma biblioteca de atributos da loja (Tamanho, Cor, etc.) com valores reutilizáveis. Cor aceita HEX por valor. Há atalhos para tamanhos e cores comuns e para atributo personalizado.
2.  No produto, o lojista marca quais atributos são “variação” e seleciona valores.
3.  “Gerar combinações” faz o produto cartesiano dos atributos de variação, na ordem definida na tela. Nome da combinação: valores unidos por “ / ”.
4.  A geração é incremental: variantes existentes são preservadas (id, estoque, preço, SKU); só entram as combinações novas; clicar duas vezes não duplica; a comparação ignora maiúsculas e espaços.
5.  Remoção é explícita. Lição do legado: um salvamento que apagava o que não vinha no payload destruía variantes. A RPC de salvar recebe a lista de variantes e a lista removed_variant_ids.
6.  Cada variante tem: preço próprio (vazio usa o do produto), custo, estoque, SKU, código de barras, ativa, ordem e foto escolhida da galeria do produto.
7.  Na vitrine, o cliente escolhe a variação e vê preço, estoque e foto daquela combinação. Variante sem estoque aparece indisponível.
ID
Regra
PRD-01
Criar ou editar produto (produto, categorias, variantes, estoque inicial) é uma operação atômica no servidor (RPC ou transação). O legado fazia vários passos no navegador com rollback manual.
PRD-02
Upload de fotos é separado e idempotente. Falha de foto não derruba o produto e avisa o lojista.
PRD-03
Com variações, o estoque exibido do produto é a soma das variantes ativas.
PRD-04
Limites do plano (produtos, fotos por produto, armazenamento) são validados no servidor.
Lista de produtos [LEGADO]: busca, filtro por status e categoria, ordenação (ordem, nome, preço, mais novos) e paginação feitas no servidor; seleção em massa. Ações em massa: definir categoria, aplicar desconto %, ajustar preço por % (aumentar ou diminuir), preço fixo, ativar ou desativar, ajustar estoque (somar, subtrair, definir) e excluir com confirmação digitada. Duplicar produto copia dados, variantes e fotos.
8. Categorias
Dois níveis (categoria e subcategoria), com imagem opcional, ordem, ativa ou não. Um produto pode estar em várias categorias. Excluir categoria não exclui produtos. Banco rejeita vínculo entre lojas diferentes (DAD-03).
9. Catálogo público e configurações
Rotas: /{loja} (vitrine), /{loja}/p/{produto}, /{loja}/c/{categoria}, carrinho e finalização. Domínio próprio aponta para as mesmas rotas. Loja suspensa mostra página de aviso, nunca produtos.
Funcionalidades da vitrine [LEGADO]: carrossel de banners (até 5, link opcional validado); busca com várias palavras (todas devem aparecer: “camiseta preta”) e sugestões enquanto digita; filtro por categoria; ordenação (relevância, menor preço, maior preço, novidades, destaque); paginação por lotes; card com foto de capa, preço, preço promocional, selo de promoção, desconto Pix, parcelas, cores disponíveis e “esgotado”; página do produto com galeria, escolha de variação, ficha técnica e produtos relacionados; compartilhar; favoritos (guardados no aparelho); barra promocional e contagem regressiva; botão flutuante de WhatsApp; SEO e Open Graph por produto.
Cache público: pode existir, mas deve ser invalidado ao alterar produto, tema ou status da loja, e nunca servir loja suspensa (SEG-16).
9.1 Configurações do catálogo (modo Catálogo)
[LEGADO] Todo o antigo “Centro de Controle Avançado” e configurações públicas, exceto IA, em uma tela por grupo:
• Geral: nome, descrição, WhatsApp, Instagram, endereço, informações extras.
• Botões e visibilidade: mostrar WhatsApp, mostrar “Adicionar”, texto do botão (até 40 caracteres), layout dos botões (ambos, só WhatsApp, só carrinho), esconder preço, esconder botão.
• Exibição dos produtos: produtos por linha no desktop (2 a 5) e no tablet (1 a 3), estilo do card (limpo, com borda, com sombra), mostrar preço, descrição, estoque, selo de promoção, relacionados, esgotados, código do produto, favorito. Celular sempre em 2 colunas.
• Busca e ordenação: busca ativa, sugestões, ordenação padrão.
• Pedido pelo WhatsApp: carrinho ativo, vários produtos, alterar quantidade, observação, guardar carrinho, pedir dados antes de enviar (nome, telefone, observação), pedido mínimo por valor ou itens com mensagem própria, número do WhatsApp e modelo da mensagem com as variáveis {{nome_cliente}}, {{produtos}}, {{quantidade}}, {{valor_total}}, {{observacao}}.
• Compartilhamento: botão ativo, mensagem do catálogo ({{nome_loja}}, {{link_catalogo}}), mensagem do produto ({{nome_produto}}, {{preco}}, {{link_produto}}).
• Marketing: barra promocional, contagem regressiva, IDs de pixel (Facebook, Google Analytics, TikTok).
• Avançado: desconto Pix da loja, parcelas máximas (2 a 12).
• [NOVO] Removido: campos de script livre (head e body) do legado. Só IDs de pixel (SEG-09).
9.2 Configurações da loja (modo Loja Virtual)
• Geral: nome, contato, endereço, horário.
• Pagamentos: conectar Mercado Pago da loja (OAuth), métodos aceitos (Pix, cartão), desconto Pix, parcelas, prazo de validade do Pix.
• Frete: conectar Melhor Envio, CEP de origem, embalagem padrão, serviços habilitados, frete grátis acima de um valor, retirada na loja.
• Checkout: dados obrigatórios do cliente (nome, telefone, e-mail, CPF ou CNPJ, endereço), reserva de estoque durante o pagamento.
• Políticas: trocas, privacidade, termos.
• Marketing e Avançado: como no catálogo, nos itens que se aplicam.
10. Pedidos, clientes e faturamento (iguais para os dois modos)
Os dois modos gravam nas mesmas tabelas e aparecem nas mesmas abas. O que muda é o canal do pedido e como o pagamento é confirmado.
Estados. orders.status: pending, confirmed, preparing, shipped, delivered, canceled. orders.payment_status: pending, paid, failed, refunded.
Fluxo do Catálogo (WhatsApp)
1.  O cliente finaliza o carrinho. O navegador envia só produto, variação e quantidade (mais nome e telefone, se a loja pedir).
2.  O servidor valida loja ativa, produtos, variações e estoque, recalcula os preços (promoção e desconto Pix) e cria o pedido: canal whatsapp, status pending, payment_status pending. Cria ou atualiza o cliente.
3.  O servidor monta a mensagem com o modelo da loja e devolve o link do WhatsApp. O cliente abre a conversa.
4.  Em Pedidos o lojista vê Pendente. Ao confirmar (confirmed), o estoque é baixado. Ele pode marcar como pago manualmente (com o método) e avançar o status. Ao cancelar, o estoque volta se já tinha sido baixado.
Fluxo da Loja Virtual
1.  O cliente informa dados e endereço, escolhe o frete (cotação Melhor Envio) e a forma de pagamento.
2.  O servidor recalcula tudo (itens, desconto, frete), cria o pedido (canal storefront, pending, payment pending), reserva o estoque por um prazo e cria o pagamento na conta Mercado Pago da loja.
3.  O cliente paga (Pix ou cartão).
4.  O webhook do Mercado Pago chega e é validado (SEG-05). O servidor confirma o pagamento na API do provedor e só então marca payment_status paid, status confirmed, paid_at, baixa definitiva do estoque e registra o evento.
5.  O lojista gera a etiqueta; com o rastreio o status vira shipped; na entrega, delivered.
6.  Pix expirado ou pagamento recusado: payment_status failed, pedido canceled, reserva liberada. Reembolso: refunded e o estoque volta.
ID
Regra
PED-01
O cliente nunca envia preço, desconto, frete, total ou status. Tudo isso é calculado no servidor.
PED-02
Todo item grava snapshot (nome, variação, preço, custo). Mudanças posteriores no produto não alteram pedidos antigos.
PED-03
Toda mudança de status grava uma linha em order_events com o autor (lojista, sistema ou webhook).
PED-04
Baixa de estoque é idempotente: só ocorre se stock_debited_at estiver vazio; a reversão só se estiver preenchido.
PED-05
As transições válidas ficam numa única máquina de estados em orders/server. Nenhuma tela ou webhook altera status fora dela.
PED-06
Criação pública de pedido tem rate limit (legado: 30 pedidos a cada 10 minutos por IP e loja, com o IP guardado só como hash), máximo de 50 itens e 999 unidades por item.
PED-07
Pedido mínimo (valor ou itens) é validado no servidor, não só na tela.
Clientes (uma aba para os dois modos): único por loja e telefone normalizado; totais (pedidos, gasto, último pedido) atualizados automaticamente; busca; detalhe com histórico de pedidos e anotações; exportação em CSV.
Pedidos (tela): lista com filtros (status, pagamento, canal, período, busca); detalhe com itens, cliente, linha do tempo (order_events) e ações; criar pedido manual; link de compartilhamento do pedido (share_token longo e revogável).
Faturamento: receita dos pedidos pagos ou confirmados, número de pedidos, ticket médio, custo e lucro estimado (a partir do snapshot de custo), por período e por canal, produtos mais vendidos. Telas só de leitura, alimentadas por views ou RPCs agregadas. O Início mostra o resumo.
Cupons e promoções [LEGADO, fase 2]: percentual, valor fixo, leve X pague Y, segunda unidade com desconto, frete grátis; escopo loja, categoria ou produto; cupom com limite de uso e validade.
11. Pagamentos: duas camadas separadas
O Mercado Pago aparece em dois lugares diferentes. Código, credenciais e tabelas são separados (ARQ-10, SEG-01).
11.1 Assinatura da plataforma (lojista paga para você)
• Usa a conta Mercado Pago da plataforma. Credenciais ficam em variáveis de ambiente do servidor.
• Feature platform-subscription, tabelas plans, subscriptions, subscription_events.
• Fluxo: cadastro, escolha do plano, checkout, webhook, loja vai de pending_payment para active, onboarding.
• Estados: pending_payment, active, past_due (com prazo de carência), suspended, cancelled.
• Suspensão bloqueia a loja pública e invalida o cache, mas não apaga dados. Reativar restaura tudo.
• Os limites do plano (produtos, fotos por produto, armazenamento, Loja Virtual) são aplicados no servidor.
11.2 Pagamento da loja (cliente paga para o lojista)
• Cada loja conecta a própria conta Mercado Pago por OAuth. O dinheiro cai na conta do lojista.
• Feature payments-store. Tokens ficam em store_payment_accounts, criptografados, com renovação automática antes de expirar. Nunca vão ao navegador.
• Todo pagamento é criado com a credencial da loja do pedido, com external_reference igual ao id do pedido e valor vindo do banco.
ID
Regra
PAG-01
Um endpoint de webhook por camada (plataforma e loja). Cada um valida a assinatura do provedor, registra em webhook_events e responde rápido; o processamento é separado.
PAG-02
Idempotência: event_key único. Evento repetido ou fora de ordem não duplica baixa de estoque nem muda status para trás.
PAG-03
O webhook não é confiável sozinho: o servidor consulta o pagamento na API com o token da loja e confere status, valor e external_reference antes de marcar como pago.
PAG-04
Pagamento de uma loja nunca altera pedido de outra loja (identificar a loja pela conta conectada e conferir o pedido).
PAG-05
Se a loja desconectar o Mercado Pago, a Loja Virtual não aceita novos pagamentos e o painel avisa.
PAG-06
Conciliação: rotina periódica reconsulta pagamentos pendentes antigos para corrigir webhooks perdidos.
Antes de implementar, confirmar na documentação oficial vigente do Mercado Pago os detalhes de OAuth (escopos e renovação), formato da assinatura dos webhooks e métodos de assinatura recorrente.
12. Frete: Melhor Envio (por loja)
• Cada loja conecta a própria conta (OAuth). Tokens criptografados, só no servidor (SEG-06).
• Cotação com CEP de origem da loja, CEP do cliente e pacotes do carrinho (peso e dimensões por produto ou variação, com padrão da loja).
• O cliente escolhe o serviço; o servidor recalcula o frete ao criar o pedido (PED-01).
• Após o pagamento confirmado: gerar etiqueta (usa o saldo da conta da loja), salvar o rastreio no pedido, atualizar para shipped e delivered.
• Falha da API não impede o pedido: se habilitado, cai para “a combinar” ou retirada.
• Também confirmar na documentação oficial do Melhor Envio o fluxo atual de OAuth, cotação e compra de etiqueta.
13. Onboarding (depois do pagamento)
Dispara quando a loja fica active e onboarding_completed_at está vazio. O rascunho é salvo a cada passo e retomável de onde parou. A prévia ao vivo usa o mesmo componente da loja pública, alimentado com os dados do rascunho. Ao publicar, tudo é aplicado numa única transação.
Passo
Conteúdo
1. Marca
Nome da loja, o que vende em uma frase, logo (ou “depois”), banner.
2. Como vender
Catálogo ou Loja Virtual (se o plano permitir).
3. Layout
Escolher entre 4 layouts, com prévia.
4. Cores
Paletas prontas ou personalizar as 4 cores. Contraste validado.
5. Fontes
Pares de fontes curados, com prévia dos títulos e textos.
6. Contato
WhatsApp com DDD (obrigatório no Catálogo). No modo Loja, conectar Mercado Pago e Melhor Envio, podendo pular e fazer depois.
7. Primeiro produto
Cadastro guiado (pode pular).
8. Revisão
Resumo e botão Publicar. Mostra o link da loja.
[LEGADO] O onboarding atual tem 8 passos (Marca, Layout, Organização, Rodapé, Cores, Fontes, Como vender, Revisão), paletas (Elegante, Moderna, Natural, Luxo e outras) e pares de fonte: Inter; Outfit e Inter; Poppins e Inter; Montserrat e Inter; Playfair Display e Inter; Playfair Display e Montserrat; Outfit e Poppins; Montserrat e Outfit.
14. Layouts e tema
Tema é um conjunto de tokens: 4 cores (primária, secundária, fundo, texto), par de fontes, raio de borda, estilo do card (limpo, borda, sombra) e estilo dos botões (preenchido, contorno, arredondado).
Os 4 layouts são componentes de apresentação sobre os mesmos dados, nunca cópias da lógica. Nomes e visual finais a definir com a skill de design:
1.  Vitrine densa: muitos produtos por linha (4 a 5), foco em volume e busca rápida.
2.  Editorial: cards grandes, foto vertical, mais espaço, estilo revista.
3.  Minimalista: espaço em branco, tipografia protagonista, sem bordas.
4.  Loja: busca em destaque, departamentos de categorias e carrinho com visual de e-commerce (modo Loja Virtual, mas pode servir ao Catálogo).
ID
Regra
LAY-01
Trocar de layout não altera dados e preserva as demais configurações.
LAY-02
Prévia do onboarding, prévia das configurações e loja pública usam o mesmo componente.
LAY-03
Contraste mínimo WCAG AA entre texto e fundo, validado ao escolher cores.
LAY-04
Fontes carregadas com font-display swap e fallback. Sem ícones, textos ou estilos com aparência genérica de IA.
LAY-05
Mobile primeiro. Imagens com tamanho definido (sem salto de layout) e carregamento tardio.
15. Segurança (requisitos verificáveis)
Objetivo: nada manipulável no navegador, nenhum segredo exposto e nenhuma loja acessando dado de outra.
ID
Regra
SEG-01
Segredos só no servidor. No navegador vão apenas a URL e a anon key do Supabase. service_role, tokens do Mercado Pago e Melhor Envio, segredos de webhook e chaves de criptografia vivem em variáveis sem prefixo público. O build falha se o bundle do cliente contiver padrões de chave (teste de bundle e gitleaks no CI).
SEG-02
Autorização no servidor em toda server function: sessão, depois loja, depois papel (has_store_role). Nunca confiar em store_id vindo do cliente sem verificar o vínculo.
SEG-03
RLS em todas as tabelas, com testes de isolamento entre lojas (DAD-06). service_role só em server/ e jobs.
SEG-04
Preço, desconto, frete, total, estoque e status de pagamento são decididos no servidor (PED-01).
SEG-05
Webhooks: validar assinatura, conferir na API do provedor, idempotência, verificar valor e referência, registrar tudo (PAG-01 a PAG-03).
SEG-06
Tokens de terceiros criptografados em repouso (AES-256-GCM com chave fora do banco, ou Supabase Vault), com rotação. Nunca em log, nunca devolvidos por API, nunca em cache público.
SEG-07
Toda entrada validada com Zod. Upload valida tipo real (magic bytes), tamanho e limite do plano; o nome do arquivo é gerado pelo servidor e o caminho inclui o store_id.
SEG-08
Rate limit e proteção anti-bot (por exemplo Cloudflare Turnstile) em cadastro, login, pedido público, cotação de frete e upload.
SEG-09
XSS: textos como texto; sem dangerouslySetInnerHTML sem sanitização; sem script livre configurável pelo lojista (só IDs de pixel); CSP restritiva; cabeçalhos HSTS, X-Content-Type-Options, Referrer-Policy e frame-ancestors.
SEG-10
Autenticação: e-mail verificado, senha forte, cookies de sessão HttpOnly e Secure, recuperação de senha segura, MFA obrigatório para platform_admins.
SEG-11
Admin da plataforma isolado em /platform, com audit_log de toda ação sensível.
SEG-12
LGPD: guardar só o necessário, sem dados pessoais em log, exportação e exclusão de cliente sob pedido, política de retenção.
SEG-13
Dependências: lockfile, npm audit e osv-scanner no CI, atualizações automáticas revisadas. Skills, MCPs e pacotes de terceiros são lidos antes de instalar.
SEG-14
Erros ao cliente são genéricos. Stack e detalhes só no log do servidor, sem segredos.
SEG-15
CORS restrito, proteção contra CSRF nas mutações, share_token longo, aleatório e revogável.
SEG-16
Cache público nunca guarda dado privado e é invalidado ao suspender a loja.
SEG-17
Qualquer busca de URL informada pelo usuário (ex.: importar imagem) usa lista de domínios permitidos (anti SSRF).
SEG-18
Backups automáticos com restauração testada. Migrações revisadas antes de produção.
16. Qualidade e roteiro de revisão do agente
O agente revisor deve rodar, nesta ordem, e entregar relatório com ID da regra, arquivo e linha, severidade (crítica, alta, média, baixa) e correção sugerida:
1.  Tamanho: listar arquivos acima de 200 e de 300 linhas (ARQ-01) e funções acima de 50 linhas.
2.  Estrutura: imports entre features (ARQ-04), lógica de negócio em componentes (ARQ-03), uso de any (ARQ-05), mistura de configurações de catálogo e loja (ARQ-10).
3.  Banco: tabelas sem RLS ou sem store_id (DAD-01), policies fora de has_store_role (DAD-02), teste de isolamento passando (DAD-06).
4.  Segredos: procurar chaves no repositório, no histórico git e no bundle do cliente (SEG-01).
5.  Servidor manda: confirmar que pedido, frete e pagamento nunca aceitam valor do cliente (PED-01, SEG-04) e que cada server function verifica sessão, loja e papel (SEG-02).
6.  Webhooks: assinatura, conferência na API e idempotência (PAG-01 a PAG-03).
7.  Entrada e saída: validação Zod, uploads, XSS, CSP, rate limit (SEG-07 a SEG-09).
8.  Testes e CI: typecheck com 0 erros, lint com 0 erros, testes dos fluxos críticos, gitleaks, osv-scanner e build.
Fluxos críticos com teste obrigatório: criar produto com variações; gerar combinações duas vezes sem duplicar; pedido do Catálogo vira Pendente; pedido da Loja só vira pago após webhook validado; webhook duplicado e fora de ordem; cancelamento devolve estoque; usuário da loja A não acessa a loja B; loja suspensa some do público.
17. Fora de escopo na versão 1
IA em qualquer forma; WhatsApp CRM e automações; a área control do sistema atual (laboratório, auditorias, migrações internas); PDV, compras, fornecedores e despesas; white-label e revenda; importação em massa por planilha ou ZIP; cupons e promoções (fase 2); avaliações de produto. O admin da plataforma começa mínimo: lojas, planos, assinaturas e suspensão.
18. Fases de construção
Fase
Entrega
0. Fundação
Repositório, CI, CLAUDE.md com as regras ARQ e SEG, autenticação, multi-tenant, RLS e teste de isolamento.
1. Produtos
Categorias, atributos, produtos, variações, fotos, estoque, lista e ações em massa.
2. Vitrine
Tema, 4 layouts, catálogo público, busca, produto, carrinho, configurações do catálogo.
3. Vendas
Pedidos, clientes e faturamento no modo Catálogo (WhatsApp, pendente).
4. Plano e onboarding
Assinatura Mercado Pago da plataforma, suspensão, onboarding de 8 passos.
5. Loja Virtual
Configurações da loja, Mercado Pago da loja, checkout, webhook, Melhor Envio.
6. Endurecimento
Revisão de segurança completa, teste de carga, migração dos clientes do sistema atual.
7. Fase 2
Cupons e promoções, importação em massa, extras.
A migração dos clientes atuais é um script à parte, feito só depois que o schema novo estiver estável (o legado tem 117 tabelas, a maioria não migra).
19. Skills sugeridas
19.1 Segurança
Nenhuma skill sozinha garante segurança. A combinação abaixo cobre revisão de código, modelagem de ameaças e geração segura. Foram localizadas em repositórios do GitHub; a maioria é pequena e mantida por poucas pessoas, então leia cada SKILL.md e script antes de instalar.
Skill ou repositório
Para que serve neste projeto
/security-review (comando nativo do Claude Code)
Revisão rápida de segurança das mudanças pendentes antes de cada merge.
netresearch/security-audit-skill
Padrões de auditoria com OWASP Top 10, CWE e pontuação CVSS. Use a parte universal; as verificações de PHP e TYPO3 não se aplicam.
Securability-Engineering/securable-claude-plugin
Gera código já com restrições de segurança (OWASP FIASSE) e revisa. Bom para usar enquanto constrói.
natolitech/security-skill
Dois comandos: revisão de segurança e modelagem de ameaças. Útil para o desenho de webhooks, tokens e isolamento entre lojas. Repositório muito pequeno, revise antes.
briiirussell/cybersecurity-skills
Padrões de busca alinhados a OWASP e NIST e modelos de relatório.
versoxbt/claude-initial-setup
Agente security-reviewer, guia de validação de entrada e hooks contra vazamento de segredos.
Não recomendo olanokhin/agent-security-skill: é focada em riscos de IA (LLM, RAG, agentes) e o projeto não terá IA.
Ferramentas automáticas (mais confiáveis que qualquer skill, devem rodar no CI): gitleaks (segredos), Semgrep (padrões inseguros), osv-scanner ou npm audit (dependências), o verificador de segurança do Supabase (RLS) e testes pgTAP ou Vitest de isolamento entre lojas.
19.2 Código e visual
• Estrutura e qualidade: obra/superpowers (planejar, testar, revisar) e vercel-labs/agent-skills (react-best-practices, composition-patterns).
• Visual e UX: anthropics/skills frontend-design (direção visual), nextlevelbuilder/ui-ux-pro-max-skill (sistema de design, paletas e fontes), bencium controlled UX designer (painel administrativo), vercel-labs web-design-guidelines (revisão de UX e acessibilidade) e accesslint (contraste).
• Pagamentos: não há skill confiável conhecida. Criar uma skill própria (skill-creator) com as regras PAG-01 a PAG-06 e links da documentação oficial.
• Instalar poucas de cada vez. Skills demais se contradizem.