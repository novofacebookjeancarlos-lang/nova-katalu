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

## Evidência adicional de pré-corte — 05/12/2026
Em consulta exclusiva de metadados ao projeto oficial novo (transações READ ONLY), Eva comparou o ledger de 107 versões e os hashes agrupados do `schema-fingerprint.sql` com o artifact 15931738708 do SHA 12bd8876cc37a96435b9e5a640017826643fcf39 / tree 017a531a51ab7ce1e96df5707575735f294348c2. Todos os dez grupos conferem, incluindo 116 tabelas, 289 funções, 674 constraints, 290 índices, 100 políticas e 34 triggers, mais o digest de 156 funções SECURITY DEFINER. Hashes e escopo registrados em integration.json. Isso valida somente a base histórica, não o esquema final. O preflight/postflight exato pela estação privada TLS continua obrigatório antes/depois da transição definitiva. Nenhuma escrita oficial executada.

Miguel: ZIP 15933751106 recuperado, 10.708.546 bytes, SHA-256 confere com handoff, CRC íntegro e 112 PNGs. Preservar cópia fora da retenção temporária de Actions. Merge de preview 63e69af988e35916e83a3301dd28361c1a56191a / tree 4e1eb61cf4495c33f87a11ff6f2b41cc7262b31e; os 23 arquivos visuais retirados permanecem ausentes. Validar novamente os fluxos com contratos finais de Adão/Roberto/Felipe.
