# Revisão estrutural e prova HTTP — Roberto M08

Base 9290f33b; refatorações 1cea7606 e 91377f7a. CI 47408571558: 354/354 regressões, typecheck e build aprovados; 17/17 propostas, 6/6 casos PG17 e TOTP fase 2 aprovados. Carga 128/128, 55,60/s, máximo 2,298s, backlog zero. CI geral vermelho (unpaid store authorized, estrutura, Semgrep). Não houve alterações nos SQLs financeiros homologados.

## Estrutura
- Os 16 efeitos em rotas de billing foram removidos: handlers de início, conta e conciliação delegam a serviços, com consultas/efeitos em módulos de domínio.
- Unificação da leitura de faturas, validação de QR Pix, normalização de estornos, resultado de recarga e identidade; separação da preparação de plano, execução de IA e aplicação de projeções.
- Contagem automática: 102 inicial; 95 em 1cea7606; 96 em 91377f7a. A migração de responsabilidades e novos helpers ainda geram alertas de função/import; não confundir refatoração com fechamento de todos os achados.
- Os 22 imports originais entre billing/IA/addons/integrações devem ser avaliados por contrato de fronteira. Imports diretos de UI são candidatos a composição; não tocar interfaces aprovadas nesta rodada. Imports do consumidor de projeções e do gateway de cobrança/recarga preservam as autoridades existentes. Não criar serviços paralelos nem marcar exceções como aprovadas sem revisor independente.
- 8 pares de testes compartilham preparação mas cobrem domínios diferentes: preservar asserções, extrair fixtures somente se comprovada equivalência. CSS aprovado não alterado. Cron carregado por nitro.config.ts, não é código morto. BillingActivation requer prova de ausência de consumidores no grafo completo antes da exclusão.
- Manter conciliação legada isolada até cutover e rollback aprovados; não remover compatibilidade em uso. Gate estrutural e Semgrep permanecem íntegros. Revisão individual integral e exceções formais ainda pendentes.

## Ensaio HTTP
Runner isolado usa a ordem do manifesto Eva M08 e acrescenta somente a proposta formal de Adão 4bc1db74 (blob d0081fcbe21fb22137681cdb2e6b6ccc9ac7568e) depois da proposta 17. Sem editar branches/manifestações oficiais alheias. Os handlers reais são carregados por SSR e chamados via HTTP loopback; o cliente Asaas existente recebe respostas simuladas; a ponte Auth/PostgREST é deliberadamente limitada a fixtures e executa SQL/RPCs reais no clone PG17 sem rede. Não equivale a prova de Worker publicado, GoTrue/PostgREST real ou provedor real. Exercita início por cotação, timeout após criação, recuperação sem POST repetido, pagamento pendente, webhook duplicado em manutenção, cobertura por evidência, recarga de IA, Control MFA/ACL, conciliação enfileirada e revogação por estorno. Teste novo, ainda não homologado até log PASS.
