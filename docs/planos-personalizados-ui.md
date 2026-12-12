# Fase 2 — Preview de planos personalizados

Branch dependente da fase 1, PR #72. Nenhum pagamento, mudança de plano, migração ou publicação. Flag VITE_PERSONALIZED_PLAN_PREVIEW=false por padrão; apenas para build/servidor de desenvolvimento isolado. A UI atual permanece quando a flag está desligada.

- Card compartilhado na home, checkout público, Meu plano e final do onboarding. Usa tokens Remote/Vitrina, inputs nativos, resumo vivo e disposição adaptativa. Ainda não é fluxo de compra.
- Seleção salva por 7 dias no navegador, transportada por query para o domínio do app, revalidada e preservada no login/cadastro/onboarding do mesmo navegador. Não é uma assinatura, não inclui preço ou autorização, não altera metadata de usuário. Entre dispositivos ou após limpar storage a seleção não é garantida.
- "Salvar simulação" em vez de "Contratar": o checkout real ainda usa regras vigentes; por segurança não conectamos cotação ao gateway. A contratação verdadeira só virá depois de banco e sandbox.
- Limite atingido: componente preparado para abrir faixa acima (sem integração ao enforcement ainda). Ignora rascunho anterior nesse contexto.
- Testes unitários de transporte/validação/expiração/upgrade e Playwright/axe nas larguras 390, 768, 1440 e 1920. CI executa o teste do simulador antes dos testes gerais. Verificar screenshots e contraste; nenhuma evidência visual aprovada antes de CI.
- Fase 1: run 47107715801 confirmou npm ci, typecheck, arquitetura, npm test, build e scanner de bundle; verificação de segredos no histórico falhou, a UI geral falhou, IA, pedidos e Control passaram. Bloqueia promoção. Não ignorar ou suprimir a falha.
- Skills revisadas: vitrina-design-system, frontend-design, ui-ux-pro-max, bencium-controlled-ux-designer (aplicados tokens aprovados, sem nova identidade), composition-patterns, react-best-practices, web-design-guidelines. Sem comparação visual com PNG originais e sem revisão independente ainda.

## Validação e correção do preview
- Run 47108576421: typecheck, arquitetura, npm test, build e scanner de bundle aprovados; teste visual falhou após seleção (total observado R$14,90, esperado R$23,90). Control passou. Scanner de histórico falhou.
- Hipótese: interação no HTML renderizado pelo servidor antes de hidratar. Card agora marca prontidão após restaurar seleção, mantém controles inertes até esse momento, teste aguarda interação real e atualização do total após cada clique. A hipótese só será confirmada com nova execução de CI; não declarar a correção validada antes disso.
