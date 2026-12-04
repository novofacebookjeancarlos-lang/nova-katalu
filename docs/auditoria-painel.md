# Auditoria do painel do lojista

A primeira etapa cobre a base de produtos, estoque e catálogo. O inventário abaixo foi extraído das rotas autenticadas do ZIP. A lista indica cobertura por área. Cada fluxo ainda precisa de verificação de paridade na interface.

| Área | Estado nesta revisão | Pendências de paridade |
|---|---|---|
| Produtos e variações | Editor, foto principal, combinações de tamanho e cor, foto, preço e estoque por variação | Atributos livres, SKU, filtros, importação, promoções, ordenação e fluxos avançados do legado |
| Categorias | Cadastro, edição, exclusão de categorias sem produtos e vínculo ao produto | Ordenação e múltiplas categorias |
| Configuração e publicação | Identidade básica, logo, cor, tipografia, layout, WhatsApp e publicação | Domínio, banners, regras e opções avançadas |
| Vitrine | Busca, foto e estoque da seleção, carrinho | Paridade visual e funcional completa, filtros e compatibilidade de URLs |
| Pedidos e clientes | Consulta de pedidos | Gestão de pedidos, clientes, segmentos e vendas |
| Compras e estoque | Estoque unitário por variação | Compras, fornecedores e movimentações de estoque |
| Financeiro e relatórios | Cobrança SaaS na base existente | Financeiro do lojista, relatórios, visitas e histórico |
| Marketing e serviços | Inventariado | Campanhas, cupons, tarefas, IA e suporte |

## Imagens no Cloudflare

O envio do painel usa R2 via S3 com aws4fetch, seguindo a integração do legado. Configure no Worker o bucket da nova plataforma, credenciais restritas a esse bucket e a URL HTTPS pública. As variáveis estão em `.env.example`. Imagens antigas continuam acessíveis pelos endereços já gravados. A gravação e a leitura pelo domínio público exigem validação no Worker configurado.

## Rotas no legado

```text
_app.agente-ia.tsx
_app.billing.tsx
_app.categories.tsx
_app.checkout.tsx
_app.clientes.$customerId.tsx
_app.clientes.segmentos.tsx
_app.clientes.tsx
_app.compartilhar.tsx
_app.compras.$purchaseId.tsx
_app.compras.fornecedores.tsx
_app.compras.index.tsx
_app.compras.nova.tsx
_app.compras.relatorios.tsx
_app.compras.tsx
_app.configurar.categorias.tsx
_app.configurar.identidade.tsx
_app.configurar.index.tsx
_app.configurar.loja.tsx
_app.configurar.produtos.tsx
_app.configurar.publicar.tsx
_app.configurar.tsx
_app.dashboard.tsx
_app.financeiro.clientes.tsx
_app.financeiro.contas-pagar.tsx
_app.financeiro.contas-receber.tsx
_app.financeiro.custos.tsx
_app.financeiro.despesas.tsx
_app.financeiro.estoque.tsx
_app.financeiro.fluxo.tsx
_app.financeiro.index.tsx
_app.financeiro.produtos.tsx
_app.financeiro.receber.tsx
_app.financeiro.resultados.tsx
_app.financeiro.tsx
_app.historico.tsx
_app.ia.tsx
_app.importar.tsx
_app.inicio.tsx
_app.loja-virtual.clientes.tsx
_app.loja-virtual.index.tsx
_app.loja-virtual.integracoes.tsx
_app.loja-virtual.pedidos.tsx
_app.loja-virtual.tsx
_app.marketing.campanhas.$id.tsx
_app.marketing.campanhas.index.tsx
_app.marketing.campanhas.nova.tsx
_app.marketing.cupons.tsx
_app.marketing.tsx
_app.products.$productId.tsx
_app.products.ai-setup.tsx
_app.products.ai.tsx
_app.products.bulk-import.tsx
_app.products.index.tsx
_app.products.new.tsx
_app.relatorios.tsx
_app.settings.account.tsx
_app.settings.avancado.tsx
_app.settings.catalog.tsx
_app.settings.contact.tsx
_app.settings.design.tsx
_app.settings.domain.tsx
_app.settings.index.tsx
_app.settings.loja-virtual.tsx
_app.settings.loja.tsx
_app.settings.plano.tsx
_app.settings.promocoes.tsx
_app.settings.rules.tsx
_app.settings.tsx
_app.settings.variacoes.tsx
_app.suporte.tsx
_app.tarefas.tsx
_app.tsx
_app.vendas.tsx
_app.vendas_.nova.tsx
_app.visitas.tsx
```

## Visual da nova base

Home e entrada do painel reestruturadas com referência direta à Katálu. A imagem da home é uma captura da loja demo do legado e está identificada na legenda. Menu, ações e estado de acesso usam ícones Lucide e tokens de cor. Build, TypeScript e testes locais passaram. A revisão visual do editor autenticado segue pendente.

## Painel autenticado e produtos

O painel usa a lista de produtos da Katálu como referência. Nesta revisão, a lista tem pesquisa, filtros por categoria e visibilidade, ordenação, fotos, preço e estoque. Ações incluem editar, duplicar e alternar visibilidade. O editor usa reais e mantém fotos e estoque por variação. Categorias, pedidos, configuração e prévia têm seções próprias. Os componentes manuscritos alterados do painel têm até 100 linhas cada.

TypeScript, testes locais e build passaram. A jornada autenticada, a revisão em navegador e o upload no R2 ainda precisam de validação. Importação, SKU, promoções, estoque avançado e demais fluxos do inventário continuam pendentes.

## SKU e estoque

SKU de produto e variação, código de barras e busca por identificador implementados. O painel registra entradas e saídas manuais com motivo e saldo final. Os testes locais verificam a gravação dos códigos, isolamento de lojas, saldo insuficiente e histórico. O histórico cobre movimentos feitos pela seção Estoque. A importação do backup legado continua pendente.

Pedidos mostram comprador, total, itens e situação. A confirmação de pedidos WhatsApp desconta o estoque em uma transação e grava o movimento. O teste local verifica a baixa única mesmo com confirmação repetida. A confirmação de pedido online segue vinculada à futura integração de pagamento.

## Importação de catálogo

O painel aceita ZIP no formato documentado Katálu v1 e JSON sem fotos. A importação cria produtos, reaproveita categorias de mesmo nome e preserva SKU, códigos de barras, visibilidade, estoque e variações. Fotos são enviadas ao R2 antes da gravação em uma transação. Um recibo por loja e arquivo impede nova gravação do mesmo backup. Limites de 100 produtos e 25 MB por arquivo. Promoções, metadados da categoria e sinônimos do importador legado seguem pendentes. A leitura do ZIP, a reversão transacional e a repetição do arquivo foram verificadas localmente. O upload autenticado em homologação ainda precisa de validação.

## Promoções, banner e atributos

O editor e o importador permitem preço promocional abaixo do preço normal. A vitrine e o pedido usam o mesmo preço, com precedência para o preço específico da variação. A configuração da vitrine aceita banner com envio pelo R2. O editor de variações aceita um eixo personalizado além de tamanho e cor.

O Worker serve os arquivos públicos do catálogo a partir do prefixo da Vitrina no R2. O deploy do Worker de homologação usa `--keep-vars` para preservar as variáveis configuradas no painel.

## Fundação e cancelamento de pedidos

- ARQ-03 e ARQ-04. O módulo de pedidos expõe um ponto de entrada em `src/features/orders/index.ts`. Os demais módulos ainda aguardam reorganização.
- ARQ-07. A migração remota `public_catalog_category` corresponde à versão local `202612010001_public_catalog_category.sql`. O teste local reconstrói o banco a partir do Git e verifica o nome da categoria na projeção pública.
- PED-01 e DAD-06. Cancelamento de pedido WhatsApp confirmado devolve estoque uma vez. Pedido ainda sem confirmação não exige ajuste. O teste local verifica repetição, histórico e bloqueio entre lojas.
- SEG-01 e SEG-13. O workflow de qualidade verifica histórico Git, tipos, testes, build, padrões de segredos no pacote público e a interface. A execução do workflow remoto deve ser verificada no GitHub.
- SEG-09 e SEG-12. A skill de privacidade foi adicionada. O código atual usa a sessão do Supabase no armazenamento local. Banner, preferências de cookies e revisão comercial da política continuam pendentes.

## Clientes e faturamento

Clientes tem cadastro, busca por nome, edição e exclusão de contatos por loja. Telefone, quando informado, é único dentro da loja. A lista mostra até 100 resultados por busca. Pedidos existentes continuam com o nome registrado no momento da compra. Vínculo de pedidos a contatos e exportação de dados seguem pendentes.

Faturamento apresenta valor bruto, número de pedidos e ticket médio por período e canal. Considera pedidos WhatsApp confirmados e online pagos, com cancelados fora do agregado. Custos, lucro e integração online completa seguem pendentes. Os testes locais cobrem DAD-03, DAD-04, DAD-06 e SEG-12 para unicidade por loja, leitura e alterações isoladas e total antes e depois do cancelamento.

## Contatos vinculados, exportação e margem

- DAD-03. O lojista vincula explicitamente contatos aos pedidos; o banco rejeita vínculos de outras lojas. Excluir um contato remove o vínculo e preserva o pedido.
- SEG-12. O CSV inclui nome, telefone e e-mail da loja selecionada. O arquivo é preparado no navegador com proteção contra fórmulas em células.
- DAD-04 e PED-01. O custo unitário é opcional. O servidor captura o custo total no momento da criação do pedido. A margem bruta usa pedidos pagos ou confirmados e exclui cancelados. Pedidos antigos ou sem custo continuam no faturamento e ficam fora da margem. Taxas, frete e impostos não entram nessa estimativa.


## Comparação com o Supabase legado em 01/12/2026

Leitura dos catálogos do PostgreSQL e inventário de Edge Functions dos dois projetos. Os totais abrangem tabelas, políticas e rotinas no esquema `public`, buckets no esquema `storage` e histórico de migrações aplicado. RLS habilitada é um indicador de configuração. A equivalência de acesso precisa ser verificada por papel e por loja (DAD-01 e DAD-06).

| Indicador | Katálu legada | Nova Katálu |
|---|---:|---:|
| Tabelas públicas | 181 | 13 |
| Tabelas públicas com RLS ativa | 181 | 13 |
| Políticas no esquema público | 219 | 18 |
| Rotinas SQL no esquema público | 243 | 21 |
| Migrações aplicadas | 268 | 15 |
| Buckets Supabase Storage | 8 | 1 |
| Edge Functions implantadas | 1 | 0 |

| Frente | Equivalência e lacuna |
|---|---|
| Loja e acesso | Nova tem lojas, assinatura e administrador da plataforma. Legado tem equipe e permissões (`store_users`), planos, licenças, flags e domínio próprio. Fechar papéis de equipe, configuração tipada e domínio conforme a fase (DAD-02). |
| Produtos | Nova tem produtos, categorias, variantes, fotos, SKU, custo, promoção simples e ajustes de estoque. Legado tem múltiplas categorias por produto, biblioteca de atributos por loja, imagens como registros próprios e regras de compra. Priorizar os contratos compartilhados e a migração de relações (DAD-03). |
| Vitrine | Nova já publica catálogo com tema, categorias e banner. Legado tem visitas, cupons, campanhas, promoções por regras e domínios. Priorizar configurações específicas do Catálogo e compatibilidade de URLs (DAD-07). |
| Vendas | Nova tem pedidos WhatsApp, baixa e devolução, contatos vinculados e margem bruta. Legado tem itens normalizados e financeiro ampliado. Preservar snapshots, estados de pedido e histórico no piloto. Compras, PDV, contas a pagar e despesas ficam fora da primeira versão. |
| Assinaturas | Nova tem um fluxo SaaS no Asaas Sandbox. Legado tem múltiplos modelos de assinatura, pagamento, eventos e uma Edge Function administrativa. Mapear quais registros representam assinaturas vigentes antes de migrar. |
| Loja Virtual | Legado tem conexões de pagamento, estados OAuth, cotações, volumes, remessas e checkout. A nova base tem pedido online pendente. Pagamento do comprador, frete e webhooks ficam na fase Loja Virtual. |
| Arquivos e operação | Legado tem buckets de imagens, logos, banners, importação, backups e módulos internos. Nova serve uploads pelo Cloudflare R2. O piloto precisa validar referências, permissões, leitura e restauração. |
| Fora do lançamento | IA, automações internas de WhatsApp, afiliados, white-label, PDV e outros módulos fora do escopo definido na especificação. |

Ordem sugerida para o modo Catálogo: validar papéis e isolamento, completar configurações e relações de catálogo, homologar ciclo SaaS e privacidade, depois ensaiar uma migração com uma loja e comparar produtos, mídia, pedidos, contatos e estado da assinatura. Esta comparação não valida cada política, rotina, integração externa ou backup em execução.

## Aparência do lojista

- Entregue na rota `/painel?secao=configuracao`. A tela separa layout, logo e banner, cor, tipografia e dados da loja. A prévia lateral usa o rascunho e os produtos visíveis. A publicação reutiliza a operação existente (ARQ-03 e ARQ-10).
- Verificado localmente com Chromium e dados fictícios em 1440 e 390 px. Os testes confirmam a atualização da prévia, a navegação, a ausência de rolagem lateral e de alertas axe na tela. Build, TypeScript e testes de banco também passaram.
- A prévia é resumida. A reprodução fiel de todos os layouts e a aplicação do padrão às demais telas ficam pendentes.

## Varredura estática de segurança — 04/12/2026

| ID | Arquivo e linha de origem | Severidade revisada | Evidência e ação |
| --- | --- | --- | --- |
| SEG-06 | `src/features/commerce/oauth-crypto.server.ts:32` | Informativa | A leitura já exigia uma tag AES-GCM de 16 bytes. O decifrador passou a exigir o mesmo tamanho explicitamente e mantém o formato gravado. |
| SEG-07 | `src/features/control/r2-inventory.ts:1` | Informativa | Os nomes de tags eram constantes internas. A extração passou a buscar delimitadores literais. |
| SEG-02, SEG-07 | `src/features/custom-domain/domain-dns.ts:55` | Informativa | O slug já era validado na leitura do registro. A autorização da rota compara seu prefixo literalmente e valida o identificador do produto com uma expressão fixa. |
| SEG-07 | `src/features/shipping/contracts.ts:3` | Informativa | Dois alertas apontavam limites numéricos constantes definidos no código. Os padrões fixos preservam as regras e as mensagens de validação. |

- Base `6af090e`. Semgrep 1.188.0, `semgrep --config auto .`, antes e depois. Cinco alertas no primeiro scan e zero no segundo, com 506 regras, 836 arquivos rastreados analisados e 106 arquivos ignorados pelo scanner.
- TypeScript, build, 15 testes focados e 705 comparações de validação de frete passaram localmente. Um Worker local abriu credenciais no formato anterior e no atual e rejeitou a leitura com o provedor incorreto.
- A suíte completa apresentou quatro falhas antes das alterações e três no reteste. As três recorrentes envolveram a ausência de `auth.users.email_confirmed_at` no banco de teste e a resolução de um import do módulo OAuth pelo Node.
- As falhas recorrentes foram corrigidas ao alinhar o schema de Auth dos testes, verificar o bloqueio de exclusão para contas com crédito de IA vinculado e explicitar a extensão do import usado pelo Melhor Envio. Após o ajuste, a suíte passou com 154 testes, e o Semgrep continuou com zero achados.

### Proteções complementares verificadas em 04/12/2026

- PED-06. O pedido público do catálogo passa pelo Worker e tem limite de 30 pedidos por dez minutos por IP e loja, com IP armazenado como HMAC. A revogação dos RPCs anônimos é aplicada depois que a nova rota estiver disponível no Worker.
- SEG-07 e SEG-08. Cotação, checkout, pedido do catálogo e webhook do Mercado Pago leem até 64 KiB de JSON. Cotação e checkout consultam o limitador antes de carregar o carrinho. O envio manual de mídia mantém o máximo de 5 MiB por arquivo e reserva por loja até 300 envios por janela de dez minutos e 5 GiB por mês UTC. A reserva anterior à gravação também cobre tentativas de gravação com resultado incerto.
- SEG-07 e SEG-12. Comprovantes públicos omitem preços e troco calculado quando a loja oculta os preços. O Control permite que o crédito promocional intacto seja removido por cascata na exclusão elegível, preservando bloqueios para uso, histórico financeiro e demais vínculos.

### Ocorrências operacionais e inventário de mídia

- SEG-02 e SEG-12. O Control registra respostas de recusa, limite e falha dos pedidos de catálogo, checkout, cotação e webhooks. A contagem agrega por hora, com janela de 24 horas e sem dados do comprador. O painel também destaca lojas a partir de 80% da cota mensal de uploads manuais.
- SEG-02. O inventário lê o prefixo `vitrina-media/` em lotes com continuação, soma bytes por loja e aponta candidatos com mais de 24 horas sem referências em produtos, variações, categorias, rascunho ou tema publicado. A análise é somente leitura.
- A estimativa de Standard aplica US$ 0,015 por GB/mês ao volume medido. A franquia e as operações pertencem ao faturamento da conta, separado desta estimativa.

### Fila de conciliação do Asaas

- SEG-02, SEG-05 e SEG-12. A fila do Control lista cobranças vencidas, falhas de webhook identificadas na publicação em diante e contratos personalizados que aguardam liberação. O acesso é administrativo e a consulta respeita o ambiente financeiro da plataforma.
- A ação de conciliar reutiliza a leitura do Asaas, a conferência do vínculo da assinatura e a aplicação idempotente do estado no banco com motivo auditado. Cobranças sem vínculo local ficam marcadas para conferência. O fluxo de liberação de acesso continua exigindo a validação de mensalidade vigente.

### Revisão orientada pelos 14 controles do vídeo

| Controle | Evidência na Katáluu |
| --- | --- |
| Painel administrativo e privilégios no cadastro | Associação administrativa separada do cadastro e verificação em RPCs. O teste de código usa contas distintas. |
| IDs entre lojas | Testes de escopo no banco e nas ações da IA. |
| Credenciais e arquivos privados | O release verifica o histórico e o build. O verificador de arquivos públicos passou a recusar repositórios, arquivos de ambiente e links simbólicos. |
| Preço e quantidade | Preços são recalculados no servidor e quantidades inválidas são rejeitadas. O teste do Mercado Pago rejeita fração de centavo. |
| Pagamento | Validação do recebedor, ambiente da credencial e indicador do provedor quando presente, moeda, valor e referência. Uma referência financeira confirmada só pode pertencer a um pedido. Tentativas pendentes e rejeitadas não vinculam o pedido. Chargebacks bloqueiam novo envio, sem repor estoque automaticamente. |
| Cupons | O desconto e o limite são verificados dentro da transação sob bloqueio da linha do cupom. O teste confirma idempotência e recusa do segundo pedido após o limite. |
| Código do Control | Cinco negativas por conta em 15 minutos, desbloqueio vinculado à sessão e contagem de recusas e bloqueios no Monitoramento, sem registrar códigos. |
| Ações da IA | Propostas de ação são limitadas por esquema, verificadas no servidor e aplicadas mediante confirmação do lojista. Testes cobrem dados desatualizados e escopo por loja. |
| Conteúdo público e consultas ao banco | Textos são renderizados como texto em React nas superfícies inspecionadas. Consultas revisadas usam parâmetros e as operações administrativas exigem autorização. |
| Upload | O endpoint verifica tipo, assinatura, tamanho e acesso à loja. Cobertura local inclui arquivos incompatíveis com o tipo informado. |

Validação por código e testes locais com dados fictícios. A revisão não incluiu inspeção das regras ativas de WAF nem transações reais.
