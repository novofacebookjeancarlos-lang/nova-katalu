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
- Uma arquitetura financeira: modelo-alvo de contratos store_entitlements, com kind plan/domain/bulk_ai/google_feed/erp_export, id estável, store_id, estado, preço contratado em centavos, moeda BRL, ciclo mensal, identificador do Asaas, ambiente, datas, cancelamento programado e reservas de criação. Cliente Asaas permanece único por loja/ambiente. Catálogo de upgrades separado de preços históricos contratados.
- Cada fatura pertence a um contrato e à mesma loja; chave única por ambiente/provedor; eventos idempotentes. Não criar ledger paralelo. A migração deve transportar plano e histórico existentes, atualizar consultas/RPCs/Control, reconciliar contagens, valores, vigências e vínculos, testar restauração e só então retirar a estrutura anterior. Não alterar preços de contratos existentes.
- Vencimento independente no dia da contratação; data real do Asaas prevalece. Ancoragem mensal local é apenas prévia até teste do provedor. Sem pró-rata ou cobrança conjunta sem aprovação.
- Tolerância só para direito previamente pago. Ex.: renovação dia 10, cobertura paga até dia 9, dias 10 a 13 com continuidade; suspende dia 14 às 00h de São Paulo. Não estender acesso por fatura antiga, futura ou pendente inicial. Base suspensa bloqueia upgrades. Cancelamento ao fim da cobertura não dá tolerância.
- Suspensão não cancela a assinatura nem apaga faturas; a regularização permanece disponível. Cancelamento definitivo tem consentimento e encerramento no provedor. Estorno recalcula cobertura por contrato. Não inferir pagamento da criação de assinatura. Referências: https://docs.asaas.com/docs/faq-assinaturas e https://docs.asaas.com/reference/criar-nova-assinatura.

## Sequência e critérios
| Pacote | Conteúdo | Estado |
|---|---|---|
| 0 | Auditoria de ambientes, documentação, histórico e código | Parcial; GitHub e Supabase confirmados |
| 1 | Núcleo de cobrança, menu, direitos, flags e Control | Política inicial e testes isolados; schema e integração pendentes |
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
