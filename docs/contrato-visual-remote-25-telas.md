# Contrato visual — 25 referências Remote Web Onboarding

## Origem e limites
O usuário entregou `Remote Web Onboarding.zip` com **25 imagens PNG, cada uma 1920×1320**. Os screenshots contêm interface Remote e rodapé de curadoria Mobbin. **Não** incluem código HTML, CSS, fontes digitais nem componentes exportáveis. A estrutura, a paleta e os estados de formulário podem ser reproduzidos; não se deve copiar marca Remote, seu logo ou rodapé Mobbin para a Use Link/Katálu.

## Mapeamento fiel das referências
| Capturas | Padrão visual | Módulo Katálu |
|---|---|---|
| 01 | Landing roxa da marca Remote, distinta do app | Landing própria Katálu, sem transplante de marcas |
| 02–09 | Cadastro: rail azul com benefício e painel claro, campos brancos, estados de validação | `/acesso` |
| 10–19 | Onboarding: rail azul ~33%, etapas verticais, campos/seleções centralizados, CTA azul arredondado | `/onboarding`, `/painel` nas etapas |
| 20–21 | Diálogo modal de confirmação de e-mail sobre dashboard | Modal de confirmação, carregamento/retorno |
| 22–23 | Estados centralizados de validação e conclusão | Confirmação de cadastro/pagamento |
| 24–25 | Dashboard claro com navegação branca estreita, cartões de borda sutil e densidade alta | Painel do lojista e `/control` |

## Medidas e cores extraídas dos pixels
Amostragem direta de regiões planas dos PNGs:
- Lateral de onboarding: **#173C98** (RGB 23,60,152).
- Fundo claro: **#F3F5F9** (RGB 243,245,249).
- Superfície de campos/cartões: **#FFFFFF**.
- Ação azul brilhante: aproximadamente **#2B63F6**.
- Primeiro plano dos títulos: próximo de **#15191F**.
- Navegação interna dashboard: quase branca **#FAFCFF**.
- Rail de formulários desktop: aproximadamente um terço da largura; formulários centralizados na parte clara.
- Dashboard: sidebar branca compacta, divisões suaves, cartões retangulares com borda em vez de sombras pesadas.

## Tipografia
A fonte proprietária exata **não pode ser determinada nem reutilizada com fidelidade garantida apenas dos PNGs**. Foi escolhida `DM Sans` (Google Fonts) como substituto geométrico próximo, com Segoe UI/Arial como fallback. Para pixel-perfect de letras, o projeto precisa do arquivo de fonte original devidamente licenciado e respectivo peso.

## Aplicação no código
- `src/styles/remote-reference-foundation.css` — tokens tipográficos e de cores.
- `src/styles/remote-reference-onboarding.css` — cadastro, configurações iniciais e rail azul.
- `src/styles/remote-reference-merchant.css` — painel, tabelas, cartões e navegação dos lojistas.
- `src/styles/remote-reference-control.css` — Control global separado, mesma gramática visual.
- `src/styles/remote-reference-settings.css` — conta, assinatura, configurações e integrações.
- CSS é carregado como links após `styles.css` em `src/routes/__root.tsx`, com seletores limitados aos shells internos; não muda o tema personalizado da vitrine pública.

## Homologação visual obrigatória
Comparar a captura do site usando as larguras **390, 768, 1024 e 1440 px** com as referências relevantes; capturar estados normais/erro/salvando/vazio, foco de teclado e zoom a 200%. Verificar que elementos da vitrine do lojista não herdam acidentalmente estilos do painel.

Não marcar como visualmente idêntico antes de um comparativo lado a lado com diferenças documentadas. `npm run check`, `npm test`, build e Playwright são necessários, mas não substituem avaliação humana dos 25 estados de referência.
