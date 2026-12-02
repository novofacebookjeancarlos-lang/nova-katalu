# Pacote de mídia — implantação controlada

- `VITE_MEDIA_CLIENT_OPTIMIZATION=on` ativa conversão WebP no navegador antes do upload (máx. 1600 px e qualidade 0,82) com fallback para o arquivo original; **padrão off**. Não gera miniaturas ainda.
- `MEDIA_EDGE_CACHE=on` ativa Cache API para `GET /api/media`, limitado a caminhos públicos `vitrina-media/{uuid}/product|logo/{uuid}.(jpg|png|webp|avif)`; **padrão off**. Com HIT economiza a leitura R2, mas **não** evita execução de Worker.
- Permanecem o upload autenticado, checagem real de assinatura do arquivo, tamanho máximo de 5 MB e URL legada. A transformação em WebP não altera o contrato de `photos: string[]`.
- **Bloqueado até autorização do proprietário:** criação de bucket novo exclusivo de mídia pública; configuração de `media.kataluu.com.br`, DNS e CDN; cópia verificada dos arquivos legados e eventual mudança de URLs novas. O bucket atual contém `vitrina-ai/` privado; jamais expô-lo.
- Testes pendentes em preview isolado: fotos de variação, orientação EXIF, alfa/transparência, navegador mobile, imagem antiga, UA, privacidade IA, R2 Class B/Workers por visita e `cf-cache-status`.
- Para habilitar qualquer flag, executar verificação end-to-end e comparar imagens no navegador antes de publicar.

Referências:
- https://developers.cloudflare.com/r2/buckets/public-buckets/
- https://developers.cloudflare.com/workers/runtime-apis/cache/
