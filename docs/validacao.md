# Evidências desta revisão

| Ambiente | Resultado |
|---|---|
| Node 24 local | Build TanStack/Nitro gerou cliente, SSR e Worker Cloudflare. TypeScript passou. Instalação independente com package-lock validada antes de registrar as dependências do teste de navegador. |
| PostgreSQL local, PGlite | Duas lojas fictícias. Leitura e gravação entre tenants bloqueadas. Acesso negado antes do primeiro pagamento. Publicação pós-pagamento, pedido online pendente com replay, evento duplicado, evento de atraso fora de ordem, estorno e nova cobrança confirmada. |
| HTTP local | Landing, vitrine, produto, cache no-store e autorização das rotas internas. |
| Chromium local, 390 px | Busca, carrinho, envio de demonstração e página de produto. Axe-core sem violações na landing e na vitrine amostradas. Cores personalizadas testadas numericamente com contraste mínimo 4,5:1. |
| Supabase hospedado, Asaas Sandbox e Cloudflare publicado | Sem validação nesta revisão. Exigem recursos separados e credenciais de teste. |

O teste do navegador usa apenas a vitrine fictícia. Com a aplicação local rodando na porta 4177, execute `npx playwright install chromium --only-shell` e `node tests/browser-smoke.cjs`. É possível usar Chromium instalado com `CHROMIUM_EXECUTABLE`.

O projeto não foi enviado para o destino remoto porque a visibilidade observada em `novofacebookjeancarlos-lang/nova-katalu` é pública. O preço R$ 29,90, a primeira cobrança via Pix e a suspensão quando expira o período pago são parâmetros de desenvolvimento.
