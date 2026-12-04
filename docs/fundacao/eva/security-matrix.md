# Matriz de testes negativos — SEG-08/SEG-11 e requisitos seção 15
Todos os casos em banco PGlite ou homologação independente, com fixtures A/B, IDs fictícios e provedores sandbox/mock. Proibido usar contas, pedidos ou cobranças reais. Para cada caso coletar status, corpo sanitizado, contagem e estado antes/depois; passar somente se positivo autorizado também funciona. Negação de leitura deve retornar nenhum dado ou 401/403/404; uma resposta 200 sem dados pode ser válida para RLS. Erro inesperado 500 NÃO é aprovação.

| Identidade / cenário | Ação | Resultado esperado | Cobertura |
|---|---|---|---|
| Anônimo | Ler produtos privados ou cobranças diretamente | Negado; somente DTO de catálogo publicado | tenant.test.mjs + HTTP pendente |
| Lojista A | Ler seu produto e suas cobranças | Permitido conforme política | tenant.test.mjs |
| Lojista B | Ler/alterar produto A; ler/alterar cobrança A | Negado, A não muda | tenant.test.mjs |
| Funcionário viewer A | Consultar papel; editar produto ou ler cobrança A | Papel viewer verdadeiro, owner/manager falso, operações negadas | tenant.test.mjs |
| Administrador AAL1 sem code session | control_metrics / operação de Control | Negado | tenant.test.mjs |
| Administrador AAL2 | control_metrics | Permitido | tenant.test.mjs |
| Usuário suspenso | Ler produto e acessar painel | Negado imediatamente | tenant.test.mjs |
| Usuário reativado com sessão revogada | Reusar JWT anterior | Negado | tenant.test.mjs |
| JWT expirado, assinatura inválida, issuer de outro projeto | Rotas privadas e PostgREST | 401/403; sem efeitos; não simular JWT em produção | HTTP pendente |
| Admin AAL2 com sessão removida fora do Control | Reusar token válido até expiração | Verificar revogação; definir requisito e bloquear ação sensível | HTTP pendente |
| Lojista B | GET/POST de pedidos, alterações de estoque, URLs de imagens privadas A | Sem leitura/mutação, não revelar existência | HTTP pendente |
| B com store_id A | RPC financeira e tentativa de status paid | Negado; contrato e valores inalterados | SQL parcial + HTTP pendente |
| Anônimo | Checkout com preço adulterado e quantidade inválida | Cálculo server-side e rejeição de quantidade/estoque; mock | HTTP pendente; agente financeiro |
| OAuth A/B | state de outra sessão/loja, replay, redirect externo, token expirado | Negado e token não exposto | HTTP pendente |
| Upload A/B | MIME falso, >5MB, caminho alheio, rate limit, chave draft | Negado, sem objeto indevido | testes existentes media-signature; HTTP pendente |
| ZIP | ../, caminho absoluto, arquivo duplicado, expansão abusiva | Rejeição controlada | testes existentes catalog-import; executar |
| XSS/CSRF/SSRF | Payloads inertes em nome/descrição, origin cruzada, URLs privadas (mock) | Escape, origem/autorizações verificadas, egress restrito | HTTP/Playwright pendente |
| Webhook | assinatura inválida, replay, evento fora do ambiente | Negado ou idempotente, sem pagamento | regressão existente; executar |

PGlite usa claims simuladas e não prova verificação real do JWT, CORS/CSRF, sessão Auth ou o runtime Worker. Os testes novos foram preparados; executar em checkout com npm ci. Não testar endpoints reais de produção.
