# Correções da homologação real — 05/12/2026

Escopo: relatório de cinco defeitos na nova Katáluu, sem alteração no banco, plataforma antiga ou gate comercial.

- Sacola: sessão por ID e slug, quantidades revalidadas com o catálogo atual, somente IDs/quantidades e chave de idempotência, sem dados pessoais ou preços. Limpa no sucesso ou remoção. Testes de persistência e isolamento.
- Mídia pública: tenta referências válidas da própria categoria, logo textual e banner editorial quando falha. Diagnóstico sanitizado distingue autorização e objeto ausente. Não libera objetos privados. A recuperação dos bytes originais depende da conferência no R2; fallback não comprova restauração. O banco preserva as referências de logo e banner.
- Deploy: configura cron de 5 minutos e preserva 15 minutos de finanças; logs de aplicação persistidos, sem captura automática de URL/corpo/headers de invocação. Ausência de configuração do bucket temporário passa a ser observável. Não cria bucket nem altera credenciais.
- Asaas: endpoint existente POST /api/billing/webhook exige ASAAS_WEBHOOK_TOKEN. Não é possível reativar a entrada externa sem acesso à conta Asaas. Não desativar autenticação nem abrir vendas públicas para contornar. Confirmar URL exata https://kataluu.com.br/api/billing/webhook, carteira e token na sessão autenticada, identificar entrada ativa antes de reativar para evitar duplicação, verificar evento e fila com cobrança autorizada.
- Validação: testes novos e release oficial obrigatórios. Nenhum Pix, escrita em banco, reativação Asaas ou recuperação física de imagens executados.
