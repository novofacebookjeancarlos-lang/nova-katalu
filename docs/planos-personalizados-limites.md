# Fase 5 — limites de produtos e fotos (proposta executável para teste)
Escopo: PR #75 + #70, banco descartável; nenhum DDL hospedado. Regras ARQ-07, DAD-02/03/06, SEG-07. Skills: katalu-migracoes, katalu-isolamento-lojas, katalu-testes e verification-before-completion, conforme AGENTS.

## Implementação
- SQL candidato em docs, separado das migrations de release. Piloto por loja em schema privado; padrão sem piloto. Exige snapshot ativo, fatura do próprio snapshot paga e cobertura vigente para habilitar. Sem backfill global nem liberação de cobrança fictícia. A função de serviço somente habilita enforcement, não cria direito.
- Backfill e mutações de catálogo compartilham advisory lock por loja. Contador incremental por INSERT/DELETE real, com rollback de lote acima do limite. Foto por produto deduplicada por referência exata, incluindo variantes; validação diferida para permitir troca de fotos no mesmo RPC. Inserção/edição direta, cópia e importação que gravem products/variants são cobertas.
- Concessões legadas e lojas fora do piloto não recebem limites comerciais novos; transferir store_id é proibido pelo contrato de isolamento. Lock por loja também fora do piloto para que o backfill seja consistente.
- O bloqueio e os contadores são transacionais, sem depender de estado do navegador. Acesso aos contadores via RLS de titular; nenhuma escrita direta do serviço. Desativação conserva dados e marca contador desatualizado; reativação reconcilia.
- Testes PGlite: ativação sem pagamento negada, backfill, teto, exclusão e nova vaga, isolamento, permissões, importação atômica, deduplicação e troca em transação. Comando node --experimental-strip-types --test tests/personalized-usage-limits.test.mjs.

## Gates e lacunas
- CI e teste concorrente em Postgres real com duas sessões (última vaga, troca de termos, ativação/backfill simultâneos) necessários. PGlite é single-session, não comprova concorrência. Medir custo de trigger diferido para até 200 variantes, deadlock/retry de lotes e locks por loja. Não ativar piloto em produção.
- A camada de upload R2/IA ainda precisa reservar/quitar mídia antes do envio, validar tipo, comprimir e limpar órfãos; triggers protegem vínculo ao produto, não impedem gasto de objetos não vinculados. Avisos e UI de limite ainda não conectados.
- Mudança de termos deve usar o mesmo lock e verificar uso antes de atualizar snapshot. Não aceitar UPDATE de termos fora da futura RPC. Suspensão em modo leitura, carência, checagem de publicação e compra ainda dependem de integração coordenada.
- Vídeo: reservas, contador de slots, ciclo/analytics e Cloudflare Stream ficam em etapa específica; este SQL não modifica video_slots.
- Sem aplicação em Supabase, sem compra Asaas e sem deploy. Aprovação SQL e merge de branches só após revisão.
