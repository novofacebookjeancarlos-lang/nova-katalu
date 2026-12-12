# Revisão individual complementar — EVA
Referência concluída: controller 64173a8a6f30bfb11026482b20fb8c2a4f278891, árvore 0e2dc7351bfb649194963c86d5cfdbbb303bcdb8, artifact 15875995247. Não reutilizar como aprovação de outro hash. A regra original continua ativa; abaixo são pareceres para revisão independente, não exceções aprovadas.

| Regra / arquivo / linha | Evidência e decisão |
|---|---|
| eva.file-execution / scripts/fundacao/audit.mjs:9 | RegExp.exec sobre nomes de arquivos para conferir prefixo temporal; não executa shell. Falso positivo proposto. |
| eva.file-execution / scripts/fundacao/audit.mjs:20 | RegExp.exec sobre linhas do .env.example; retorna apenas nomes, não valores; falso positivo proposto. |
| eva.file-execution / scripts/fundacao/build-manifest.mjs:19 | writeFileSync em GITHUB_ENV fornecido pelo runner; SHA e identificador de release validados, valores gerados internamente. Escrita necessária de CI; revisar isolamento do runner. |
| eva.file-execution / scripts/fundacao/object-restore.mjs:11 | writeFile em diretório mkdtemp, chave e conteúdo sintéticos constantes. Duplicidade de fixture necessária, não caminho de entrada do usuário. |
| eva.file-execution / scripts/fundacao/object-restore.mjs:14 | manifesto dentro do mesmo diretório temporário, dados e hash gerados internamente. Escrita necessária à prova de recuperação. |
| eva.file-execution / scripts/fundacao/structural-audit.mjs:87 | relatório JSON no caminho fixado pelo workflow; não executa conteúdo inspecionado. Escrita necessária de auditoria. |
| eva.file-execution / scripts/fundacao/structural-classification.mjs:23 | relatório de classificação no caminho controlado pelo runner, sem supressão de scanner. Escrita necessária. |
| eva.file-execution / scripts/fundacao/semgrep-review.mjs:36 | JSON com hashes dos fontes e metadados sanitizados, caminho de saída do runner. Escrita necessária; sem dados de credenciais. |
| eva.file-execution / scripts/fundacao/visual-gate.mjs:34 | relatório de screenshot e resultados em diretório fixo eva-visual; nenhuma entrada de lojista. |
| eva.file-execution / scripts/fundacao/visual-merchant-04.mjs:73 | relatório de viewport enumerado 390/768/1440/1920, pasta fornecida pelo workflow, tráfego externo abortado. |
| eva.file-execution / src/features/control/r2-inventory.ts:39 | RegExp.exec(item.key) reconhece UUID de prefixo; não há chamada de processo/FS. Falso positivo proposto. |
| eva.sensitive-logging / scripts/fundacao/auth-local.test.mjs:35 | mensagem literal de teste de JWT, não imprime token nem senha. |
| eva.sensitive-logging / scripts/fundacao/auth-local.test.mjs:45 | status HTTP após logout, sem corpo nem token; saída sintética. |
| eva.sensitive-logging / scripts/fundacao/auth-local.test.mjs:56 | mensagem literal de rotação de senha, não valor. |
| insecure-request / scripts/fundacao/auth-local.test.mjs:22 | HTTP exclusivamente eva-auth:9999 em Docker network --internal, senha e JWT efêmeros. Contexto sintético; ocorrência repetida nos três packs. |
| insecure-request / scripts/fundacao/visual-gate.mjs:11 | HTTP 127.0.0.1:4197, browser aborta destinos externos; três packs. |
| insecure-request / scripts/fundacao/visual-merchant-04.mjs:13 | HTTP 127.0.0.1:4197, fixtures e abort de endpoints externos; três packs. |

Os 188 achados SQL são declarações históricas privilegiadas, não 188 vulnerabilidades distintas. A revisão anterior de assinaturas efetivas e os probes de ACL devem ser vinculados à assinatura atual, incluindo as novas propostas. O gate não é liberado por esta matriz. Cache público de mídia, chamadas financeiras e workflows externos permanecem com os responsáveis por domínio. A lacuna de parsing do workflow Felipe requer reexecução no SHA corrigido.
