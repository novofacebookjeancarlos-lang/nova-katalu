# Protocolo de entrega dos agentes
Entregar em `docs/reconstrucao/<agente>/handoff.json` (não copiar relatório sem evidência). Informar ao coordenador o SHA que contém o arquivo. Eva registra o SHA/tree em integration.json após revisão; não exigir SHA auto-referente no JSON.
 
Campos obrigatórios: `base`, `owner`, `replacements` (lista de {old,new,consumers,evidence}), `migrations` (nomes e dependências; vazio se sem DDL), `sharedChanges` (arquivos e acordo do responsável), `tests` (paths reais e resultados), `removedRuntimeSymbols`, `removedDatabaseObjects` (schema, tipo, assinatura exata, dependências, migração de remoção), `configuration` (nomes sem valores, necessários/retirados, comportamento de ausência), `pending` (bloqueadores reais). Não excluir dados do provedor nem tocar produção. Handoff vazio, alegação de teste sem resultado e SHA que não descende da base não são aceites.
 
Os casos obrigatórios estão em integration.json. Cada caso deve apontar para teste executável em testes integrados, com asserts de efeito positivo, negativo, tenant/valor/estoque quando aplicável. Teste com provedor simulado não é confirmação de pagamento real.
