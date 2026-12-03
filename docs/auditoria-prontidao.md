# Auditoria de prontidão da Nova Katálu

**Parecer da fase 1 — não abrir a venda geral.** As páginas públicas de termos e privacidade ainda se apresentam como textos de homologação. O checkout e a assinatura têm testes locais, mas o ciclo comercial com provedores sandbox e a jornada contínua do lojista permanecem sem validação. A cobertura local de isolamento e pagamentos apresentou resultados positivos em cenários delimitados. O teste geral da vitrine apontou duas violações de acessibilidade.

Base auditada: `30b3bfb12de52e872b82fbbbda43d0af95e313b3`. Execução em 3 de dezembro de 2026, hora de Brasília. Ambientes usados: PGlite em memória, Chromium com respostas simuladas e Vite em loopback com credenciais fictícias. Dados e configurações de produção ficaram fora da auditoria.

## Evidências de execução

| ID | Comando e ambiente | Resultado |
|---|---|---|
| E1 | `npm run check` e `node scripts/check-architecture.mjs`, local | TypeScript aprovado. Verificador examinou 1 arquivo autoral da faixa identificada pelo script, com limite de 300 linhas. |
| E2 | `npm test`, local com PGlite e fixtures | 61/61 testes originais aprovados. O rerun com os testes de prontidão é registrado ao fim do relatório. |
| E3 | `VITE_SUPABASE_URL=https://vitrina-test.supabase.co VITE_SUPABASE_PUBLISHABLE_KEY=fixture npm run build` e `node scripts/check-client-secrets.mjs` | Build gerou `.output/public`. O verificador não encontrou padrão de credencial privilegiada. |
| E4 | `CHROMIUM_EXECUTABLE=/tmp/chromium npm run check:ui` | Falha em `tests/ui-forms.cjs:552`, no axe da vitrine demo, com `label-content-name-mismatch` e `page-has-heading-one`. A asserção interrompe a suíte. |
| E5 | `CHROMIUM_EXECUTABLE=/tmp/chromium node tests/ui-control.cjs` e `node tests/ui-ai.cjs` com o mesmo Chromium | Os dois fluxos passaram em 390, 768, 1440 e 1920 px. Métricas, recarga e operações usam respostas simuladas. |
| E6 | `CHROMIUM_EXECUTABLE=/tmp/chromium node tests/ui-orders.cjs` | A suíte percorre tabela, foco, confirmação e atualização com fixtures. Saída final registrada abaixo. |
| E7 | `curl -sSI http://127.0.0.1:4266/<rota>` e GET por `curl` no Vite | `/`, `/loja/~geral`, `/painel`, `/control`, `/checkout`, `/termos` e `/privacidade` retornaram 200. Páginas HTML sem CSP, HSTS, X-Frame-Options, Referrer-Policy, Permissions-Policy e X-Robots-Tag no preview local. Health 503 com dependências fictícias e `nosniff`. Robots e sitemap 404. TLS de preview hospedado pendente. |
| E8 | `curl -X <método> -H 'Authorization: Bearer audit-invalid-fixture' ...`, Vite, corpo `{}` | AI/media 400, billing account/start 503, reconcile/webhook 401, control bootstrap 404, disconnect 500, callback 303, quote/checkout/mp-webhook 503, status 200. `GET integrations/start` retornou 200 e não exercitou o POST. Os 400/404/500/503 sem serviço e os endpoints públicos não provam validação de token. |
| E9 | `node --experimental-strip-types --test tests/readiness-*.test.mjs` | Reset com Auth simulado, guardas locais de IA/upload/jobs/webhook, isolamento bidirecional em categorias/clientes/produtos e contadores de checkout/cotação verificados. |
| E10 | `npm audit --json` | 8 entradas, 7 altas e 1 moderada. A moderada direta é `fflate` (GHSA-px8p-9vwx-vf98). O importador usa `Unzip`/streaming em `src/lib/catalog-import/archive.ts:2`. A exploração ou o alcance do advisory no fluxo da aplicação não foram inferidos. |
| E11 | Lighthouse mobile via CLI, preview local; busca de `docker`, `zap.sh`, `supabase` e `gitleaks` no PATH | A primeira tentativa Lighthouse falhou ao abrir a porta de depuração. ZAP e Advisor hospedado pendentes; ausência de executáveis locais e de alvo sandbox verificado. |
| E12 | `rg` dirigido em `src`, `public`, `supabase/migrations` e workflows | Evidência de implementação e lacunas. Itens que dependem de comportamento real continuam como NÃO TESTADO ou AÇÃO DO PROPRIETÁRIO. |

## Checklist de aceite

OK parcial é descrito como subteste na coluna de evidência. O status refere-se à linha inteira do checklist.

| Item | Status | Prioridade | Evidência e próximo passo |
|---|---|---|---|
| A1 Cadastro, duplicidade, confirmação | NÃO TESTADO | P0 | E12, `src/features/auth/credentials.ts:29`. App diferencia confirmação e sessão fornecida pelo Auth. Validar duplicidade, confirmação obrigatória e bloqueio de sessão no sandbox. |
| A2 Login, enumeração, atraso | AÇÃO DO PROPRIETÁRIO | P0 | E12, `credentials.ts:22`, mensagem genérica para credencial inválida e mensagem própria de conta não confirmada. Validar distinções observáveis e limites no Auth isolado. |
| A3 Reset, link, revogação | NÃO TESTADO | P0 | E9 prova callback e guardas locais. `credentials.ts:51` chama `updateUser` sem revogação explícita no app. Provar expiração, uso único, revogação e resposta uniforme com contas reais de teste. |
| A4 Troca logada de e-mail e senha | NÃO TESTADO | P0 | E12, `src/routes/conta.tsx:36` delega confirmação ao Auth. Validar reautenticação e confirmação dos dois endereços conforme política. |
| A5 Logout e troca de usuário | NÃO TESTADO | P1 | E12, `src/components/merchant.tsx:65` chama `signOut`; `src/features/control/index.tsx:87` usa escopo local. Validar revogação e limpar estado por conta. |
| A6 Política de senha | AÇÃO DO PROPRIETÁRIO | P0 | E12, `credentials.ts:6` define 8 caracteres no app. Verificar política e senhas vazadas no Auth. |
| A7 MFA do Control | NÃO TESTADO | P0 | E5 e E12, `src/features/control/mfa.tsx:8`, UI tenta TOTP e exige AAL2 na verificação. Provar cobertura RPC/API e procedimento de recuperação no Auth. |
| A8 Reset celular e webmail | AÇÃO DO PROPRIETÁRIO | P0 | E9 verifica formato do redirect no mock. Testar link recebido no dispositivo, domínio e reuso. |
| B1 Armazenamento de sessão | FALHA | P0 | SEG-09/10. E7/E12, `src/lib/supabase.ts:6` usa cliente de navegador padrão, e E5 injeta sessão em localStorage nas fixtures. Falta CSP na resposta local. Rever arquitetura de sessão e aplicar CSP testada. |
| B2 Expiração, rotação e reuso | AÇÃO DO PROPRIETÁRIO | P0 | E12, cliente padrão do Supabase. Registrar parâmetros do Auth e testar reuso e duração real com duas sessões. |
| B3 Tokens em APIs e RPCs | NÃO TESTADO | P0 | E8/E9. Negação local confirmada em IA, media, reconcile e webhook com fixtures. Seguir a matriz de atores e tokens em todo endpoint protegido; status/plans públicos têm contrato próprio. |
| B4 Segredos públicos | OK | P0 | SEG-01, E3. O build de fixture e scanner não expuseram padrão privilegiado. Segredos reais do Worker são verificação operacional separada. |
| B5 Redirect URLs do Auth | AÇÃO DO PROPRIETÁRIO | P0 | E9/E12, `credentials.ts:34,45`. Revisar allowlist no painel do ambiente dedicado e documentar a política da produção sem acesso nesta fase. |
| B6 Rotação de segredos | AÇÃO DO PROPRIETÁRIO | P0 | E12, `.github/workflows/release-production.yml:81`. Ensaiar em sandbox com chaves novas e coordenação do webhook. |
| C1 A/B REST em todos os recursos | NÃO TESTADO | P0 | DAD-06, E2/E9. SQL local prova subconjuntos de catálogo, assinaturas, IA, integrações e imagens; falta matriz completa por REST e tokens reais. |
| C2 Superfície anônima | NÃO TESTADO | P0 | E2, `tests/database.test.mjs:25,150`, contratos públicos no PGlite. Enumerar grants efetivos no sandbox e repetir consultas como anon. |
| C3 Control, RPCs e store_members | NÃO TESTADO | P0 | E2/E5, `tests/database.test.mjs:40`, teste SQL de escalada e UI de negação. Validar todas as rotas/RPCs no sandbox. |
| C4 RLS, Advisor e definers | AÇÃO DO PROPRIETÁRIO | P0 | E11. Migrações aplicadas no PGlite; Advisor do projeto de teste e inventário de privilégios efetivos pendentes. |
| C5 Suspensão, expiração e cache | NÃO TESTADO | P0 | E2, `tests/database.test.mjs` e `tests/subscription-access.test.mjs:5`. Falta combinar storefront, checkout, painel e cache real no preview. |
| C6 Upload e imagem privada da IA | NÃO TESTADO | P0 | E2/E9, `src/routes/api.media.ts:29`, `src/features/merchant-ai/service.server.ts:193`. Há guarda e testes locais. Falta validar objeto dedicado, acesso cruzado e URL direta do bucket. |
| D1 Turnstile | FALHA | P0 | SEG-08. E12, busca `rg -in 'turnstile|captchaToken|siteverify' src` sem resultado. Implementar integração cliente/servidor e provar falha fechada nas operações caras. |
| D2 Limites por rota | NÃO TESTADO | P0 | E9, `supabase/migrations/20261202120011_storefront_rate_limit.sql:22` limita cotação 30, checkout 10 por chave e janela de 10 min. Cobrir status, upload, Auth, IA, webhooks e resposta HTTP, com tráfego legítimo. |
| D3 SMTP próprio e limites | AÇÃO DO PROPRIETÁRIO | P0 | E11, configuração do Auth está fora do código. Medir entrega e limites no sandbox. |
| D4 100 logins/resets | NÃO TESTADO | P0 | E11. Sem projeto Auth dedicado confirmado. Executar exclusivamente no sandbox após autorização operacional. |
| E1 Cabeçalhos e TLS | FALHA | P0 | SEG-09, E7. Cabeçalhos ausentes no HTML local; `.output/public/_headers` só tem cache de assets. Aplicar no Worker e verificar TLS/cabeçalhos no preview. |
| E2 CSP/HSTS/cookies | FALHA | P0 | E7/E12, `src/routes/api.integrations.start.ts:41` gera cookie OAuth; verificar atributos no preview. Implementar CSP testada com dependências e proteção de framing. |
| E3 CSRF e CORS | NÃO TESTADO | P0 | E12, `src/start.ts:13` aplica middleware a server functions. E9 cobre quatro rotas. Validar separadamente rotas REST, origens e métodos. |
| E4 XSS e validação de URLs | NÃO TESTADO | P0 | E12, busca por `dangerouslySetInnerHTML` sem ocorrência em `src`. Testar renderização e protocolos dos campos no preview. |
| E5 Upload por assinatura | NÃO TESTADO | P0 | E2, `tests/media-signature.test.mjs:6` prova rejeição de HTML disfarçado. Falta testar limites HTTP e cache no armazenamento de teste. |
| E6 SSRF/redirecionamentos | NÃO TESTADO | P0 | E2, `tests/commerce-oauth.test.mjs:39` cobre callback estático. Falta validar política de URLs na importação/mídia e redirects de Auth e OAuth no preview. |
| F1 Ciclo Asaas | AÇÃO DO PROPRIETÁRIO | P0 | E2 tem snapshots, datas, Pix simulado e regras de cobrança. Falta Pix/cartão e ciclo de eventos em sandbox, incluindo falha e idempotência. |
| F2 Separação de ambientes | NÃO TESTADO | P0 | E2, `tests/asaas-environment.test.mjs:5,16`. Seleção da API testada; validar configurações do Worker sandbox e recusa de registros do ambiente oposto. |
| F3 Mercado Pago e Melhor Envio | AÇÃO DO PROPRIETÁRIO | P0 | E2, `tests/storefront-checkout.test.mjs:44`, testes de OAuth e webhook. Completar conectar, revogar, cotar, pagar, repetir e estornar em sandbox. |
| F4 WhatsApp | NÃO TESTADO | P0 | E2, `tests/database.test.mjs` exercita pedido e mudanças de estado. Falta jornada móvel com abertura do WhatsApp, recuperação e código curto. |
| F5 Concorrência de estoque | NÃO TESTADO | P0 | E2 prova controles sobre saldo e idempotência em PGlite. Falta corrida com duas conexões e uma unidade em Postgres sandbox. |
| F6 Notas e comprovantes | AÇÃO DO PROPRIETÁRIO | P0 | E12, interface de cobrança em `src/features/platform-subscription/plan-sections.tsx`. Validar emissão fiscal da mensalidade com contador e testar entrega. |
| G1 Termos comerciais | FALHA | P0 | E7/E12, `src/routes/termos.tsx:3` exibe termos provisórios. Substituir por versão aprovada. |
| G2 Política de privacidade | FALHA | P0 | E7/E12, `src/routes/privacidade.tsx:3` cobre homologação. Publicar inventário real, operadores, retenção, transferências e canal de direitos. |
| G3 Cookies/rastreadores | NÃO TESTADO | P1 | E12, busca em `src` por `fbq`, `gtag`. Fazer inventário de armazenamento e rede com consentimento, incluindo scripts externos. |
| G4 Cancelamento/reembolso | FALHA | P0 | E7, termos provisórios sem política comercial. Publicar fluxo, prazos e canais aprovados pelo jurídico. |
| G5 Identificação do fornecedor | AÇÃO DO PROPRIETÁRIO | P0 | E7/E12, `src/routes/termos.tsx:3`. Confirmar dados oficiais e validar rodapé/contato com jurídico. |
| G6 Privacidade do comprador | FALHA | P0 | E12, `src/features/storefront-checkout/checkout-form.tsx`. Busca por aviso de privacidade no formulário sem resultado. Definir papéis e publicar aviso. |
| G7 Exportar e excluir conta | NÃO TESTADO | P0 | E12, `src/routes/conta.tsx` e inventário de rotas. Sem prova de processo operacional. Definir verificação de identidade, exportação e exclusão/retenção. |
| G8 404/500, manutenção e contato | NÃO TESTADO | P1 | E7/E12, `src/routes/__root.tsx:39,46`, interface de erro e 404 existente. Testar falha simulada, canal de atendimento e manutenção. |
| G9 Aceite versionado | FALHA | P0 | E12, `src/features/auth/access.tsx:114` só contém links e `credentials.ts:34` não registra versão/data. Implementar aceite auditável, com decisão jurídica sobre metadados. |
| G10 Rascunhos jurídicos | OK | P0 | Rascunhos-modelo abaixo usam as superfícies confirmadas por E7/E12. Publicação condicionada à revisão jurídica. |
| H1 Templates Auth | AÇÃO DO PROPRIETÁRIO | P0 | E9 só valida callback. Conferir quatro templates e testar URLs reais de sandbox. |
| H2 SMTP, SPF/DKIM/DMARC | AÇÃO DO PROPRIETÁRIO | P0 | E11, sem painel/valores verificados. Obter valores do provedor e validar DNS dedicado. |
| H3 E-mails operacionais | NÃO TESTADO | P1 | E12, cobrança e pedidos têm eventos/estados; não houve comprovação de entrega. Inventariar por evento, canal e responsável. |
| H4 Gmail e Outlook | AÇÃO DO PROPRIETÁRIO | P0 | E11, sem caixas autorizadas de teste. Executar entrega e registrar cabeçalhos de autenticação e pasta de recebimento. |
| I1 DNS, TLS e canônicos | AÇÃO DO PROPRIETÁRIO | P0 | E7 não cobre TLS. E2 cobre hosts canônicos no código. Usar preview dedicado, consultar DNS/certificado e testar redirects; nenhuma sondagem à produção nesta fase. |
| I2 Domínio próprio | NÃO TESTADO | P1 | E12 e `docs/matriz-homologacao.md`: fluxo precisa de verificação publicada. Validar CNAME, ownership, remoção e erro em domínio de teste. |
| I3 Cron e health | AÇÃO DO PROPRIETÁRIO | P0 | E7, health local 503; `src/routes/api.billing.reconcile.ts` tem rota. Confirmar agenda versionada, execução e check profundo no sandbox. |
| I4 Segredos do Worker | AÇÃO DO PROPRIETÁRIO | P0 | E12, `release-production.yml:81` verifica nomes. Validar apenas existência no preview, sem copiar valores aos logs. |
| I5 Backup/restauração e rollback | AÇÃO DO PROPRIETÁRIO | P0 | SEG-18, E11. Provar restauração em destino separado e rollback de Worker preview, registrando versão e health. |
| I6 Monitoramento e alertas | AÇÃO DO PROPRIETÁRIO | P1 | E12, inspeção do workflow. Falta confirmar destinatário, thresholds e entrega de alertas. |
| J1 Lighthouse, imagens e fontes | NÃO TESTADO | P1 | E11. Repetir mobile no preview HTTPS e registrar LCP/CLS e ativos. |
| J2 Metadados, SEO e indexação | FALHA | P1 | E7, robots/sitemap 404. E12, `src/routes/__root.tsx:19` define Open Graph global e produto em `src/routes/loja.$slug.produto.$product.tsx:2` não define metadados. Adicionar regras e validar páginas suspensas e privadas. |
| J3 Acessibilidade | FALHA | P1 | E4, duas violações reproduzidas na vitrine. E5 passou para Control/IA. Corrigir nome do controle e hierarquia semântica, testar novamente em quatro larguras. |
| J4 Safari iOS, Android e PWA | NÃO TESTADO | P1 | E4/E5/E6 usam Chromium emulado por viewport. Validar dispositivos e manifest/ícones no preview. |
| K Jornada única | NÃO TESTADO | P0 | E2/E4/E5/E6/E9 são evidências por trecho. Falta execução contínua com confirmação real, sandbox, cancelamento/exclusão, vídeo e tempos. |
| L Katálu IA | NÃO TESTADO | P0 | E2/E5/E9 cobrem isolamento, reserva, recarga simulada e confirmação. `tests/ai-metered.test.mjs` prova débito e exclusão de franquia por loja. G2 bloqueia transparência; falta teste real de concorrência e isolamento com provedor dedicado. |
| M Qualidade | FALHA | P1 | E1/E2/E3/E10. Auditoria de dependências reportou 8 entradas. Fixação de Actions visível em `.github/workflows/quality.yml`; Gitleaks local, inventário de pacotes não usados e completude da variável de ambiente seguem sem aceite. |

## Prioridades para a fase 2

- **P0 comercial e privacidade:** G1, G2, G4, G6 e G9 são falhas demonstradas. G5, G7 e F6 precisam de dados, procedimento e revisão do proprietário.
- **P0 acesso e abuso:** B1, D1, E1 e E2 são falhas demonstradas em código/preview local. A, B2–B3, C, D2–D4 e E3–E6 são pré-requisitos de aceite ainda incompletos. Validar primeiro Auth, acesso A×B, Admin e políticas de resposta.
- **P0 financeiro e operação:** F, H1/H2/H4, I1/I3–I5, K e L ainda precisam do sandbox e/ou da validação operacional registrada na tabela. Reabrir o parecer só após a jornada contínua e o ensaio de restauração.
- **P1:** J2/J3 e M têm achados demonstrados. A5, G3/G8, H3, I2/I6, J1/J4 são lacunas de aceite. Avaliar cada advisory no pacote e contexto efetivamente usados.
- **P2:** Página de status pública e expansão da matriz de navegadores podem entrar depois dos itens acima.

## Ações do proprietário

1. **Separar homologação (A–F, H, I, K, L).** Criar projeto ou branch de teste no Supabase. Selecionar explicitamente o destino no CLI antes de aplicar as migrações em ambiente vazio. Criar duas contas fictícias de lojista, um administrador fictício e registros artificiais. Criar Worker de preview com nome, domínio e bucket R2 próprios. Configurar apenas URL, chave publicável e segredos desse ambiente. Conferir referências antes de executar testes. Conceder acesso ao preview aos responsáveis pela homologação.
2. **Configurar Auth (A, B, D, H).** Em Supabase → Authentication → URL Configuration, preencher Site URL com o domínio HTTPS aprovado do ambiente e cadastrar os destinos exatos de onboarding e reset. Em Attack Protection, revisar CAPTCHA, limites e proteção de senha conforme plano. Em Email Templates, revisar confirmação, recuperação, convite e troca de e-mail. Em SMTP, cadastrar credenciais do remetente de teste e enviar para caixas Gmail/Outlook autorizadas. Conferir link, idioma, marca, entrega e consumo único. Registrar configuração de sessão e repetir expiração/reuso com dois dispositivos. [Redirects](https://supabase.com/docs/guides/auth/redirect-urls) · [SMTP](https://supabase.com/docs/guides/auth/auth-smtp)
3. **DNS de e-mail (H2).** Copiar do provedor de e-mail os nomes e valores de SPF/DKIM para o DNS do domínio de envio. Verificar se existe SPF e consolidar no registro apropriado. Publicar DMARC em `_dmarc.<domínio-de-envio>` com política e destinatários definidos pelo responsável de e-mail. Validar com `dig TXT` e cabeçalhos recebidos. Os valores e seletores dependem do provedor e do domínio.
4. **Turnstile e rate limit (D).** No Cloudflare, criar widget para o host de preview. Entregar site key ao frontend e secret ao Auth/Worker conforme a integração. Após Fase 2, verificar `siteverify` e a ação/hostname esperados no servidor. Executar a sequência de 100 tentativas de login e reset exclusivamente no Auth de teste, registrar momento de bloqueio e testar recuperação e navegação normal. [Validação no servidor](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/)
5. **Sandbox financeiro (F e K).** Criar conta/chaves Asaas Sandbox e configurar webhook do Worker preview com token dedicado. Usar credenciais de teste do Mercado Pago, comprador/vendedor fictícios e aplicação sandbox do Melhor Envio. Cadastrar callbacks HTTPS exatos. Rodar a sequência de criação, pagamento, atraso, repetição, estorno, cancelamento e renovação. Conferir valores, saldo, estoque, status, comprovantes e conciliação. Antes da virada comercial, reconciliar no painel o modo, os IDs e as chaves de cada ambiente. Verificar que o modo oposto é recusado.
6. **DNS, Worker e monitoramento (I).** Nos painéis DNS e Workers & Pages, anexar somente hosts de preview, verificar certificado e registrar regras Edge. Conferir secrets declarados em `release-production.yml` por nome, sem ler valor em log. Ligar logs e registrar alertas de 5xx, conciliação, webhook, consumo e faturamento. Testar a entrega ao responsável e registrar a agenda e a execução do cron, além do health simples e profundo. Para rotação, gerar credencial substituta no provedor, atualizar o secret no Worker de teste, verificar health e uma operação real de teste, revogar a antiga após validação e repetir para tokens de job/webhook e R2. Coordenar a troca nos dois lados quando o provedor não oferece sobreposição.
7. **Advisor, backup e rollback (C4 e I5).** No projeto de teste, abrir Security Advisor e Performance Advisor e exportar só achados sanitizados. Conferir o plano de backup e PITR em Database → Backups. Restaurar uma cópia fictícia em projeto separado, comparar contagens, autenticar conta de teste e executar leitura de catálogo e verificação do bucket. No Worker de preview, anotar versão atual, publicar uma versão de teste e reverter pelo histórico de Deployments; conferir health e página pública. [Backups](https://supabase.com/docs/guides/platform/backups) · [Rollback](https://developers.cloudflare.com/workers/configuration/versions-and-deployments/rollbacks/)
8. **Jornada contínua (K).** No preview pronto, iniciar gravação antes do cadastro. Executar, na mesma jornada, confirmação, onboarding, produtos/variações/categorias/fotos/importação, identidade/WhatsApp/domínio, pagamento sandbox, publicação, pedido móvel, aprovação e estoque, Pix/cartão/frete, suspensão, reativação, cancelamento e exclusão. Registrar hora, ID fictício e evidência de cada transição. Encerrar a gravação após a confirmação de exclusão/retensão prevista.

## Revisão jurídica e contábil

- **Advogado:** aplicabilidade do CDC ao contrato do lojista e ao checkout do comprador, política de arrependimento/cancelamento, papéis e bases legais sob a LGPD, retenção, transferências, rastreadores, identificação do fornecedor, resposta a titulares, tratamento por IA e versão do aceite. Verificar [Decreto nº 7.962/2013](https://www.planalto.gov.br/ccivil_03/_ato2011-2014/2013/decreto/d7962.htm), [CDC](https://www.planalto.gov.br/ccivil_03/leis/l8078compilado.htm) e [orientação da ANPD sobre titulares](https://www.gov.br/anpd/pt-br/canais_atendimento/cidadao-titular-de-dados/denuncia-peticao-de-titular-referente-lgpd).
- **Contador:** regime e documento fiscal da assinatura e das recargas, CNPJ/razão social, momento de emissão, conciliação de pagamentos, estornos e retenção fiscal. Comprovante do provedor não foi validado como documento fiscal.

## Rascunhos-modelo — revisão de advogado obrigatória

**Termos de uso.** A Katálu, operada por [razão social e CNPJ], oferece painel para importar ou cadastrar produtos, escolher layout e publicar catálogo. O catálogo encaminha pedidos ao WhatsApp da loja. O checkout online e a cotação dependem da modalidade e das integrações disponíveis. As condições do plano, renovação, inadimplência, suspensão e reativação constarão da oferta aprovada antes da contratação. A cobrança da assinatura usa Asaas. A loja responde pela exatidão do catálogo e pela operação de suas vendas, conforme a repartição de responsabilidades a definir. Conteúdo, licença, suporte, propriedade e foro serão detalhados em [cláusulas aprovadas].

**Privacidade.** Para o painel, o serviço trata identificação e e-mail da conta, configurações, produtos, mídia, pedidos e referências de cobrança. O checkout pode tratar nome, telefone e endereço para pedido/entrega. O modo WhatsApp encaminha os dados do pedido à loja no WhatsApp. A infraestrutura usa Supabase e Cloudflare; cobranças podem usar Asaas, vendas online Mercado Pago e cotação Melhor Envio. A Katálu IA pode enviar ao provedor de IA a solicitação, contexto selecionado do catálogo e imagens/referências quando usadas. Completar com [inventário validado], [finalidades e bases], [retenção], [transferências], [papéis dos fornecedores] e [canal do encarregado/direitos]. A exclusão e exportação seguem [canal, verificação, fluxo e exceções aprovados].

**Cookies e armazenamento.** O painel usa armazenamento do navegador para manter a sessão. O fluxo de conexão de pagamentos/frete usa cookie temporário. A lista definitiva deve registrar [chave, domínio, finalidade, duração e categoria]. Se o inventário identificar rastreadores opcionais, incluir controles de escolha, revogação e contato [aprovados].

**Cancelamento e reembolso.** Solicite por [canal confirmado]. A confirmação explica a data efetiva, efeitos sobre renovação, catálogo, crédito de IA e dados. A seção de compras remotas deve refletir o direito de arrependimento e as hipóteses de reembolso conforme [aplicabilidade, prazo e procedimento validados pelo jurídico]. Conciliar o estado final com Asaas e validar emissão fiscal com contador.

**Aviso da vitrine.** Ao pedir nesta loja, seus dados de contato e, quando aplicável, endereço são enviados para processar o pedido, pagamento e entrega. Identificação do lojista e contato [dados da loja]. Papel de cada parte, integrações aplicáveis e canal de direitos [versão validada]. Disponibilizar links antes de enviar o pedido ou abrir WhatsApp.

**Rodapé e aceite.** `[razão social] · [CNPJ] · [endereço] · [e-mail] · [atendimento]`. Antes do cadastro, exibir links de termos e privacidade aprovados. Registrar a versão e data do aceite com o identificador da conta e os demais metadados definidos com jurídico.

## Reexecução e escopo da fase 1

Os testes `tests/readiness-auth.test.mjs`, `tests/readiness-api.test.mjs` e `tests/readiness-policies.test.mjs` entram automaticamente pelo glob atual de `npm test`. A jornada real, ZAP, Advisors, TLS público, SMTP, sandbox financeiro e painéis seguem como indicado na matriz. A fase 2 aguarda aprovação do proprietário.

### Resultados finais confirmados

- `npm test`: 64/64 passaram, incluindo os três novos testes. O teste HTTP de tokens usa backend Auth de loopback indisponível e prova negação local; validação criptográfica e identidade cruzada continuam no sandbox.
- `node tests/ui-orders.cjs`: 360, 390, 768, 1024, 1440 e 1920 px aprovados.
- `rg -l -i 'SUPABASE_SERVICE_ROLE_KEY|sk_live_[A-Za-z0-9]{12,}|BEGIN (RSA |EC )?PRIVATE KEY' .output/public`: nenhuma ocorrência.
- ARQ-01, inventário via `git ls-files src | xargs wc -l`: acima de 300 linhas, `src/components/merchant/workspace.css` (362) e `src/routeTree.gen.ts` (630, gerado). O verificador por diff e esse inventário têm escopos distintos.
- A chave de configuração de franquia de IA e os fluxos de confirmação de ações passaram em PGlite. O teste de UI usou créditos e recarga fictícios.

## Fase 2 — correções em revisão

As verificações abaixo foram feitas em worktrees locais e com fixtures. A main e a infraestrutura de produção ficaram fora dessa execução.

| Revisão | Evidência local | Pendência de aceite |
|---|---|---|
| [#59 Cabeçalhos](https://github.com/novofacebookjeancarlos-lang/nova-katalu/pull/59) | TypeScript, build, 63 testes e curl em seis rotas. Proteção de framing ativa na resposta HTML. | Testar no Worker HTTPS e ajustar a CSP completa, hoje em report-only. Revisar armazenamento de JWT e cache. |
| [#60 Turnstile no Auth](https://github.com/novofacebookjeancarlos-lang/nova-katalu/pull/60) | Testes de parâmetros, UI Control em quatro larguras e Chromium com widget simulado, que confirmou bloqueio, envio e renovação do desafio. | Configurar widget e Auth sandbox. Cobrir operações públicas e rate limits restantes. |
| [#61 HTTP 429](https://github.com/novofacebookjeancarlos-lang/nova-katalu/pull/61) | Cinco testes do módulo confirmam o limite de cotação/checkout e a resposta quando a cota é esgotada. | Validar aplicação do 429 em preview Cloudflare com banco sandbox. |
| [#62 SEO](https://github.com/novofacebookjeancarlos-lang/nova-katalu/pull/62) | TypeScript, testes unitários, curl para cabeçalho noindex, robots/sitemap e HTML de produto com Supabase simulado. | Validar canônicos no domínio de preview e ampliar sitemap quando houver inventário público aprovado. |
| [#63 Templates Auth](https://github.com/novofacebookjeancarlos-lang/nova-katalu/pull/63) | Parser HTML validou o destino da ação em quatro modelos. | Configurar SMTP/Auth e validar entrega. E-mails operacionais continuam pendentes. |
| [#64 Acessibilidade da vitrine](https://github.com/novofacebookjeancarlos-lang/nova-katalu/pull/64) | Cinco layouts × quatro larguras, zero violações nas páginas de listagem testadas com axe. O teste da sacola foi atualizado para a mensagem que o app já exibia. | Teste em preview e dispositivos reais. |
| [#65 Recuperação de senha](https://github.com/novofacebookjeancarlos-lang/nova-katalu/pull/65) | Testes simulados confirmam guarda, callback, update e pedido de revogação global. | Validar link expirado/reutilizado e sessões simultâneas no Auth real. Avaliar tokens já emitidos até expiração. |
| [#66 Dependências](https://github.com/novofacebookjeancarlos-lang/nova-katalu/pull/66) | TypeScript, 61 testes, build. O inventário npm audit passou de oito para cinco entradas. | Analisar e homologar as opções de versão para os cinco avisos altos restantes, separados da mudança inicial. |

O Supabase conectado mostrou apenas o projeto usado em produção. O sandbox é dependência para pagamentos, e-mails, MFA, tokens reais, políticas REST, verificação de limites e jornada completa. Os textos comerciais seguem condicionados à revisão de advogado, com dados fiscais e política de cancelamento a confirmar. As páginas legais provisórias continuam registradas como bloqueios. O parecer comercial permanece suspenso.

Validação conjunta dos oito PRs em worktree local: TypeScript, 69 testes, build com a atualização de dependências e verificação de segredos no bundle passaram. O fluxo de sacola de demonstração foi confirmado com Pix e retirada selecionados. A suíte geral de interface completou 1920 px e, na mesma execução, excedeu o tempo aguardando o guia comercial da landing em 1440 px. A verificação axe isolada das listagens continua com 20 combinações aprovadas.

Após corrigir o vínculo do título Radix no PR #64, a suíte integrada de interface aprovou 1920, 1440, 1024 e 768 px. Em 390 px, a execução conjunta identificou uma falha de contraste no painel Pix; a reexecução isolada de 390 px terminou com sucesso. O cenário móvel ainda requer confirmação sem intermitência no preview.

## Continuação da homologação — ambiente e CI

- Cloudflare Dashboard, inspeção somente leitura no Chrome. O Worker `vitrina-homologacao` existe, porém as configurações mostram o endereço do Supabase de produção e a presença da variável de chave de produção do Asaas. Nenhum valor de segredo foi aberto. Nenhuma requisição transacional foi enviada ao Worker. O Supabase conectado listou apenas o projeto produtivo e nenhuma branch de desenvolvimento.
- [PR #67](https://github.com/novofacebookjeancarlos-lang/nova-katalu/pull/67) registra exceções de Gitleaks para os exemplos comprovadamente fictícios usando fingerprint exato. [PR #68](https://github.com/novofacebookjeancarlos-lang/nova-katalu/pull/68) reúne a validação sobre a `main` atualizada, preservando as correções de acessibilidade já incorporadas nela. Ambos os jobs de segredos passaram nas novas execuções. O PR integrado permanece em rascunho.
- Integração local atualizada: TypeScript, 69 testes, build, análise de segredos no bundle e teste da Katálu IA em quatro larguras passaram. A suíte geral aprovou 1920 e 1440 px e apontou desalinhamento nos filtros de produto em 1024 px. O resultado geral permanece em investigação.

O cenário de 1024 px foi corrigido no rascunho #68. O seletor de categoria media 63,75 px por quebra de linha, enquanto os demais controles tinham 46 px. Após o ajuste de largura e altura, os três controles ficaram alinhados e a reexecução de 1024 px passou. O [CI integrado atualizado](https://github.com/novofacebookjeancarlos-lang/nova-katalu/actions/runs/47093410561) foi iniciado para a versão com essa correção.

Reexecução local após a correção dos filtros: 768 e 390 px aprovados na suíte geral de interface. Os jobs de segredos do PR #67 e do rascunho atualizado #68 passaram. A homologação de serviços reais continua bloqueada até a separação do banco e dos provedores de teste.
