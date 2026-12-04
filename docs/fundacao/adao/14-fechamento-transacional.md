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

## Estado e pendências

Sem migração oficial, pagamento real, alteração de checkout/loja, deploy ou merge. A validação PG17 real exige CI GitHub Actions, com teste estrutural de provenance no catálogo, corrida de cotações, índices e negação de reserva sem confirmação financeira. A transação efetiva de produto e estoque pertence ao CI integrado de Felipe/Eva. A homologação completa de cobrança+produto continua pendente de merge e testes coordenados.
