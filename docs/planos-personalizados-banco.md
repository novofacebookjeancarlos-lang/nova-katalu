# Fase 3 — proposta SQL para aprovação

**NÃO APLICADA.** Revisar junto ao PR #70 e à tabela de preços do #72. O PR #73 é o simulador. Base deste rascunho: ledger multi-contrato do #70, commit 62e0547b89d994b93a2b0c36d0605503abf996bc. Nenhum schema da plataforma antiga, nenhuma cobrança real.

## Leitura do banco hospedado (03/12/2026)
- Supabase kzimrbknxnmczssirguu tem subscriptions com PK store_id, valores positivos e status pending/active/late/suspended/canceled; billing_charges ainda referencia subscriptions(store_id). O PR #70 troca a PK por id e adiciona entitlement_id. Portanto o SQL deste PR não roda sobre produção atual.
- products tem chave única (store_id,id) e photos text[]; variants tem FK composta e campo photo. A função save_catalog_product atual permite até 100 fotos e 200 variações. Não alterar o limite comercial de clientes vigentes por efeito colateral.
- A consulta foi apenas de metadados. Nenhum identificador de cliente ou chave foi lido.

## Decisões propostas
- Manter o ledger existente e tipo video para os dois componentes do add-on. Preço de vídeo é variável, vídeo ainda não entra no catálogo de upgrades fixos; checkout específico terá flag desligada. Uma assinatura do plano e uma do vídeo; total consolidado na UI, cobranças separadas. Outras funcionalidades continuam independentes. Sem pró-rata até desenho explícito de ajustes.
- Não usar valor atual de subscriptions.monthly_cents para validar faturas antigas de plano alterado. O webhook precisará resolver os termos da fatura pelo identificador oficial/contrato e data de ciclo, validar valor em centavos e persistir a FK de snapshot. A função existente aplica valor atual e precisa adaptação antes de habilitar.
- Termos imutáveis, revisões e referência por cobrança. Sem backfill de termos personalizados em assinaturas antigas: ficam com preço, status, datas e limites atuais.
- is_legacy_lifetime é representado por concessão explícita na tabela legacy_lifetime_grants, não assinatura fictícia de R$0. Nenhuma migração automática dos cerca de 100 clientes antigos. Registro só após comprovar contrato, modalidade, limites e autorização administrativa. A concessão ainda não libera acesso; será integrada ao backend após revisão de suspensão, publicação e add-ons.
- Contagem de fotos: proposta contar fotos principais e fotos próprias de variações, deduplicadas por referência dentro de cada produto; incluir importação, cópia, IA e upload. Validar com proprietário antes de enforcement. Nenhum contador marcado como inicializado sem backfill. Reservas de vídeo contam até concluir limpeza remota. Acima de 10s rejeitar mesmo que o provedor tenha aceitado.
- Contabilizar visualizações por ciclo pago, com segundos oficiais de entrega, estimativa separada do player e reconciliação. Não supor que minutos entregues equivalem a views exatas. Medida oficial e regra de bloqueio exigem homologação Stream.
- Carência de 5 dias proposta para plano personalizado e vídeo, distinta de 3 dias dos demais upgrades; não alterar contratos existentes. Após suspensão financeira, vitrine pública pode ficar visível somente para leitura, sem compra, edição ou upload; bloqueio administrativo mantém prioridade. A função de leitura pública deve ser separada de acesso pago antes de habilitar.
- RLS por has_store_role com leitura titular e grants explícitos; nenhum insert/update/delete por authenticated/anon. Serviço escreve somente o necessário; termos sem update/delete. Não há função privilegiada nova no DDL candidato.

## SQL candidato
[personalized-plans-schema.proposed.sql](personalized-plans-schema.proposed.sql). É mantido em docs, não na pasta de migrations, para impedir aplicação acidental. Depende do cutover do PR #70. Testes PGlite adicionados e CI pendente. Não executado no Supabase hospedado; não considerar migration aprovada.

## Gate antes de converter em migration
1. Resolver diferenças de contrato e confirmar SQL; rebater no SHA aprovado do #70. Usar CLI local para gerar migration versionada e executar em banco descartável.
2. Testes PGlite/SQL: base prévia com duas lojas e cobrança paga; comparar quantidades, valores e cobertura antes/depois; negação de leitura de loja B, negação de escrita de cliente, vínculo cruzado de termos, vídeo/produto e fatura, preço divergente, termo imutável, cadastro de vídeo >10s, duplicidade de ciclo e legado sem pagamento.
3. Backfill de contadores sob lock por loja, reconciliar contagens e instalar triggers transacionais junto com enforcement; testar corrida de última vaga, batch import e downgrade. Sem ativar limites sobre contratos antigos. Verificar políticas existentes e todos os consumidores de subscriptions.
4. Adaptar billing_snapshot e reconciliação para histórico de revisões e cobranças antigas; confirmar ciclos de alteração, rollback e cancelamento, sem duplicar Asaas. Snapshot/fatura gravados atomicamente. Prorrogação só após evento confirmado; upgrade antecipado exige política explícita.
5. Adaptar uso público e autorização de vídeo; endpoint de upload autoriza titular/direito, reserva antes de gerar URL; token assinado e franquia, job idempotente de analytics; sem despesas reais durante homologação.
6. Revisão de segurança, advisors, teste de isolamento e aprovação do SQL antes de qualquer aplicação hospedada. Rollback enquanto não aplicado = descartar PR. Após uso real, somente migration reversa não destrutiva revisada, sem perder snapshots/faturas.

## Revisão de segurança e testes
- FK da franquia agora exige o valor do snapshot contratado, não apenas o ID. IDs internos de vídeo e evidência de vitalício são somente servidor; futuros endpoints retornam projeção mínima. O catálogo genérico de upgrades não recebe vídeo neste lote, evitando que preço variável seja tratado como fixo.
- Testes: preservação de contratos/faturas, RLS de duas lojas, integridade de termos/fatura, imutabilidade por serviço, duração máxima, franquia divergente e vínculos cruzados. Comando: node --experimental-strip-types --test tests/personalized-schema-proposal.test.mjs. CI ainda deve validar; não aplica SQL hospedado. Sem teste de backfill/concorrência até a implementação dos contadores.
