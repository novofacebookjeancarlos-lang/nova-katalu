# Fase 6 — núcleo do Cloudflare Stream (isolado)
Escopo nova-katalu; nenhuma conta Stream provisionada, credencial configurada ou chamada externa real. PR depende da fase 4; integração com #75 e #78 ainda necessária.

## Código
- Adaptador servidor para upload direto, consulta de processamento, emissão de token e exclusão. Criação com reserva local obrigatória pelo futuro chamador, referência de loja/reserva, expiração de 20 min, máximo 10s e URLs assinadas obrigatórias. O adaptador não repete POST ambíguo; a reserva deve persistir até conciliar.
- Política de arquivo proposta: MP4/MOV/WebM até 25 MiB e 10s; validação do navegador não é segurança, o provedor limita e servidor verifica duração/status/vínculo antes de publicar. O limite de bytes é decisão conservadora da v1 e ainda precisa enforcement na jornada direta. Sem upload no Worker.
- Token de até 120s e limitado ao fim do ciclo, somente após autorização/contagem atômica pelo futuro endpoint. Sem download autorizado. Capa quando não há autorização, mídia pronta, franquia ou dados de analytics utilizáveis. Não expor UID/segredo no catálogo. Capa pública será R2.
- Slots ocupados inclusive em reserva, rejeição e exclusão pendente, liberados após confirmação remota. Não deletar automaticamente vídeo válido por fim de ciclo.
- Cloudflare informa minutos entregues e arredondamento por segmento de 4s; 12s por equivalente de vídeo de 10s. GraphQL é amostrado e pode divergir do faturamento. Conversão aproximada, usa entrega oficial até cutoff e estimativas posteriores, não soma os mesmos períodos. Não promete visualização exata nem teto rígido de custo: tokens reutilizados, loops, prefetch e atraso de analytics exigem reserva/rate limit e margem de segurança. Nenhuma cobrança por excedente.
- Referências oficiais verificadas: https://developers.cloudflare.com/stream/uploading-videos/direct-creator-uploads/ ; https://developers.cloudflare.com/stream/viewing-videos/securing-your-stream/ ; https://developers.cloudflare.com/stream/getting-analytics/fetching-bulk-analytics/ ; https://developers.cloudflare.com/stream/pricing/ .

## Próximo gate
RPC de reserva e reconciliação com limite pago, persistência da referência antes do POST, recuperação por creator/meta em resultado incerto, job GraphQL por UID/ciclo, reconciliação sem dupla contagem, controle de emissão/rate limit, proteção de produto público e UI de gestão/feed. Somente depois homologar com conta e dados descartáveis, aprovação de custos e validação de duas lojas. Não conectar o adaptador a uma rota pública enquanto autorização/reserva não existirem. Sem mudança no Wrangler ou flags de produção.

## Verificação
Testes unitários com fetch simulado em tests/personalized-video-policy.test.mjs; CI pendente. Skills consultadas: cloudflare-security-audit, workers-best-practices, verification-before-completion e regras AGENTS. Não é a entrega completa de vídeo.
