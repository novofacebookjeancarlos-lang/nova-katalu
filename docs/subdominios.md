# Endereços canônicos da plataforma mensal
- https://kataluu.com.br/ — site comercial.
- https://app.kataluu.com.br/ — painel. Áreas internas usam ?secao=...; acesso, conta, onboarding e assinatura usam ?area=acesso, conta, onboarding e checkout no mesmo host.
- https://control.kataluu.com.br/ — super admin; autenticação exclusiva nesse host, ?area=acesso.
- https://<slug>.kataluu.com.br/ e o hostname próprio verificado usam a raiz para a home, `/categoria/<categoria>` e `/produto/<id>`. URLs antigas da própria vitrine redirecionam para o endereço curto. Demos preservadas.
- Páginas legais seguem disponíveis em `/termos`, `/privacidade` e `/cookies`.
- APIs, mídia e webhooks mantêm os caminhos técnicos. Não compartilhar cookies/tokens entre subdomínios de lojistas. O domínio anual não participa.
## Ativação segura
Raízes app e control e suas reescritas funcionam independentemente do flag. Rotas antigas do domínio comercial permanecem disponíveis até a variável GitHub Actions KATALU_CANONICAL_HOSTS=true (build VITE_KATALU_CANONICAL_HOSTS). Após ativação, redirecionamentos 302 no servidor e reescritas do router. O rollout usa 302 sem cache para reversão.
Antes de ativar:
1. Confirmar DNS e TLS de app, control e wildcard, vinculados ao mesmo Worker mensal. Verificar /api/health de cada.
2. No Supabase mensal, adicionar URLs exatas de retorno https://app.kataluu.com.br/onboarding, https://app.kataluu.com.br/acesso?modo=redefinir, https://app.kataluu.com.br/conta e respectivos URLs de área canônica; preservar temporariamente os retornos antigos. Não liberar wildcard de autenticação para vitrines. Validar signup, recuperação e confirmação de e-mail.
3. Se integrações OAuth estão habilitadas, alinhar o redirect URI do provedor e Worker ao origin app (cookie de nonce é host-only). Não ampliar o cookie para todo o domínio. Testar fluxo completo antes de ativar.
4. Testar login do lojista, conta/assinatura na mesma sessão, login/MFA Control isolado, navegação e pedido público. Sessões antigas do domínio comercial não são transferidas automaticamente: novo login necessário.
5. Ativar variável KATALU_CANONICAL_HOSTS=true no GitHub, publicar e testar redirecionamentos. Reverter variável e republicar se necessário.
O flag permanece desativado até confirmar a infraestrutura e os callbacks de autenticação. Não foram alteradas configurações DNS, Supabase ou integrações neste commit.
