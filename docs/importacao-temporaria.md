# Arquivos temporários de importação — revisão inicial

Escopo SEG-07, SEG-17, ARQ-06: importação ZIP/JSON do lojista. O repositório não apresenta importador CSV/XLSX ou criação demo pelo Control que receba arquivos. Não habilitar produção antes de homologação.

- R2 privado dedicado: nova-katalu-import-temp (binding IMPORT_TEMP). Nunca usar o bucket de imagens. Não habilitar r2.dev nem domínio público.
- active/ contém estado e prazo, temporary/ contém arquivos descartáveis, history/ contém somente recibo resumido. O servidor usa CAS por ETag para serializar transições; o cron não consulta Supabase. O commit usa a transação existente e URLs definitivas.
- Cron */5 * * * *, preservando */15 * * * * de cobrança. Última execução: objeto operations/last-cleanup.json no bucket privado e evento import_cleanup nos logs do Worker.
- Antes de publicar, criar o bucket privado e confirmar permissões/binding e ambos os triggers no Worker. Verificar que o build Nitro preserva demais bindings e rotas. Em caso de falha, não publicar.
- Testes locais de lógica: npm test. Homologação real pendente: ZIP válido, ZIP inválido, cancelar/trocar, abandono, falha de exclusão, concorrência com commit, duas lojas, URLs no catálogo público.
- Limitações desta revisão: imagens definitivas enviadas antes de commit podem ficar sem referência após falha; não apagá-las sem mecanismo seguro de referência. Commits com resposta perdida precisam de conciliação pelo recibo existente; o cron apaga o original expirado, mas não inventa resultado da transação. CSV/XLSX e criação de demo com arquivo ainda precisam de integração específica.
- Skills: katalu-importacao, katalu-midia-r2, cloudflare-security-audit, workers-best-practices, verification-before-completion. Revisão independente e execução integral de CI ainda pendentes.

## Revisão de CI
- Execução 47097439495: typecheck, arquitetura, testes unitários, build, segredos no bundle, UI IA e Control passaram. UI pedidos falhou porque a fixture não interceptava a nova API de importação; corrigida sem suprimir a validação de arquivo inválido. Gitleaks sinalizou oito fixtures históricas verificadas, com exceções específicas por fingerprint.
- Revisão de commits expirados: remove também intermediários; resultado sem confirmação vira histórico incerto após 15 minutos adicionais, nunca sucesso inventado. Ainda exige conciliação do recibo e homologação real.
