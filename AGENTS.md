# Nova Katálu

## Fonte obrigatória

Leia também [Plano de ação e execução](docs/plano-acao-execucao.md). Decisões vigentes para a v1: uma conta de lojista tem uma única loja; `paid_until` inclui o dia de vencimento no fuso de São Paulo; a criação da loja faz parte da jornada de cadastro/pré-configuração. As instruções históricas de múltiplas lojas são referência para evolução futura, não autorização para oferecer troca/criação de lojas no painel. A publicação em produção requer homologação e validação explícita.


Antes de planejar ou alterar código, leia [Katálu 2.0 — Especificação de construção](docs/especificacao-katalu-2.md), incluindo as decisões de aplicação. Use-a junto das regras aqui. Em caso de conflito, registre a divergência antes de alterar um contrato em uso.

- Trabalhe na ordem da seção 18, começando por fundação e estrutura. A auditoria existente registra as capacidades já entregues e suas pendências.
- No plano e na revisão, cite os IDs aplicáveis. Para cada achado, indique arquivo, linha, severidade e correção.
- Organize por feature, com contratos públicos, rotas finas e migrações versionadas. Preserve o comportamento durante a reorganização.
- Antes de declarar conclusão, registre verificações executadas, resultado, ambiente e lacunas na auditoria. Consulte a seção 16 para os fluxos críticos e a seção 15 para os critérios de segurança.

## Skills obrigatórias

Antes de editar, abra o `SKILL.md` de cada skill aplicável em `.agents/skills/` e siga seu roteiro. Consulte a [tabela de skills por área](docs/skills.md#skills-por-área) para escolher os guias da tarefa e localizar a origem e a revisão. Use também `workers-best-practices` para configuração ou revisão de Workers. Se uma skill estiver indisponível ou entrar em conflito com uma regra do projeto, registre o motivo e a decisão. Na entrega, registre as skills usadas, as evidências, o estado e as pendências.

| Trabalho | Skills a consultar |
|---|---|
| Identidade visual e redesign | vitrina-design-system (referência Remote obrigatória) |
| Layout, fluxos e formulários | vitrina-design-system, frontend-design, ui-ux-pro-max, bencium-controlled-ux-designer |
| Componentes e revisão da interface | composition-patterns, react-best-practices, web-design-guidelines |
| Segurança, segredos, webhooks, Cloudflare e revisão defensiva | cloudflare-security-audit |
| Banco, Auth, RPCs e RLS | supabase, supabase-postgres-best-practices |
| Assinatura SaaS | asaas-billing |
| Paridade funcional | migracao-katalu |
| Planejamento, erros e entrega | writing-plans, systematic-debugging ao investigar falhas, requesting-code-review e verification-before-completion |

## Reconstrução da apresentação

No frontend reconstruído, use os componentes e tokens de `src/ui/vitrina`. A implementação rejeitada serve apenas para levantar regras, dados e contratos. Remova arquivos visuais substituídos quando a paridade for verificada. As referências da Remote orientam princípios de composição; a Vitrina tem composição e identidade próprias.

Antes de integrar uma tela, registre a evidência na matriz, inclua navegação por teclado e estados de carregamento, vazio e erro, e verifique 390, 768, 1440 e 1920 px. Preserve isolamento entre lojas e autorização do Control durante a substituição.

## Direção visual

A referência visual aprovada pelo proprietário é o fluxo Remote documentado em `.agents/skills/vitrina-design-system/SKILL.md`. Ela substitui a direção visual anterior para o redesign; os tokens abaixo são provisórios até a verificação dos prints. A referência do legado permanece funcional, não visual. Landing page por último. Não alterar Katálu original.

Reconstrua o UX do painel do lojista do zero. Use a auditoria do legado como referência funcional. Substitua as telas antigas por etapas à medida que os fluxos novos estiverem disponíveis. Preserve os dados e os contratos usados pela vitrine durante essa troca.

| Uso | Cor |
|---|---|
| Fundo geral gelo | #F7F8FA |
| Superfície e formulários | #FFFFFF |
| Texto principal | #1F2937 |
| Texto secundário | #475569 |
| Divisórias decorativas | #E2E8F0 |
| Contorno de controles | #64748B |
| Ação principal e foco | #245EDB |
| Sucesso | #166534 |
| Atenção | #92400E |
| Erro | #B91C1C |

Centralize as cores em tokens. Use tipografia de sistema (`system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`), texto base de 16 px e entrelinha 1,5. Use estados com texto ou ícone além da cor, foco visível e contraste WCAG AA. Revise desktop e celular com Playwright e axe-core quando validar a interface. Use a Katálu do ZIP como referência visual de navegação, densidade, tabelas e ícones Lucide. A paleta deve continuar centralizada em tokens.

## Operação

Reavalie arquivos manuscritos acima de 300 linhas. Use dados fictícios e recursos dedicados da nova Katálu nas validações. Mantenha um checkout para a assinatura SaaS e concentre a troca de provedor na integração de cobrança. Registre a paridade e as evidências na matriz do projeto.

## Verificação de interface

Use o padrão de campos compartilhado em `src/styles.css`. Em formulários com mais de uma coluna, use `form-grid` e verifique a quebra em telas pequenas. Antes de publicar alterações de interface, execute `npm run check:ui` com Chromium do Playwright instalado (`npx playwright install chromium`). O comando verifica navegação, acessibilidade, largura dos campos e ausência de rolagem horizontal na página em 1440 e 390 px. Para telas ou estados adicionais, registre também a verificação específica no navegador e na matriz do projeto.

## Tipografia da vitrine pública

A vitrine pública usa os pares hospedados no projeto em `src/features/storefront/config/identity.ts`. As fontes são servidas com `font-display: swap`. A recomendação de tipografia de sistema continua para as demais áreas.

## Regra de performance e cache público (otimização em homologação)

Antes de habilitar qualquer nova camada, leia `docs/performance-baseline.md`, `docs/performance-resultado.md`, `docs/performance-midia.md`, `docs/performance-cobranca.md` e `docs/performance-fases.md`.

- O catálogo público é obtido via server function em `src/features/storefront/catalog.functions.ts` e resolver `catalog.server.ts`. A RPC `public_catalog` continua como fonte oficial. `CATALOG_CACHE=on` habilita Cache API local ao datacenter, com expiração positiva de 60 s e negativa de 30 s. **Padrão OFF**, não há cache CDN pré-Worker ou snapshot R2 implementado. Evite dados pessoais no cache.
- `STOREFRONT_STATUS_CACHE=on` habilita somente cache do indicador público de disponibilidade por loja (60 s); nunca autoriza checkout. A rota de status ainda existe e o navegador continua consultando-a.
- `MEDIA_EDGE_CACHE=on` reduz leituras R2 para imagens públicas imutáveis, mas **não** evita a invocação de Worker. `VITE_MEDIA_CLIENT_OPTIMIZATION=on` reduz imagens no navegador antes de enviá-las; esta flag pertence ao bundle frontend e precisa ser definida em build. Ambas OFF inicialmente.
- O bucket R2 atual contém `vitrina-ai/` **privado**. Jamais abrir o bucket atual por domínio público; separação física e domínio de CDN exigem aprovação e verificação.
- `BILLING_RECONCILE_FAST_SETTLE=on` reutiliza validação de ambiente e vínculo já realizada na conciliação; OFF por padrão. A rota webhook não usa este caminho. Cron/cursor/varredura diária permanecem pendentes.
- `/api/health` é checagem leve sem acesso a banco; `?deep=1` exige `x-billing-job-token` válido para checar o ambiente de faturamento. Não confundir HTTP 200 da checagem leve com aprovação financeira.
- `staleTime: 60s` no router apenas minimiza revalidação do catálogo no mesmo navegador; não substitui invalidação por publicação/suspensão. Operações críticas validam banco na conclusão.
- Qualquer mudança de cache exige testes tenant A/B, troca de slug e host, suspensão/vencimento, alteração de preço, estoque, janela de consistência, carga em preview, além das verificações do CI.
- Nunca afirmar redução de consumo sem contagens no Supabase/Workers/R2 antes e depois. Não fazer merge na main, ativar flags ou criar recursos pagos sem aprovação explícita.
