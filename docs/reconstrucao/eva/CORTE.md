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

## Encerramento técnico e recuperação — 05/12/2026
Handoffs originais imutáveis: veja handoff-acceptance.json para SHA/tree/blob de cada fonte, disposição de cada pendência e evidência do CI 47537902735. A aceitação é do candidato técnico, não homologação externa. A matriz e scanner devem passar novamente no SHA/tree definitivo. Não usar aprovação de um SHA para outro.

### Condições de corte (nenhuma executada nesta missão)
- Coordenador confirma SHA/tree/schema e fecha pré-requisitos externos descritos em handoff-acceptance.json; mantém novas vendas e efeitos externos bloqueados até verificação operacional.
- Backup íntegro do banco novo e dos objetos R2, metadados de Auth/Storage, export seguro do ledger e inventário de filas/leases e identidade de cobrança; registrar hashes, versão do Worker e ponto de recuperação. Ensaio de restauração em ambiente descartável, incluindo retomada de jobs financeiros. Não exportar segredo/PII em CI.
- Preflight TLS read-only do projeto kzimrbknxnmczssirguu; conferir ledger 107 históricos remotos, fingerprint basal e ausência de drift. Gerar cutover-manifest com exatamente 25 novas versões (149 arquivos locais incluindo 124 históricos). Aplicar somente após autorização humana, transação/lock por versão, registrar cada checkpoint. Se houver drift, parar.
- Pós-flight TLS compara schema, ACLs, funções privilegiadas e invariantes com artifact do mesmo SHA. Validar bucket R2 temporário privado e cron GC; validar configuração, conta, domínio, provedor e entitlement. Sem chave real em teste.
- Publicar somente Worker nova-katalu em kataluu.com.br, com aprovação explícita do SHA/tree/schema e gate do ambiente production; health e versão publicados precisam coincidir. Plataforma katalu.com.br fora do escopo. Asaas/MP real somente com aprovação operacional e autorização explícita de pagamento.
- Se falhar antes da migração, manter Worker anterior e nenhuma venda nova; se falhar durante/após DDL, congelar novas contratações e efeitos, preservar inbox/observações/leases, não executar rollback destrutivo ou reinstalar escritor antigo. Identificar checkpoint, reconciliar pagamentos por identidade de provedor/conta/ambiente; hotfix incremental aprovado ou recuperação em ambiente separado com comparação de schema/dados/sequências/objetos. Promover recuperação somente com plano de perda de dados validado e aprovação humana; repetir pre/postflight e gates. Nunca reenviar uma cobrança incerta, nem efetuar reembolso ou reativar direitos por tentativa/valor coincidente.
- A publicação não está autorizada nesta rodada. Política de compra de adicionais durante cortesia continua fechada: cortesia inicial somente base, sem expansão/adicional grátis. Nenhuma suposição de autorização comercial.

### Provas descartáveis
CI 47537902735 job 145729367561: 389/389 Node, PG17 conjunto, MP_CHECKOUT, recuperação do hostname CHECK 81/81 (AND ternário), hashes de schema/dados/sequências e retomada de job com fencing; scanner independente job 145729367907: 385/385 revisadas; CI visual 47537902722 job 145729452554: quatro resoluções. A etapa de handoff falhou na montagem por desenho; estes resultados não substituem a execução integral no novo candidato.
