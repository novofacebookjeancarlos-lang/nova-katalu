# Validação e handoff para Eva — missão 02

## Evidência local de 04/12/2026
Node 22.16.0; executados com cópias locais dos arquivos unitários obtidos por comparação de hashes Git. 20 testes unitários passaram (12 da missão 01 atualizados + 8 V2). TypeScript global: strict/noEmit de durable-events.ts, financial-facts.ts, asaas-snapshot.ts, asaas-verified-payment.ts, aprovado. Não é typecheck global.

Comando de reprodução: node --experimental-strip-types tests/roberto-billing-volume.mjs

| Eventos | Concluídos | GETs simulados | Falhas iniciais recuperadas | Pico simultâneo | Tempo ms | Eventos/s | P95 ms | P99 ms | Backlog final |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
|100|100|105|5|8|18|5707|16|17|0|
|1000|1000|1050|50|8|153|6543|145|150|0|
|10000|10000|10500|500|8|1542|6485|1469|1527|0|

Carga sintética em memória, atraso de 1 ms, 5% falhas na primeira tentativa, retry simulado imediato (sem backoff real), lotes de 100, concorrência 8. Não mede PostgreSQL, rede, Cloudflare, Asaas nem SLO de produção. Não extrapolar esses números. O orçamento/frequência real precisa validação.

## CI / PostgreSQL
A infraestrutura de Eva foi localizada na branch fundacao/eva-security-infrastructure, SHA 2c8ee48173a2137df54992a324e0a707cd7ae9d8. O manifesto team-requests.json apontava Roberto 9f75595e7869772defeaeba53aafcb6a3bd77ca2 (missão 01), não o candidato V2. Sem autorização para escrever na branch Eva, e sem dispatch disponível no conector. Solicitar novo teste pelo SHA final da missão 02, mantendo a validação independente.
O runner local não tem PostgreSQL/Docker nem DNS para GitHub/npm; não foi possível clonar/instalar dependências. npm ci, npm run check, npm test completo, npm run build e PG17 não executados. Teste PGlite de V2 foi refeito para replay das migrações reais, mas não foi executado e pode encontrar a divergência de ledger em análise pela Eva.

Após reconstrução completa em contêiner PostgreSQL 17 sem rede, com marker eva_isolated.marker='synthetic-only', instalar as três propostas na ordem documentada. Não instalar em banco com conexão externa. Executar:
- validar compilação SQL, privilégios anon/authenticated/service_role, isolamento de conta/ambiente, dedupe e colisão; validar marker;
- abrir 2 sessões e repetir claim de dois jobs do mesmo payment_id e de recursos distintos; um lease ativo por recurso;
- expirar lease A, obter B, aplicar A (lease_lost, nenhuma cobrança/observação), aplicar B, repetir B (lease_lost e um único efeito);
- simular resposta perdida depois do commit e rollback depois do lock, validar atomicidade da aplicação/observação/outbox;
- concorrência entre crédito, consumo e estorno na carteira IA com dados sintéticos; status review bloqueia consumo, duplicata não credita;
- simular reversões, disputa favorável, parcial e integral; preservar evidências e direitos durante revisão, sem fabricar valores;
- replay auditado com sessão/MFA válidos e negar conta revogada/expirada, usuário comum, operação conflitante;
- fila desativada e backlog preservado, backpressure/cooldown, crescimento e janela histórica, cancelamento independente;
- rodar benchmark com PG17 real, latência de API simulada 100–1000 ms, 429, 5xx, retries reais e duas sessões. Medir p50/p95/p99, throughput, atraso de entrada, backlog, contenção e custo. Validar SLO 60 s antes de comercializar.

## Gate para coordenador
Não aprovar migração, merge ou ativação apenas pelos mocks. Concluir a integração de cobertura com Adão, provas de concorrência/fencing em PG17, mecanismos monotônicos para efeitos, política de reversão IA, reconciliação de contratos incertos e cancelados, cancelamento de adicionais e homologação real. Felipe consome só interfaces comuns de execução; recebíveis comerciais e estoque permanecem separados.
