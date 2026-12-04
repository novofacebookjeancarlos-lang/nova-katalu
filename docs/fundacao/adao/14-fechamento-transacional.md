# Adão — fechamento transacional

Base: `40475ca736a1d851551b38fab7bedf886c6c9f52`. Roberto consultado: `18836a0d5b5a9f4ca262e43c5dcaa8a423497df4`.

## SQLSTATE 428C9

`source_job_id` em `commercial_private.financial_observations` é agora `bigint NOT NULL UNIQUE REFERENCES billing_private.observations(job_id)`, e **não** `GENERATED ALWAYS`. O gatilho de guarda confere `evidence_id`, `job_id`, `observation_sequence`, data, valores, cobrança, loja, contrato, ambiente e conta. Revisões em disputa/revisão são preservadas para impedir que evidência financeira antiga libere direito sem confirmação atual.

A tabela `contract_bindings` mantém origem financeira verificada por contrato, sem atribuição automática de históricos à conta atual. Só o gatilho cercado de Roberto escreve cobertura e projeção de evidências; Adão não cria outro fato financeiro.

## Roberto e ordenação

Os patches `integration/adao-11-financial-contract.patch` e `adao-gateway-contract.patch` foram revisados contra o candidato atual: não reaplicar contextos antigos. A leitura de status usa apenas `recoverIntent`, sem novo POST. O gateway real do Roberto continua sob responsabilidade dele e desativado para vendas.

Instalação *somente* no clone PG17: esquema canônico Eva → propostas Roberto durable/reconciliation/AI/cancellation/control → Adão 07 → Adão 11 → Roberto commercial-integration → Roberto quote-gateway → Adão 09, após verificação estrutural.

## Felipe: um único cadastro/consumo

A RPC candidata `public.commercial_save_catalog_product_atomic` recebe a identidade autenticada, ID idempotente e os campos atuais do produto. Na mesma transação, bloqueia loja e produto, verifica limite contratado, reserva um slot, chama `save_catalog_product_cost` existente e confirma a reserva. Edição é separada por `p_create=false` e não consome um slot. Repetição idêntica reutiliza resultado; mesma operação com produto ou conteúdo diferente falha. O estoque físico continua sob Felipe.

O `CommercialAtomicProductAdapter` chama esta única RPC. A interface do Felipe **ainda precisa trocar a chamada antiga em integração coordenada**; não habilitar dois caminhos concorrentes. A instalação de 11 revoga do service_role as duas RPCs antigas de reserva e commit.

## Estado e pendências

Sem migração oficial, pagamento real, alteração de checkout/loja, deploy ou merge. A validação PG17 real depende de GitHub Actions e deve confirmar SQL, corrida de cotações, índices e negação de cadastro sem confirmação financeira. A homologação completa de cobrança+produto continua pendente de merge e testes coordenados.
