# Nova Katálu

## Skills obrigatórias

Antes de editar, abra o `SKILL.md` de cada skill aplicável em `.agents/skills/` e siga seu roteiro. Use `docs/skills.md` para localizar a origem e a revisão. Se uma skill estiver indisponível ou entrar em conflito com uma regra do projeto, registre o motivo e a decisão. Na entrega, registre as skills usadas, as evidências, o estado e as pendências.

| Trabalho | Skills a consultar |
|---|---|
| Layout, fluxos e formulários | frontend-design, ui-ux-pro-max, bencium-controlled-ux-designer |
| Componentes e revisão da interface | composition-patterns, react-best-practices, web-design-guidelines |
| Banco, Auth, RPCs e RLS | supabase, supabase-postgres-best-practices |
| Assinatura SaaS | asaas-billing |
| Paridade funcional | migracao-katalu |
| Planejamento, erros e entrega | writing-plans, systematic-debugging ao investigar falhas, requesting-code-review e verification-before-completion |

## Direção visual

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
