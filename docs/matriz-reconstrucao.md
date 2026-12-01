# Aceite da reconstrução

| Área | Estado | Evidência necessária |
|---|---|---|
| Referências 01–25 | Revisão em andamento | Inspeção individual e medições |
| Design system | Base de tokens, tabela e diálogo | Catálogo interno e estados de interação |
| App shell e dashboard | Dashboard operacional refeito na branch; shell em andamento | CI do dashboard, navegação, troca de loja e comparação visual em quatro larguras |
| Clientes, categorias, pedidos e faturamento | Interface nova em branch de reconstrução | Comparação antes/depois e CRUD no ambiente de teste |
| Produtos, estoque, importação e aparência | Em andamento | Variações, mídia, estoque e publicação |
| Minha vitrine, conta e assinatura | Pendente | Retorno de sessão, cobrança e prévia |
| Control | Em andamento | Papéis e trilha administrativa |
| Catálogo e loja virtual | Em andamento | Banner completo e jornada por modo |
| Login, recuperação e onboarding | Em andamento | Confirmação, retomada e publicação |
| Landing | Última área | Capturas da plataforma reconstruída |
| Homologação | Pendente | CI, build publicado e verificação em quatro larguras |

## Ponto de continuidade

As 25 referências foram inspecionadas individualmente em `referencias-remotas.md`. Control, autenticação, produtos, estoque, importação e vitrine foram integrados na branch. TypeScript, build, testes de banco local e Playwright com respostas simuladas passaram em 1440 e 390 px na integração inicial. A revisão isolada do Control passou nas quatro larguras. A atualização de tabela móvel deve ser reverificada após integração.

Em 01/12, foi reconstruída a visão geral do lojista em `src/components/merchant/overview.tsx` e `overview.css`, com cards reais de pedidos, fila de confirmação, faturamento confirmado e produtos publicados; melhorias de tabela de pedidos, prévia da vitrine e responsividade. A execução de CI do commit `c378db1` começou e ainda precisa ter resultado consultado. Não é aceite final. A próxima etapa é concluir o catálogo interno do design system e substituir integralmente o restante do shell, onboarding, aparência, Minha vitrine, conta e assinatura. Em seguida validar integrações reais, comparar capturas, retirar os estilos restantes da base antiga, reconstruir a landing e publicar a branch em homologação. Pagamento do comprador, frete e feed de vídeos ainda carecem de implementação ou homologação. O main não recebeu esta reconstrução.
