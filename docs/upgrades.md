# Upgrades — Nova Katálu
Registro de implementação iniciado em 03/12/2026. Escopo: somente nova-katalu. Referências: relatório e dois prompts entregues pelo proprietário em 03/12/2026; AGENTS.md; especificação Katálu 2.0; plano de ação executável. Nenhuma autorização para merge ou produção nesta etapa.

## Auditoria inicial (F0/F3; ARQ-06, ARQ-07, DAD-01 a DAD-06)
- GitHub: novofacebookjeancarlos-lang/nova-katalu, base main, branch feat/upgrades-01-billing-foundation.
- Supabase: projeto nova katalu, kzimrbknxnmczssirguu, ACTIVE_HEALTHY; apenas leitura de metadados e contagens.
- Divergência bloqueante para reconstrução destrutiva: o banco contém 3 assinaturas, 2 com provider_id, 1 marcada production e 1 cobrança paga. Não se presume que sejam descartáveis. Preservar histórico, vínculos e vigência, sem expor identificadores pessoais. Não executar DDL no banco hospedado.
- src/lib/asaas.server.ts: isPlatformCharge e settle vinculam pelo provider_id da tabela subscriptions; criação ambígua tem recuperação por externalReference vitrina-<store_id>. O webhook também trata recarga de IA antes de reconhecer a assinatura da plataforma. Não quebrar essa integração.
- src/routes/api.billing.reconcile.ts pagina subscriptions por store_id e consulta pagamentos; precisará paginar por contrato, mantendo a verificação de ambiente e tratamento de falhas.
- Schema hospedado: subscriptions tem PK store_id, provider_id único e provider_environment obrigatório; billing_charges.store_id é FK para subscriptions(store_id); billing_events tem event_id único. A RPC apply_billing_snapshot bloqueia valor divergente, registra evento, protege estado de cobrança e calcula cobertura por loja. Não suporta add-ons. Severidade alta se usada diretamente para upgrades.
- Cobertura atual no banco: max(due_on + 1 mês - 1 dia) de cobranças pagas; paid_until inclusivo. merchant_paid_access e shop_available delegam a store_access_allowed. Preservar regra do plano base.
- Cloudflare: zona esperada kataluu.com.br, conforme src/lib/host-routing.ts. Conta/zona, fallback origin e Worker de homologação ainda não confirmados na operação. Asaas: ambiente e tarifa efetivos, mínimo de R$ 4,99 e várias assinaturas por pagador ainda exigem teste em sandbox dedicado. Não usar a chave de produção.

## Contrato dos upgrades
- domain: BRL 499 centavos por mês; bulk_ai, google_feed, erp_export: preço nulo, sem contratação pública. Controle de piloto explícito separado de pagamento. Flag global e direito por loja validados no servidor.
- Uma arquitetura financeira: modelo de contratos na própria tabela subscriptions (sem duplicar o ledger), com kind plan/domain/bulk_ai/google_feed/erp_export, id estável, store_id, estado, preço contratado em centavos, moeda BRL, ciclo mensal, identificador do Asaas, ambiente, datas, cancelamento programado e reservas de criação. Cliente Asaas permanece único por loja/ambiente. Catálogo de upgrades separado de preços históricos contratados.
- Cada fatura pertence a um contrato e à mesma loja; chave única por ambiente/provedor; eventos idempotentes. Não criar ledger paralelo. A migração deve transportar plano e histórico existentes, atualizar consultas/RPCs/Control, reconciliar contagens, valores, vigências e vínculos, testar restauração e só então retirar a estrutura anterior. Não alterar preços de contratos existentes.
- Vencimento independente no dia da contratação; data real do Asaas prevalece. Ancoragem mensal local é apenas prévia até teste do provedor. Sem pró-rata ou cobrança conjunta sem aprovação.
- Tolerância só para direito previamente pago. Ex.: renovação dia 10, cobertura paga até dia 9, dias 10 a 13 com continuidade; suspende dia 14 às 00h de São Paulo. Não estender acesso por fatura antiga, futura ou pendente inicial. Base suspensa bloqueia upgrades. Cancelamento ao fim da cobertura não dá tolerância.
- Suspensão não cancela a assinatura nem apaga faturas; a regularização permanece disponível. Cancelamento definitivo tem consentimento e encerramento no provedor. Estorno recalcula cobertura por contrato. Não inferir pagamento da criação de assinatura. Referências: https://docs.asaas.com/docs/faq-assinaturas e https://docs.asaas.com/reference/criar-nova-assinatura.

## Sequência e critérios
| Pacote | Conteúdo | Estado |
|---|---|---|
| 0 | Auditoria de ambientes, documentação, histórico e código | Parcial; GitHub e Supabase confirmados |
| 1 | Núcleo de cobrança, menu, direitos, flags e Control | Ledger multi-contrato e migrações testados; checkout Sandbox e menu em revisão; cancelamento, Control de pilotos, e-mails e aceite real pendentes |
| 2 | Domínio próprio Cloudflare for SaaS | Pendente |
| 3 | IA em lote | Preparação; escopo de execução piloto diverge entre documentos |
| 4 | Feed Google Shopping | Pendente |
| 5 | ERP/contador | CSV/XLSX e contador primeiro; Bling OAuth em etapa posterior |
| 6 | Aceite integrado e publicação | Pendente; sem merge automático |

### Domínio
Subdomínio www/loja, CNAME para alvo confirmado, hostname e TLS ativos antes de ativar; DNS real Registro.br e outro provedor, instruções em PT-BR, cache isolado por host, sem sessão privada, checkout e callbacks testados. Apex Enterprise e Domain Connect fora da v1. Suspensão redireciona temporariamente se DNS/TLS permitirem; duração de retenção e exclusão definitiva dependem de decisão explícita. Não inventar destino CNAME ou IP.

### IA em lote
Arquitetura proposta: seleção, orçamento, reserva atômica, fila idempotente por item, prévia, aprovação, preservação de originais, devolução de reservas, R2 privado e limpeza. Documento original limita entrega a desenho; prompt mais recente pede piloto. Não habilitar execução pública nem cobrar sem resolução registrada.

### Feed
XML por variante, token revogável, versão em R2, cache por loja, atualização por evento/revisão, ETag, preço e estoque reais, verificação Merchant Center e atributos Brasil oficiais. Invalidação na suspensão. Sem Content API ou conexão direta na v1. Importar de verdade antes de aceitar.

### ERP e contador
CSV/XLSX com modelos oficiais verificados, filtros, neutralização de fórmulas, totais, links expirantes e consentimento do contador. Bling OAuth depois: tokens cifrados, mapeamento externo, estoque com ERP como fonte de verdade, pedido enviado uma vez, rate limit e reconciliação de timeout; falha nunca bloqueia checkout. Sem emissão fiscal.

## Evidência deste lote
- src/features/platform-subscription/upgrade-policy.ts: tipos, vigência independente, tolerância e cancelamento, reativação após cobertura confirmada, bloqueio por flag e base, prévia de meses curtos.
- tests/upgrade-policy.test.mjs: seis testes. Execução isolada local Node 22.16.0 com cópia do access-status.ts da main: 6/6 aprovados, zero falhas. TypeScript estrito do módulo isolado: exit 0. Arquivos enviados e relidos pelo GitHub.
- Não são testes integrados; política ainda não ligada ao servidor/RPC/UI. Sem alteração de schema, cobrança, deploy ou configuração externa.
- Ambiente local não consegue resolver github.com para clonar. CI completa, testes PGlite, build e Playwright ainda precisam ser executados sobre o checkout integral. Não declarar pacote 1 concluído.
- Skills consultadas: asaas-billing, katalu-conciliacao-saas, katalu-migracoes, katalu-isolamento-lojas, katalu-testes, supabase-postgres-best-practices, cloudflare-security-audit, verification-before-completion e Supabase.

## Próximo lote do pacote 1
Inventariar todos os consumidores de subscriptions, billing_charges e RPCs (checkout, publicação, Control, documentos fiscais internos, recarga de IA e jobs); preparar migração versionada compatível com os registros existentes, testes PGlite de backfill e duas lojas, reserva de contratação por contrato, webhook e conciliação por contrato, endpoints/menus e e-mails. Não avançar à contratação real antes de comprovar sandbox e CI integral.

## Incremento 2 — identidade dos contratos e proteção da cobrança base

- A migração `20261203121000_billing_contract_identity.sql` expande as tabelas financeiras existentes; não cria ledger paralelo. Mantém a PK por loja temporariamente e um CHECK explícito restringindo kind=plan até o cutover de todos os consumidores. Adiciona ID estável, tipo, moeda, ciclo, data de renovação e cancelamento programado; preenche entitlement_id nas cobranças preservando todos os dados; FK composta impede vínculo de loja diferente.
- Catálogo de upgrades com domínio a 499 centavos e demais preços nulos; todas as vendas públicas desligadas. RLS e escrita exclusiva do servidor.
- A RPC de conciliação passa a calcular vigência por contrato e rejeita reutilização de ID de pagamento/evento entre contratos; o acesso base exige fatura do próprio plano. Checkout, consulta de conta, pagador, polling, painel e checkout da vitrine passam a filtrar kind=plan. Histórico de mensalidade filtra entitlement_id. Conciliação ordena pelo ID estável.
- Inventário remoto somente leitura: 14 funções SQL referenciam as tabelas (IA, Control, troca de plano, acesso e conciliação); as dependências precisam de revisão integral antes de remover plan_only e a PK antiga. A tabela de catálogo não concede acesso piloto por si só.
- Teste PGlite novo executa migrações anteriores, simula duas lojas e uma cobrança paga, aplica a expansão, compara o histórico, testa valor divergente, colisões de IDs, estorno, FK composta, RLS e vendas desligadas. A execução integral depende do GitHub Actions; não considerar aprovada até ler o resultado do SHA correto.
- Sem CLI Supabase ou PGlite disponível no ambiente local; arquivo versionado segue o formato dos nomes reais do repositório. Não foi aplicado ao banco hospedado. Rollback nesta etapa: descartar branch antes de implantação; após futura aplicação, usar migração reversa revisada com schema e histórico validados, nunca apagar dados ou colunas com upgrades existentes.

## Incrementos 3–5 — multi-contrato, conciliação e checkout de homologação

- Migrações 20261203121100 a 20261203121500: escopo explícito do plano base nas RPCs de IA e Control; PK passa ao id de contrato; FK composta das faturas preservada; unicidade do plano e do upgrade aberto por loja; direitos e pilotos com acesso exclusivo do servidor, flags desligadas; cobertura e tolerância por contrato, suspensão e reativação por pagamento confirmado; expiração no job de conciliação existente.
- O nome subscriptions foi preservado para evitar migração destrutiva ou ledger paralelo. O catálogo comercial não substitui o preço contratado. A função SQL upgrade_entitlement_allowed é a autoridade de acesso (não a prévia TypeScript).
- Checkout da vitrine, onboarding, cobranças do plano e Control foram adaptados; conciliação ordena por contrato, reconhece referência de upgrade, preserva o histórico e separa os ambientes.
- A rota /api/billing/account?upgrades=1 autentica o titular, limita consultas e cobranças à loja e ao contrato, verifica ambiente e preço, reaproveita pagador verificado e usa referência katalu-upgrade-ID. Reserva antes de POST e recuperação por referência impedem nova criação quando o resultado anterior é incerto. Pix usa o leitor existente e a confirmação é consultada no ledger.
- Checkout de upgrades está deliberadamente limitado a Sandbox, exige ENABLE_UPGRADE_BILLING=true e flags de recurso e venda no catálogo. Nenhuma flag ou credencial foi alterada. Ainda não expor vendas: falta cancelamento no Asaas, reconciliação da exclusão, teste com tarifas/mínimo e múltiplas assinaturas reais.
- Menu de quatro upgrades no painel utiliza consulta autenticada e estados reais do catálogo; área operacional de cada upgrade não foi implementada. Não simula integração nem declara recurso pronto.
- Evidência do GitHub Actions: run 614 (47103691191) aprovou 70/70 testes, TypeScript, arquitetura, build e scanner do bundle, depois da correção da fixture de checkout para usar a RPC financeira; execução visual interrompida por commit posterior. Run 620 (47105135330), commit feb86211, aprovou npm test (incluindo novos testes PGlite de múltiplos contratos, direitos, tolerância e pilotos), TypeScript, arquitetura, build, scanner do bundle, testes visuais de IA e pedidos; execução restante ainda estava em progresso na última consulta. A CI de segredos do histórico falhou por oito ocorrências em commits anteriores (fixtures de autenticação e exemplo em documentação); não presumir falsos positivos, revisar/rotacionar se houver segredo verdadeiro. Não desabilitar scanner nem reescrever histórico. Novos arquivos do checkout/menus exigem nova execução da CI no SHA final.
- Próximos critérios: teste de cancelamento e renovação Sandbox, contrato de notificação por e-mail, piloto via Control, homologação isolada e revisão da auditoria de segredos. Nenhuma migration aplicada ao Supabase hospedado, nenhuma cobrança real e nenhum merge.

## Incremento 6 — cancelamento e Control
- Cancelamento consentido e restrito ao Sandbox: registra intenção, retira tolerância e mantém a vigência paga; não encerra contrato definitivamente até confirmação do Asaas. Busca inclui assinaturas removidas; ausência/timeout não confirma exclusão. Conciliação repete a intenção sem criar outra assinatura. Faturas pagas preservadas; eventos de exclusão ainda devem ser homologados com o provedor. Referências: https://docs.asaas.com/reference/remover-assinatura e https://docs.asaas.com/reference/listar-assinaturas.
- Control: consulta dos quatro direitos, prazo e preço contratado; piloto de 7/30 dias ou revogação, autorização administrativa existente, flag funcional e plano base elegível, motivo obrigatório e auditoria. Não concede pagamentos fictícios. Nenhuma flag ativada.
- Regularização de fatura existente não depende da flag comercial ou da elegibilidade do plano base. Sandbox e verificação de ambiente permanecem obrigatórios.
- Testes de piloto e encerramento adicionados/ajustados; validação CI do novo SHA pendente. E-mail transacional de avisos ainda não integrado. Nenhum DDL em banco remoto.

## Pacote 2 — domínio próprio (branch empilhada)
- Cloudflare for SaaS: www/loja, reserva única por hostname, pré-verificação CNAME/DNS por DoH, servidores NS encontrados, criação TXT e recuperação de resposta incerta; só roteia após hostname e SSL ativos. Sem custom metadata (Enterprise), apex ou Domain Connect. Fontes: https://developers.cloudflare.com/cloudflare-for-platforms/cloudflare-for-saas/start/common-api-calls/ e https://developers.cloudflare.com/cloudflare-for-platforms/cloudflare-for-saas/start/advanced-settings/worker-as-origin/.
- Tela de conexão, instruções Registro.br, copiar CNAME/TXT retornados, verificação, desconexão e reconexão. Desconectar não cancela assinatura. Exclusão do hostname depende da política de retenção; custo continua enquanto existir.
- R2 privado como projeção de roteamento por host, sem consulta Supabase para resolver hostname; a vitrine existente ainda consulta o catálogo normalmente. Validade máxima 20 minutos e limitada pela vigência financeira/piloto; webhook atualiza a projeção e cron revalida direitos em lote de 200. Suspensão administrativa/revogação pode levar até a próxima sincronização; escala acima do lote precisa ser medida. A raiz redireciona temporariamente à rota pública /loja/slug no próprio domínio; URL limpa e SEO definitivos pendentes. Rotas privadas e outros tenants bloqueados, checkout público somente para slug associado. Validação real dos callbacks e ativos pendente.
- Configuração necessária na homologação: KATALU_CUSTOM_DOMAINS_ENABLED=true, CF_SAAS_ZONE_ID, CF_SAAS_CNAME_TARGET, CF_SAAS_API_TOKEN (secret), KATALU_DOMAIN_PREVIEW_HOSTS (lista exata de hosts internos de teste), KATALU_SAAS_BASE_DOMAIN se diferente da zona padrão, R2 já configurado. Criar fallback origin e CNAME reais, configurar route Cloudflare conforme documentação. Não ativar antes de confirmar zona de teste, permissões, TLS real e isolamento. Nenhum hostname foi criado no provedor.
- Testes de DNS, cliente Cloudflare, host/path adicionados; CI e teste real Registro.br e segundo provedor pendentes. Verificar rechecagem periódica de DNS/TLS, invalidação após suspensão administrativa, retenção/exclusão final, checkout, cookies e SEO antes do aceite.

- Revalidação diária de DNS/TLS no job; projeção recusa DNS confirmado há mais de 24h e não renova confirmação em caso de falha. Teste PGlite de reserva concorrente entre tenants (restrição única), publicação, certificado, expiração da verificação, suspensão e revogação. Aguardando CI do novo SHA. Sem deploy.

## Pacote 3 — IA em lote (piloto)
- Escopo do prompt mais recente: execução funcional em piloto, sem preço mensal definido e sem habilitar vendas. Limite inicial de 5 produtos, uma tarefa por produto e lote, um lote em andamento por loja. Orçamento máximo calculado no servidor com tarifas versionadas; reserva do lote inteiro na carteira atual (mesmo ai_turns e ai_finish_metered, sem ledger paralelo). Usa a unidade atual e formatCredits no painel. Falha conhecida libera reserva; resposta de provedor sem medição entra em conciliação, não tenta gerar novamente nem adivinha custo. Geração tem débito por consumo, independentemente da aprovação; descartar trabalho já gerado não reembolsa consumo confirmado. Controle de cotas existentes e exclusões de bônus preservado.
- Foto: usa exclusivamente fotos R2 da própria loja, acrescenta uma imagem após aprovação, preservando originais e limite de 5. Descrição: apenas texto proposto, sem modificar outros campos. Snapshot completo de campos do produto evita sobrescrever edição concorrente. Prévia privada por 1h, chave R2 separada; limpeza no job, sem apagar cópia publicada. As tarefas permanecem no ledger e relatório financeiro existentes, separadas do histórico de chat. Fila persistente, processamento manual ou endpoint /api/ai?bulk_job=1 (token dedicado BULK_AI_JOB_TOKEN, secret); nenhuma automação externa configurada ainda. Flag KATALU_BULK_AI_ENABLED, flag do catálogo e acesso de piloto/contrato exigidos; flags desligadas. Sem chamadas reais à OpenAI.
- Pendências para aceite: CI, concorrência real, política de reconciliação do Control para resultado incerto, lifecycle de R2 validado, agendamento de job isolado e homologação de custos. Não aplicar migrações na produção.

- Mantém acesso ao histórico do lote após revogação da flag, sem executar ou aprovar novas tarefas. Correção de regressão anterior: restauração explícita de foco do zoom e teste aguarda o evento de fechamento (sem remover a asserção). Nova validação CI necessária. Os 85 testes do pacote 2 passaram; a UI geral ainda falhava no foco do zoom no run 635.
