# Ativação do checkout transparente

Autorização expressa do proprietário em 04/12/2026. Worker `nova-katalu`, Supabase `kzimrbknxnmczssirguu` exclusivamente.

- Ativar Pix e cartão transparente no release; cartão somente para lojas com chave pública válida retornada pelo OAuth do próprio vendedor. Para conexões anteriores, renovação OAuth ou reconexão é necessária; Checkout Pro permanece disponível.
- Migração `20261204190000_storefront_transparent_pix.sql` aplicada e marcador `transparent-20261204190000` verificado; RLS ativo, execução de claim negada a anon e permitida ao service_role.
- Não efetuar cobrança real para teste sem consentimento específico. Confirmar status público e healthcheck após deploy. Homologação do SDK e do provedor real ainda necessária.
- Rollback operacional: desligar `STOREFRONT_TRANSPARENT_PIX_ENABLED` e `STOREFRONT_TRANSPARENT_CARD_ENABLED` sem apagar tentativas, mantendo a conciliação ativa.
