# Matriz de aceite da reconstrução — Use Link / Vitrina

> **Estado: reconstrução visual avançada na branch `rebuild/clean-interface`; aceite integral e homologação publicada AINDA NÃO concluídos.**
> A Katálu original não deve ser alterada. O `main` do projeto Vitrina não foi atualizado por esta reconstrução.

## Inventário de telas e critérios

| Área | Implementado na branch | Evidência / pendência para aceite |
| --- | --- | --- |
| Referências Mobbin 01–25 | Inspeção individual documentada em `docs/referencias-remotas.md`. Padrões da landing roxa, shell azul, identidade, wizard e formulários extraídos. | Comparação final lado a lado contra os 25 originais com capturas do ambiente publicado |
| Design system | Tokens compartilhados em `src/ui/vitrina/tokens.css`: cor, superfície, tipografia, estados, foco, raio, espaços, sombra; linguagem aplicada aos módulos. | Catálogo interativo interno de componentes e inventário do CSS antigo a retirar |
| Shell, dashboard e operação da loja | Navegação Use Link, estados ativos, dashboard com dados reais recebidos de pedidos, faturamento confirmado, fila e produtos; telas de clientes, categorias, pedidos, faturamento, estoque e importação com apresentação refeita. | Rodar CRUD ponta a ponta no Supabase de homologação autenticado; comparar todas as telas com referência |
| Produtos / variantes / mídia | Editor com validação de campos e foco, prévia, imagens, cor, tamanho, estoque e importação; correções específicas em larguras 768 e 390 px. | Upload e publicação reais, variações e imagens grandes, concorrência e limites no ambiente publicado |
| Onboarding | Fluxo de cinco etapas refatorado em `onboarding-steps.tsx` com marca, tipografia, cores, logo, banner, layouts e publicação, persistência e retorno. | Publicação com conta nova, recarga, recuperação de sessão e renovação em homologação |
| Aparência | Editor visual responsivo, escolha de layouts/fontes/cores, mídia e prévia; formulário refluído no tablet. | Persistência e visual público confrontados em quatro larguras no ambiente publicado |
| Minha vitrine | Prévia em Desktop, Tablet e Celular, link de divulgação e botão de abertura; catálogo real renderizado pela mesma camada pública. | Teste autenticado de URL, compartilhamento, banner em tela cheia e domínios reais |
| Conta e assinatura | Perfil, troca de e-mail confirmada por Supabase Auth, recuperação de senha; área Asaas Sandbox com estados, sem alterar integração de cobrança. | Exercitar fluxos reais de e-mail e cobrança de teste com credenciais e webhook válidos |
| Control | Shell administrativo próprio com navegação lateral e mobile, indicadores, listagem com situação/assinatura/vencimento, detalhes, suspensão/reativação, cobranças e auditoria. | Validar permissões e mutações reais; funções administrativas adicionais não implementadas pelo backend precisam de especificação segura |
| Catálogo público | Moda, Esporte e Beleza compartilham busca, categorias, produto, WhatsApp e sacola. A demo Trama Solar abre em `/loja/~moda`. | Pedido real, estoque e WhatsApp para loja publicada pendentes em homologação. |
| Loja virtual | Três layouts compartilhados com o catálogo. Demos Ritmo (`/loja/~esporte`) e Casa Âmbar (`/loja/~beleza`) têm pedido simulado na sacola. | **Checkout do comprador não disponível**: a RPC `submit_order` do Supabase rejeita `mode='online'`. Integração de pagamento/frete exige projeto específico e credenciais. Não apresentar como checkout pronto |
| Login, cadastro e recuperação | Formulários desktop/mobile, validação, senha, confirmação por e-mail, estados de erro e marca Use Link; navegação funcional. | Cadastro, confirmação e redefinição reais em ambiente publicado |
| Landing (última área) | Hero e conteúdo no padrão da referência 01, marca Use Link oficial, links de planos e catálogo de demonstração, FAQ e mobile. | Capturas comparativas e teste do CTA em homologação |
| Acessibilidade e responsividade | CI com TypeScript, build, testes e Playwright + axe; 1440, 1024, 768 e 390 px para a plataforma; Control em 1920, 1440, 768 e 390 px. Imagens de todas as telas em artefatos de CI. | Continuar correções da última execução e teste em navegadores reais; o CI usa dados simulados |
| Homologação Cloudflare Workers | Workflow de deploy condicional criado em `.github/workflows/quality.yml`, com `wrangler deploy --config .output/server/wrangler.json --name vitrina-homologacao --keep-vars` e verificação HTTP. | **BLOQUEADO**: teste de credenciais do run [46696504301](https://github.com/novofacebookjeancarlos-lang/nova-katalu/actions/runs/46696504301) confirmou as quatro variáveis GitHub Actions vazias; a etapa de deploy foi ignorada. Não houve publicação por esta branch |

## Vitrines públicas de 01/12/2026

| Demo | Referência fornecida | Composição | Conteúdo |
| --- | --- | --- | --- |
| Trama Solar | Posthaus | Campanha de moda, categorias horizontais e cards verticais | Banner, 4 categorias e 20 produtos |
| Ritmo | Authentic Feet e Netshoes | Campanha escura, filtros laterais no desktop e numeração de tênis | Banner, 4 categorias e 20 produtos |
| Casa Âmbar | Época Cosméticos | Campanha de perfumaria, busca central e fotos quadradas | Banner, 4 categorias e 20 produtos |

Os três temas aparecem na Aparência e no onboarding. Os temas salvos `colecao` e `atelier` abrem em Moda, `grade` e `lista` em Esporte, e `editorial` em Beleza. As demonstrações antigas encaminham para Trama Solar. O prefixo `~` reserva os novos endereços fora do formato permitido para lojas de clientes.

DAD-07 / SEG-16: catálogo real mantém a projeção pública existente, com `Cache-Control: no-store`. A sacola das três demos encerra a simulação localmente. Sem migração, alteração em dados de clientes ou implantação neste lote.

Verificação local em Chromium: banners e 60 fotos, categorias, páginas de produtos, sacola, simulação e axe nos três layouts a 390, 768, 1440 e 1920 px. TypeScript, build e 14 testes automatizados aprovados. O smoke separado acusa três problemas de acessibilidade na landing, reproduzidos também no commit-base `2b5bd14` (contraste, ordem de títulos, regiões).

## Evidências verificadas

- GitHub Actions [46696504301](https://github.com/novofacebookjeancarlos-lang/nova-katalu/actions/runs/46696504301): testes/TypeScript/build e Playwright com mocks aprovados. Capturas `vitrina-ui-46696504301` em quatro larguras de painel, aparência, Minha vitrine, onboarding, catálogo, sacola, autenticação, conta, assinatura e Control.
- A inspeção das imagens de 390 e 1440 px apontou ajustes que foram corrigidos em commits posteriores: marca antiga no login, título literal da assinatura e falta de distinção visual entre catálogo e loja virtual. Essas correções precisam de nova validação no último CI.
- Supabase exclusivo `nova katalu`, ref `kzimrbknxnmczssirguu`, confirmado `ACTIVE_HEALTHY` em 01/12/2026; schema e migrations ativos. Leitura de verificação: 1 loja, 3 produtos, 12 variantes, 0 pedidos, 1 assinatura. Não foi realizado teste de pagamento real nem foram alterados os dados da conta.
- Control de acesso, validação de formulário, variantes, composição, estilos e fluxo de pedido de demonstração são exercitados pelo CI com respostas simuladas. **Passar CI não equivale a homologação real.**

## Bloqueios obrigatórios e ponto exato de continuidade

1. **Cloudflare:** configurar na segurança do repositório GitHub os segredos `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `VITRINA_SUPABASE_URL` e `VITRINA_SUPABASE_PUBLISHABLE_KEY` (valores válidos para o Supabase exclusivo). O workflow agora falha explicitamente se estiverem vazios, para não marcar um deploy inexistente como sucesso. Quando estiverem configurados, o PR da branch dispara a publicação **somente do Worker `vitrina-homologacao`**, preservando as variáveis existentes.
2. **Último CI:** consultar o run de GitHub Actions mais recente em `rebuild/clean-interface`, corrigir qualquer falha do teste da demo de loja virtual (`/loja/demonstracao-atelier`), telas alteradas e capturas; baixar artefato, comparar desktop/mobile contra referências e corrigir discrepâncias.
3. **Loja virtual — pagamento:** a RPC `submit_order` no banco dedicado só admite pedidos WhatsApp para `sales_mode='catalog'`. Preservar essa regra até existir checkout seguro, webhook, captura de pagamento e fluxo de frete validado; nunca simular pagamento confirmado.
4. **Integração real:** validar auth, cadastro, loja, editor, upload, publicação, renovação via Asaas, bloqueios e permissões Control usando conta de teste no Supabase exclusivo e URL do Worker publicado.
5. **Pendências não encerradas:** compradores online/frete, feed de vídeos se for parte da oferta, catálogo interativo do design system, remoção do CSS obsoleto sem regressão, comparação screenshot por screenshot, aceite final visual em homologação.
6. **Não mexer na Katálu original e não promover PR #2 para `main`** antes da homologação, avaliação visual e proteção do deploy existente.

A missão **não deve ser declarada 100% concluída** enquanto o Worker não for publicado com todos os fluxos funcionais e o aceite visual confirmado.

### Revisão das demos no fluxo da Katálu

A seleção de layout em Aparência e no cadastro abre a demo correspondente em nova aba, por uma rota pública da própria Katálu. As três demos usam a mesma estrutura de vitrine, banner, busca, categorias, cards e produto que as lojas de clientes. As fotos e campanhas das demos pertencem às marcas fictícias.

A composição de Moda usa cabeçalho escuro, categorias antes do banner e grade de peças. Esporte usa busca central, campanha panorâmica e filtros horizontais. Beleza usa campanha panorâmica e filtros laterais no desktop. DAD-07 e SEG-16 continuam sob os contratos públicos existentes. O conteúdo de demonstração mantém 20 produtos e quatro categorias por layout, sem alteração de banco ou de autenticação.
