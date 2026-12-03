# Release parcial — autorização do proprietário 03/12/2026
Pacote de #72/#73/#76 sobre main 134d3fac9 sem sobrescrever as mudanças paralelas. Sem SQL, Asaas, Stream ou mudança de preço vigente.
- Preview global e endpoint de cotação desabilitados. Link /?simulador=1#planos abre apenas simulador sem CTA de contratação. Página comum mantém oferta vigente. Não é link privado nem controle de autorização.
- Homologação obrigatória no release oficial; scanners e checagens de migração preservados.
- PRs #70/#75/#81/#83/#84 continuam isolados. Revisar bases após o release.

## Revisão comercial e visual v2 — pedido do proprietário
- Catálogo R$14,90, loja virtual R$19,90; cada faixa adicional de produtos ou fotos acrescenta R$3,00. Máximos combinados R$41,90/R$46,90. Tabela v1 arquivada; v2 invalida rascunhos antigos e cotações antigas. A cobrança comercial vigente não foi alterada.
- Preços somente no resumo; título acima do card no simulador; opções menores; resumo fixo durante rolagem desktop e fluxo vertical no celular. Vídeo excluído da seleção inicial, inclusive URL/rascunho antigo; preview de upgrade apenas no painel de conta com assinatura ativa quando a flag estiver habilitada. Sem contratação de vídeos ou planos, sem alteração de flags ou SQL.
- Testes recalculados para todas as 56 combinações base e extras de vídeo; Playwright/axe confere ausência de preço nas opções e vídeo na contratação, título acima do card e rascunho sem extras. CI pendente.
