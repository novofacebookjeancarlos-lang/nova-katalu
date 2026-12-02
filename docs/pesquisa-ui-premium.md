# Pesquisa de componentes da nova Katálu

Triagem via API do GitHub em 2 de dezembro de 2026. Estrelas e data de push são sinais de adoção e manutenção. A coluna de licença é a classificação detectada pelo GitHub. Um traço ou NOASSERTION exige análise manual dos termos do item específico antes de reutilizar.

| Repositório | Aplicação avaliada | SPDX detectado | Estrelas | Último push ou disponibilidade |
|---|---|---|---:|---|
| [magicuidesign/magicui](https://github.com/magicuidesign/magicui) | Ripple/marquee | MIT | 23822 | 2026-12-01 |
| [DavidHDev/react-bits](https://github.com/DavidHDev/react-bits) | Efeitos/visuais | NOASSERTION | 53270 | 2026-12-01 |
| [aceternity/aceternity-ui-docs](https://github.com/aceternity/aceternity-ui-docs) | Parallax | — | — | HTTP Error 404: Not Found |
| [imskyleen/animate-ui](https://github.com/imskyleen/animate-ui) | Dialog/abas | NOASSERTION | 5211 | 2026-11-30 |
| [motiondivision/motion](https://github.com/motiondivision/motion) | Transições/layout | MIT | 36006 | 2026-12-02 |
| [ibelick/motion-primitives](https://github.com/ibelick/motion-primitives) | Dialog/morph | MIT | 7083 | 2026-09-28 |
| [nolly-studio/cult-ui](https://github.com/nolly-studio/cult-ui) | Controles/feedback | MIT | 7825 | 2026-10-29 |
| [shadcn/originui](https://github.com/shadcn/originui) | Formulários | MIT | 17 | 2025-08-07 |
| [kokonut-labs/kokonutui](https://github.com/kokonut-labs/kokonutui) | Botões/efeitos | MIT | 2454 | 2026-12-02 |
| [educlopez/smoothui](https://github.com/educlopez/smoothui) | Seletores/motion | MIT | 1083 | 2026-12-02 |
| [shadcn-ui/ui](https://github.com/shadcn-ui/ui) | Primitivos | MIT | 129784 | 2026-12-02 |
| [satnaing/shadcn-admin](https://github.com/satnaing/shadcn-admin) | Shell/tabelas | MIT | 17056 | 2026-11-29 |
| [radix-ui/primitives](https://github.com/radix-ui/primitives) | Diálogos/menus | MIT | 19762 | 2026-10-14 |
| [mui/base-ui](https://github.com/mui/base-ui) | Formulários/overlays | MIT | 11553 | 2026-12-02 |
| [emilkowalski/sonner](https://github.com/emilkowalski/sonner) | Notificações | MIT | 13410 | 2026-08-10 |
| [emilkowalski/vaul](https://github.com/emilkowalski/vaul) | Bottom-sheet | MIT | 8815 | 2025-10-03 |
| [darkroomengineering/lenis](https://github.com/darkroomengineering/lenis) | Scroll | MIT | 17599 | 2026-12-02 |
| [formkit/auto-animate](https://github.com/formkit/auto-animate) | Listas | MIT | 13987 | 2026-11-24 |
| [recharts/recharts](https://github.com/recharts/recharts) | Gráficos | MIT | 27865 | 2026-12-02 |
| [tremorlabs/tremor](https://github.com/tremorlabs/tremor) | Financeiro | Apache-2.0 | 3755 | 2025-10-10 |
| [TanStack/table](https://github.com/TanStack/table) | Listagens | MIT | 28681 | 2026-12-02 |
| [davidjerleke/embla-carousel](https://github.com/davidjerleke/embla-carousel) | Carrossel | MIT | 8526 | 2026-11-01 |
| [greensock/GSAP](https://github.com/greensock/GSAP) | ScrollTrigger | — | 31695 | 2026-11-04 |
| [uiverse-io/galaxy](https://github.com/uiverse-io/galaxy) | Microinterações | MIT | 15479 | 2024-09-02 |
| [drkxbt/motion](https://github.com/drkxbt/motion) | Seleção/switch | MIT | 1 | 2026-10-29 |
| [dip/cmdk](https://github.com/dip/cmdk) | Busca/atalhos | MIT | 13291 | 2025-10-29 |
| [floating-ui/floating-ui](https://github.com/floating-ui/floating-ui) | Popovers | MIT | 32904 | 2026-11-12 |
| [ariakit/ariakit](https://github.com/ariakit/ariakit) | Combobox | — | 8664 | 2026-12-02 |
| [adobe/react-spectrum](https://github.com/adobe/react-spectrum) | Acessibilidade | Apache-2.0 | 16096 | 2026-12-02 |
| [react-hook-form/react-hook-form](https://github.com/react-hook-form/react-hook-form) | Formulários | MIT | 44927 | 2026-11-28 |
| [gpbl/react-day-picker](https://github.com/gpbl/react-day-picker) | Datas | MIT | 6867 | 2026-12-02 |
| [clauderic/dnd-kit](https://github.com/clauderic/dnd-kit) | Reordenar | MIT | 17900 | 2026-12-01 |
| [chakra-ui/zag](https://github.com/chakra-ui/zag) | Estados/controles | — | — | HTTP Error 403: Forbidden |
| [reach/reach-ui](https://github.com/reach/reach-ui) | Primitivos | MIT | 5961 | 2025-02-10 |
| [atomiks/tippyjs](https://github.com/atomiks/tippyjs) | Tooltips | MIT | 12220 | 2024-05-27 |

## Matriz de adoção

| Superfície | Componente e referência | Estado |
|---|---|---|
| Home | Ripple e progresso adaptados de Magic UI. Embla é candidato para revisar o carrossel. | Ripple e progresso já presentes na base. Revisão de carrosséis e narrativa pendente. |
| Lojista e Control | Diálogo do shell atual com transições de shadcn-admin e movimento vertical da bottom sheet de [Vaul](https://github.com/emilkowalski/vaul/blob/main/src/style.css). | Inspecionado o CSS de entrada e saída do Vaul. Adotado o padrão de translação no diálogo local. Mantido o top layer nativo para foco e teclado. |
| Onboarding e formulários | Seleção e switch de drk/motion. Origin UI para busca e seleção pesquisável. | Switch e seleção já presentes na base. Combobox, uploads e transições de etapa pendentes. |
| Produtos, pedidos e clientes | shadcn-admin e TanStack Table para tabelas, pesquisa e ações. | Paginação e operações atuais preservadas. Adoção de TanStack Table pendente de revisão das consultas e das ações em massa. |
| Financeiro | Recharts e Tremor como candidatos para séries, agregados e tooltips. | Pendente verificar a disponibilidade das séries reais antes de desenhar gráficos. |
| Notificações | Sonner. | Pendente mapear alertas atuais, confirmar compatibilidade com React 19 e evitar alertas duplicados. |
| Vitrines | Embla para galerias e Vaul como referência de sacola móvel. | Pendente revisar as cinco demonstrações e preservar a identidade de cada layout. |
| Acesso e checkout | Base UI, Radix e Origin UI como referências de estados de campos e overlays. | Pendente concluir a revisão das jornadas. |

Aceternity UI deve ser avaliada pelo [site do projeto](https://ui.aceternity.com/). React Bits e Animate UI têm termos adicionais à licença MIT. GSAP tem termos próprios. A licença do repositório Galaxy não basta para importar um snippet individual do Uiverse. Nenhum código desses projetos foi importado nesta etapa. Os avisos dos componentes copiados anteriormente continuam em [third-party](third-party/motion-sources.md).
