# Katáluu IA — E1, lote de fundação
Decisão do proprietário: construção nesta sessão, reaproveitamento da experiência NexusZAP, Baileys, painel nativo. CRM antigo preservado. Modelo pull com VPS sem service_role. Nenhum número real, cobrança ou produção neste lote.
 
## Implementação inicial
- Guard de lease local: relógios monotônico e de parede, margem conservadora, fencing e fechamento de socket injetado. Não implementa envio real nem garante cancelamento de mensagem já em trânsito.
- Envelope AES-256-GCM com AAD (instância, registro, versão, finalidade), chave DEK por instância, embrulho com KEK externa. Não é ainda um adaptador Baileys.
- SQL candidato somente em docs/whatsapp-ia/proposals; lease de 45 s, renovação vinculada a session_user, desativação do servidor verificada a cada chamada. Sem grant direto de tabela. Não é migration, não instalar em produção. Teste PG17 com fixture mínima de stores, não replay integral nem prova de pooler/tenant comercial.
- CI isolado sem acesso a secrets de produção. Revisão independente pendente. Typecheck e integração com auditor estrutural do monorepo ainda pendentes.
 
## Infraestrutura medida pelo proprietário
4 vCPU, 7.8 GiB RAM, 5.9 GiB disponíveis, 72 GB disco livre; Nexus backend 682 MiB. PSI CPU e I/O com pressão pontual, sem swap. HTTPS Supabase 401 esperado e WhatsApp 200. Medição única não determina capacidade; sem implantação na VPS. Não limpar Docker, não parar CRM.
 
## Próximo lote E1
1. Provar login dedicado via pooler ou adotar transporte pull via Worker autenticado; não entregar service_role. Gate de schema do release deve abranger schemas novos antes de materializar migration.
2. Integrar provisionamento autorizado: rights().services e activeItems (quantity) canônicos; testar dependências, suspensão, downgrade e concorrência. Nenhuma oferta ativa.
3. Persistência cifrada, QR temporário e fila de comandos; autenticação server-bound e gates de epoch em todas as escritas; testes concorrentes reais. 
4. Financeiro separado: estender reserve/settle existentes para ator de sistema auditável, sem outro ledger. Não antecipar alteração de carteira sem testes.
5. Serviço Node com Baileys fixado e Compose limitado, UI nativa em E3. 
6. Antes do piloto: revisão independente (ARQ/DAD/SEG), CI completo, capacidade medida e autorização. Baileys não oficial; risco de interrupção/bloqueio; consentimento e nenhuma campanha em massa.
