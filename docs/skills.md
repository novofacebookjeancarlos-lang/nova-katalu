# Skills de projeto

> A skill local `vitrina-design-system` é a única autoridade visual da reconstrução (Emenda 11). As skills de referência abaixo fornecem técnicas subordinadas e preservam suas licenças/origens; não geram paleta, CSS ou componentes concorrentes. Skills funcionais e de segurança não foram alteradas.

| Skill | Origem e revisão |
|---|---|
| frontend-design | [e4bb5d960d87126ff3b3a8af1a104b7db67560ba](https://github.com/anthropics/skills/tree/e4bb5d960d87126ff3b3a8af1a104b7db67560ba/skills/frontend-design) |
| ui-ux-pro-max | [8dcc92c1970fa40d204dcdcce42bda9862371501](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill/tree/8dcc92c1970fa40d204dcdcce42bda9862371501/.claude/skills/ui-ux-pro-max) |
| bencium-controlled-ux-designer | [00261c116a1daa02c7ade19d9ad2a6820a75913a](https://github.com/bencium/bencium-claude-code-design-skill/tree/00261c116a1daa02c7ade19d9ad2a6820a75913a/bencium-controlled-ux-designer/skills/bencium-controlled-ux-designer) |
| web-design-guidelines | [5a37a6329fbad3666c3207392a6a7c0110e92efb](https://github.com/vercel-labs/agent-skills/tree/5a37a6329fbad3666c3207392a6a7c0110e92efb/skills/web-design-guidelines) |
| composition-patterns | [5a37a6329fbad3666c3207392a6a7c0110e92efb](https://github.com/vercel-labs/agent-skills/tree/5a37a6329fbad3666c3207392a6a7c0110e92efb/skills/composition-patterns) |
| react-best-practices | [5a37a6329fbad3666c3207392a6a7c0110e92efb](https://github.com/vercel-labs/agent-skills/tree/5a37a6329fbad3666c3207392a6a7c0110e92efb/skills/react-best-practices) |
| writing-plans | [22f0b463e7a5e579904dd6211a520321035526f7](https://github.com/obra/superpowers/tree/22f0b463e7a5e579904dd6211a520321035526f7/skills/writing-plans) |
| systematic-debugging | [22f0b463e7a5e579904dd6211a520321035526f7](https://github.com/obra/superpowers/tree/22f0b463e7a5e579904dd6211a520321035526f7/skills/systematic-debugging) |
| requesting-code-review | [22f0b463e7a5e579904dd6211a520321035526f7](https://github.com/obra/superpowers/tree/22f0b463e7a5e579904dd6211a520321035526f7/skills/requesting-code-review) |
| verification-before-completion | [22f0b463e7a5e579904dd6211a520321035526f7](https://github.com/obra/superpowers/tree/22f0b463e7a5e579904dd6211a520321035526f7/skills/verification-before-completion) |
| supabase | [c9be0e931b7930f7d02126d04774d904c381e7d7](https://github.com/supabase/agent-skills/tree/c9be0e931b7930f7d02126d04774d904c381e7d7/skills/supabase) |
| supabase-postgres-best-practices | [c9be0e931b7930f7d02126d04774d904c381e7d7](https://github.com/supabase/agent-skills/tree/c9be0e931b7930f7d02126d04774d904c381e7d7/skills/supabase-postgres-best-practices) |

AccessLint depende de ferramentas Claude/MCP declaradas na skill. Alternativa planejada para a aplicação: Playwright + axe-core. Nenhum script upstream executado.

- asaas-billing e migracao-katalu são skills locais criadas neste projeto, revisão inicial.

- [cloudflare-security-audit](../.agents/skills/cloudflare-security-audit/SKILL.md) — adaptação defensiva local da skill oficial [Cloudflare Security Audit](https://github.com/cloudflare/security-audit-skill/tree/c1c8a8c1471069fb0e188eeaff69b8e8db6564a8), com escopo e critérios da Katálu 2.0.

## Skills por área

Consulte as skills correspondentes à tarefa. Os links externos orientam a adoção das ferramentas conforme a fase.

| Trabalho | Skill |
|---|---|
| Estrutura das features e rotas | [katalu-arquitetura](../.agents/skills/katalu-arquitetura/SKILL.md) |
| Validação de formulários, RPCs e integrações | [katalu-validacao](../.agents/skills/katalu-validacao/SKILL.md) |
| Papéis, RLS e isolamento entre lojas | [katalu-isolamento-lojas](../.agents/skills/katalu-isolamento-lojas/SKILL.md) |
| Schema, backfill e restauração | [katalu-migracoes](../.agents/skills/katalu-migracoes/SKILL.md) |
| CI, lint, segredos e dependências | [katalu-ci-dependencias](../.agents/skills/katalu-ci-dependencias/SKILL.md) |
| Testes de lógica, banco, navegador e acessibilidade | [katalu-testes](../.agents/skills/katalu-testes/SKILL.md) |
| Produtos, categorias, SKU, variações e estoque | [katalu-produtos-estoque](../.agents/skills/katalu-produtos-estoque/SKILL.md) |
| Importação ZIP, CSV e fotos | [katalu-importacao](../.agents/skills/katalu-importacao/SKILL.md) |
| Vitrine, busca, SEO, carrinho e publicação | [katalu-catalogo-publico](../.agents/skills/katalu-catalogo-publico/SKILL.md) |
| Carrinho, pedidos WhatsApp e faturamento | [katalu-pedidos](../.agents/skills/katalu-pedidos/SKILL.md) |
| OAuth, checkout e webhooks da Loja Virtual | [katalu-mercado-pago](../.agents/skills/katalu-mercado-pago/SKILL.md) |
| Assinatura da plataforma, conciliação e troca de provedor | [katalu-conciliacao-saas](../.agents/skills/katalu-conciliacao-saas/SKILL.md) |
| Cotações, retirada e frete da Loja Virtual | [katalu-melhor-envio](../.agents/skills/katalu-melhor-envio/SKILL.md) |
| Envio e entrega de imagens pelo R2 | [katalu-midia-r2](../.agents/skills/katalu-midia-r2/SKILL.md) |
| Erros, logs, deploy, incidentes e desempenho | [katalu-operacao](../.agents/skills/katalu-operacao/SKILL.md) |
| Cadastro, recuperação, equipe, ativação e e-mail | [katalu-conta-onboarding](../.agents/skills/katalu-conta-onboarding/SKILL.md) |
| Slug, domínio próprio, DNS e certificados | [katalu-dominios](../.agents/skills/katalu-dominios/SKILL.md) |
| Cadastro de clientes, relatórios, exportação e LGPD | [katalu-clientes-financeiro](../.agents/skills/katalu-clientes-financeiro/SKILL.md) |
| Configuração e implementação do Worker | [workers-best-practices](../.agents/skills/workers-best-practices/SKILL.md) · [Cloudflare, revisão ff191de](https://github.com/cloudflare/skills/tree/ff191de7d903788eceaf516a514ae7d3b56b924a/skills/workers-best-practices) |

- [katalu-privacidade](../.agents/skills/katalu-privacidade/SKILL.md) — cookies, armazenamento local, consentimento, política e testes.
