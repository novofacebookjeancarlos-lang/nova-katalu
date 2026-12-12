# Adão — fechamento transacional

Base: `40475ca736a1d851551b38fab7bedf886c6c9f52`. Roberto consultado: `18836a0d5b5a9f4ca262e43c5dcaa8a423497df4`.

## SQLSTATE 428C9

`source_job_id` em `commercial_private.financial_observations` é agora `bigint NOT NULL UNIQUE REFERENCES billing_private.observations(job_id)`, e **não** `GENERATED ALWAYS`. O gatilho de guarda confere `evidence_id`, `job_id`, `observation_sequence`, data, valores, cobrança, loja, contrato, ambiente e conta. Revisões em disputa/revisão são preservadas para impedir que evidência financeira antiga libere direito sem confirmação atual.

A tabela `contract_bindings` mantém origem financeira verificada por contrato, sem atribuição automática de históricos à conta atual. Só o gatilho cercado de Roberto escreve cobertura e projeção de evidências; Adão não cria outro fato financeiro.

## Roberto e ordenação

Os patches `integration/adao-11-financial-contract.patch` e `adao-gateway-contract.patch` foram revisados contra o candidato atual: não reaplicar contextos antigos. A leitura de status usa apenas `recoverIntent`, sem novo POST. O gateway real do Roberto continua sob responsabilidade dele e desativado para vendas.

Instalação *somente* no clone PG17: esquema canônico Eva → propostas Roberto durable/reconciliation/AI/cancellation/control → Adão 07 → Adão 11 → Roberto commercial-integration → Roberto quote-gateway → Adão 09, após verificação estrutural.

## Felipe: um único cadastro/consumo

O ingressso canônico comprovado por Felipe é `save_catalog_product_cost → save_catalog_product`. Seu `save_catalog_product` é SECURITY DEFINER e realiza reserva Adão, gravação e confirmação na **mesma transação**, mantendo o estoque inicial sob `commerce_apply_stock_operation`. A edição não cria nova reserva. O ID de operação do editor é o próprio UUID estável do produto; a IA utiliza seu UUID de requisição.

A RPC concorrente `commercial_save_catalog_product_atomic`, seus campos/índice exclusivos e o `CommercialAtomicProductAdapter` foram removidos do candidato Adão: nenhum adaptador deve reservar antes de chamar a escrita de Felipe. Os mecanismos `commercial_private.reserve_product_creation` e `commercial_private.commit_product_usage` permanecem. As revogações a `service_role` protegem a API de chamadas separadas; os escritores SECURITY DEFINER de Felipe invocam os mecanismos internos sob seu proprietário PostgreSQL, preservando atomicidade. A proposta de Felipe **deve** ser instalada após 07/11; sem ela, o cadastro legado não fica homologado.

## Matriz de ativação comercial (candidato, sem produção)

**Ativação em produção: nenhuma.** A emissão de cobrança e as concessões pagas seguem bloqueadas até integração verde das quatro branches, aceite Eva/Roberto/Felipe e autorização do coordenador.

| Serviço/ciclo | Porta técnica do gateway Roberto | Situação |
| --- | --- | --- |
| Plano base / MONTHLY | Somente `q.limits={}`, contrato pendente ainda intocado, oferta disponível e ambiente `sandbox` | Candidato à homologação integrada; ainda não habilitado |
| Domínio / MONTHLY | Plano base vinculado à observação financeira de mesma conta/ambiente, sem contrato concorrente do mesmo serviço | Candidato para ensaio isolado; ativação do DNS permanece bloqueada |
| IA em lote / MONTHLY | Mesmos predicados de contratação independente do adicional `bulk_ai` | Cobrança candidata, execução operacional não liberada |
| Feed Google Shopping / MONTHLY | Mesmos predicados de `google_feed` | Cobrança candidata, publicação do feed não liberada |
| ERP/contador / MONTHLY | Mesmos predicados de `erp_export` | Cobrança candidata, integração real não liberada |
| Crédito IA / ONE_TIME | `ai.topup`, plano vinculado, sem recarga pendente, valores e conta persistidos | Candidato sandbox; crédito apenas por observação financeira verdadeira |
| Plano personalizado / qualquer ciclo | `q.limits<>'{}'` rejeitado expressamente pelo gateway | **Bloqueado** para não perder termos/limites |
| Outros códigos, ciclos e marketplaces | Nenhuma correspondência no allowlist | **Bloqueados** |
| Trials e concessões existentes | Direitos identificados como gratuitos pelas regras legadas; não equivalem a dinheiro | Somente leitura/compatibilidade; novas concessões não homologadas |

**Cadeia de autoridade:** oferta versionada → cotação imutável → aceite idempotente → operação vinculada → cobrança Asaas do Roberto → observação `billing_private.observations` verificada → projeção de cobertura → direito atualizado → reserva/consumo transacional com Felipe. Nenhum `INSERT` manual de `paid`, observação positiva ou concessão de produção substitui a prova financeira.

**Negativas exigidas antes de habilitar:** ausência/expiração/lacuna de cobertura, conta ou ambiente divergente, suspensão da loja, cancelamento, disputa aberta, estorno parcial/integral, devolução do direito após disputa resolvida **somente por observação posterior válida**, edição sem novo uso, corrida pelo último slot e replay da operação. Os testes de regras de direito e PG17 isolado não provam, sozinhos, toda a cadeia com Asaas real. Comparação silenciosa com legado deve permanecer sem mudança de autoridade até paridade demonstrada.

## Estado e pendências

Sem migração oficial, pagamento real, alteração de checkout/loja, deploy ou merge. A validação PG17 real exige CI GitHub Actions, com teste estrutural de provenance no catálogo, corrida de cotações, índices e negação de reserva sem confirmação financeira. A transação efetiva de produto e estoque pertence ao CI integrado de Felipe/Eva. A homologação completa de cobrança+produto continua pendente de merge e testes coordenados.
