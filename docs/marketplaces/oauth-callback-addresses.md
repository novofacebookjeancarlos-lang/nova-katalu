# Endereços OAuth para cadastro dos aplicativos — 07/12/2026

Reserva definitiva de três URLs HTTPS, um único ingress de integração, no host canônico do painel:

| Canal | Redirect URI exata |
|---|---|
| TikTok Shop | https://app.kataluu.com.br/api/integrations/marketplace/callback/tiktok-shop |
| Mercado Livre | https://app.kataluu.com.br/api/integrations/marketplace/callback/mercado-livre |
| Shopee | https://app.kataluu.com.br/api/integrations/marketplace/callback/shopee |

**Estado:** endereços implementados nesta branch, ainda não publicados. Só registrar no console após confirmar GET/HEAD HTTPS no Worker publicado, e somente se o portal permitir cadastro do app antes da troca de tokens. Resposta de visita sem parâmetros identifica expressamente que a conexão ainda está desativada. Nenhuma simulação de autorização bem-sucedida. Qualquer callback com parâmetros é rejeitado 503, sem log, armazenamento, redirecionamento ou contato com provedor. Outros hosts são rejeitados 404, métodos não previstos 405. Não aceitar códigos, CPF, credenciais ou tokens até contrato oficial completo e autorização de sandbox.

Reutilização de infraestrutura: mesmo namespace /api/integrations, host app canônico, broker OAuth e tabelas M1/M2 permanecem inalterados. Uma única função de roteamento, sem rotas de negócio paralelas; middleware delega todos os demais caminhos ao fluxo anterior. MP/ME continuam usando /api/integrations/callback. Não alterar checkout, cobrança, flags ou plataforma antiga. Não registrar webhook de callback como endpoint de notificações.

Próximo passo M3/M5: confirmar na documentação oficial, por canal, parâmetros e resposta do redirect, state/nonce e vínculo com sessão/loja, PKCE quando suportado, troca/renovação/revogação, identidade da conta e escopos. Integrar a verificação ao mesmo broker e tentativas canônicas, sem confundir provider com MP/ME. Só então aceitar callbacks reais; exigir tests e autorização. Os arquivos do agente coletam 36 operações parciais; não incluem os fluxos completos de autorização. Sem alteração de banco ou segredo. A consulta pública de autorização não retornou os contratos integrais (TikTok página JS; ML e Shopee inacessíveis). Nenhum protocolo inventado.

Verificação: testes unitários de endereços, rejeição de código, hosts, métodos e preservação de rotas existentes. CI e deploy oficial obrigatórios. Após deploy, verificar GET/HEAD e callback sintético sem dados reais, sem iniciar OAuth. Reversão pelo release anterior; endereços não devem ser mudados após cadastrados.
