# Corte coordenado — somente após autorização final
1. Congelar novas contratações na autoridade nova, sem reativar código antigo. Preservar inbox/fila e operações já admitidas. Confirmar SHA/tree e aprovação CI do candidato único.
2. Operador autenticado na conta Asaas oficial identifica por IDs persistidos, conta/ambiente e vínculo à loja nova os contratos comprovadamente de teste. Registrar IDs/contagens localmente sem expor PII. Cancelar somente os confirmados e autorizados; nunca cancelar assinatura desconhecida/legada nem apagar a conta. Conferir que não restam cobranças recorrentes de teste conhecidas.
3. Conferir projeto kzimrbknxnmczssirguu, Worker nova-katalu, host kataluu.com.br e R2 kataluu-media; preservar Auth, Storage, domínios, Resend, secrets/bindings. Conferir nomes de configuração necessários sem imprimir valores. Sem contratação real nesta fase. Premissa do proprietário: todos os dados são de teste; não há recuperação financeira histórica. Eventual descarte somente objetos identificados do novo domínio após autorização.
4. Executar transição incremental em ordem, com precondições, lock e transação por unidade; nunca aplicar por CLI bruto os aliases históricos. A lista de transição será fixada após entregas e replay. Conferir fingerprint de schema/ACL/privileged signatures após aplicação por leitor read-only TLS verify-full e comparação com prova do SHA. Se divergir, parar; não publicar.
5. Somente com autorização final, publicar o único candidato no Worker oficial, validar SHA/build/schema/versão e health em hosts novos. Não criar Worker alternativo nem alterar a plataforma antiga. Workflow de release deve consumir evidência da arquitetura final, não marcadores M09 obsoletos.
6. Conferir configuração Asaas, webhook autenticado, admissão durável e processamento idempotente em sandbox/observação segura. Preparar Pix real do proprietário apenas após autorização específica do valor/conta. Não afirmar pagamento real com CI. Após comprovar ativação e mensalidade consolidada, liberar vendas.
7. Se falhar, manter novas contratações bloqueadas; registrar motivo e retomar no checkpoint seguro. Não restaurar autoridade descartada nem replay de pagamentos desconhecidos. Sem rollback destrutivo em produção.
 
**Bloqueio atual:** schema/transição definitivos e handoffs ainda não disponíveis; esta sequência não é comando para executar no oficial. Os comandos de CI isolado constam em scripts/reconstrucao; comandos do corte final só serão fixados com lista real de migrações e SHA aprovado.

## Comandos verificáveis da estação administrativa privada
A consulta de metadados de 05/12/2026 confirmou **107 versões remotas**, correspondentes aos 124 arquivos locais, sem divergência no ledger. Não equivale a comparar o schema efetivo. O artifact do CI integrado conterá fingerprints antes/depois, lista de schemas da aplicação, SHA/tree e SQL sem dados. Na estação privada, com o checkout exato, evidência baixada do CI, CA oficial e DSN do leitor dedicado (variáveis NOVA_KATALU_SCHEMA_READONLY_DSN e NOVA_KATALU_SCHEMA_CA_PEM, nunca em chat):

`node scripts/reconstrucao/verify-official-schema.mjs preflight /caminho/privado/reconstruction-proof`

Com aprovação explícita do SHA/tree nas variáveis NOVA_KATALU_HOMOLOGATED_SHA/TREE:

`node scripts/reconstrucao/cutover-manifest.mjs > /caminho/privado/transition.json`

O gerador lista somente versões incrementais aprovadas e seus blobs; não aplica nada. Validar a lista com o coordenador e aplicar apenas essas versões, registrando-as no ledger de modo coordenado. Não usar db push bruto sobre os aliases históricos. Se a aplicação ou registro de uma versão falhar, interromper e conferir estado antes de qualquer retry. Depois da transição:

`node scripts/reconstrucao/verify-official-schema.mjs postflight /caminho/privado/reconstruction-proof`

Somente a evidência exata, somada à autorização final e à verificação Asaas/Worker, permite publicação. A comparação usa apenas schemas da aplicação, não os schemas gerenciados do Supabase nem dados de lojas. Nenhum comando acima cancela, cobra, implanta ou altera o oficial.
