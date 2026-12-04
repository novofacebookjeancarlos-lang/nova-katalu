# FELIPE — fechamento técnico / congelamento M07

**Branch:** `fundacao/felipe-commerce`. **Base visual aprovada:** `34e106c0723d2cbac3b43e425b14e33175466112`. O último SHA deve ser obtido do ref após os testes (não fixar um SHA de árvore antes do commit).

## Implementado no escopo Felipe

1. **Workflows:** `.github/workflows/felipe-postgres.yml` agora utiliza `$REF` previamente exposto em `env` para comparar `github.ref`, eliminando interpolação direta no shell; `.github/workflows/felipe-visual.yml` troca o tag mutável da ação de artefatos pelo SHA exato `ea165f8d65b6e75b540449e92b4886f43607fa02`. Novo CI efêmero integrado faz merge em checkout descartável de Eva, Roberto, Adão e Felipe por SHAs fixados; todos os scripts impõem ausência de endereços de banco externo, não executam deploy nem push.
2. **Autoridade única do estoque:** `2026-12-04_stock-writers.proposed.sql` preserva `commerce_apply_stock_operation` em cadastro/edição, Bling e IA. Edição de metadados com saldo desatualizado jamais grava estoque anterior; novas variantes iniciam saldo 0 e usam `receive` idempotente. As regras de devolução física permanecem na autoridade do estoque existente.
3. **Ordem de locks:** IA passou a adquirir `stores FOR UPDATE` antes de bloquear `ai_turns`, pedidos e variantes; compatível com checkout, Bling e atualização de produtos. O teste usa duas sessões PostgreSQL 17 com venda e atualização concorrentes, além de venda de última unidade por dois canais.
4. **Quota Adão:** `save_catalog_product_cost → save_catalog_product` é o ingresso canônico efetivamente usado pelo editor. Nova criação executa reserva + INSERT + contador mantido pelo gatilho + confirmação na **mesma transação**, com identificador estável do produto; edição existente não reserva. A IA usa o identificador estável da requisição. O wrapper alternativo `commercial_save_catalog_product_cost` de Adão foi **restringido** para `service_role` em nosso candidato, porque executá-lo antes do escritor canônico provocaria segunda reserva. Adão deverá trocar esse contrato por delegação única antes de liberar a rota alternativa; nenhuma chamada duplicadora é permitida.
5. **Foco e jornadas integradas:** workflow `felipe-integrated.yml` roda check/test/build na árvore sintética de Eva, Roberto, Adão e Felipe e executa o browser Playwright, axe e foco de teclado com viewport 390/768/1440/1920 para integrações/frete/estoque. O teste visual usa navegador real e mocks; não substitui a homologação de contas reais.

## Evidências e limite

- PG17 no candidato Felipe: [run 47399075263](https://github.com/novofacebookjeancarlos-lang/nova-katalu/actions/runs/47399075263), **aprovado** com simulação de vendas, reenvio idempotente, editor concorrente e controles de estoque. Não prova, sozinho, entitlement econômico positivo do Adão.
- Integração real das quatro árvores: [run 47398899284](https://github.com/novofacebookjeancarlos-lang/nova-katalu/actions/runs/47398899284), compilação/build/regressões concluídos, porém **gate PG17 vermelho por conflito financeiro externo a Felipe**. `billing_private.project_commercial_observation()` emite `INSERT(source_job_id)`, enquanto o candidato do Adão declarou `commercial_private.financial_observations.source_job_id GENERATED ALWAYS`. Falha reproduzida: `SQLSTATE 428C9`. **Não corrigir isso silenciosamente na proposta do Felipe**, pois Roberto é único escritor econômico.
- **Obrigatório antes de declaração de homologação integral:** Roberto e Adão conciliarem a coluna gerada e o contrato de projeção único; depois a Eva precisa provar criação real, cota no último slot, duas conexões em disputa, tentativa repetida, rollback por falha, entitlement atualizado e finance review/estorno. Um teste sintético de SKU ou a ausência de SQLSTATE não substitui isso.
- Os seis SQLs sob `docs/fundacao/felipe` continuam **candidatos** e não migrações oficiais. Nenhuma alteração foi efetuada em `main`, Supabase oficial, Cloudflare, worker produtivo, contas reais ou plataforma anterior.
- A interface de integrações aprovada, incluindo tipografia, cartões, logos, status e estados de conexão, não foi redesenhada nesta rodada.

## Regra de congelamento

Após o SHA final e coleta da evidência da última rodada, esta branch não receberá novas alterações sem autorização explícita do coordenador. Não realizar merge para `main` nem liberação produtiva até gates conjuntos verde e aprovação de Eva/Adão/Roberto.
