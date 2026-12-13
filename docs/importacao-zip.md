# Importação ZIP — Nova Katálu

Formato Katálu v1, UTF-8, arquivo catalogo.json e imagens locais no ZIP. Preços em reais, estoque inteiro. Exemplo:

```json
{"version":1,"categories":[{"external_id":"camisetas","name":"Camisetas","image":"categorias/camisetas.webp"}],"products":[{"name":"Camiseta básica","category_external_id":"camisetas","price":79.90,"sale_price":69.90,"sku":"CAM-01","description":"Produto de demonstração","images":["produtos/cam-01.webp"],"variants":[{"combination":{"Cor":"Preto","Tamanho":"M"},"sku":"CAM-01-PRE-M","stock":10,"price":69.90,"image":"produtos/cam-01.webp"}]}]}
```

Até 1.000 produtos por ZIP, 100 categorias, até 6 fotos distintas por produto conforme o limite global da conta, 200 variações por produto, 6.200 arquivos, 150 MB compactados, 360 MB extraídos e 5 MB por imagem. A importação é dividida em lotes de 100 produtos (cada lote é atômico) e o mesmo arquivo pode ser reenviado para retomar lotes já importados sem duplicação. JPG, PNG, WebP, AVIF. Produtos sem variantes explícitas usam estoque do produto em uma variante Padrão. Uma categoria por produto no schema atual. As fotos são enviadas ao R2 pela API existente; o banco armazena URLs. Categorias com mesmo nome e imagem já existente são preservadas. Repetir o ZIP idêntico não duplica registros; um ZIP alterado não é uma atualização de SKU. Upload R2 anterior à transação pode deixar arquivos órfãos após falha, e o retry na mesma tela reutiliza os uploads.

## Limite operacional de imagens

O limite da API de reserva foi alinhado a **6.200 entradas por ZIP**; o antigo teto de **800 fotos por operação** interrompia importações válidas, como um ZIP com 453 produtos e 1.060 fotos. O banco continua validando sessão, titularidade da loja, direito de importação, assinatura de arquivos e chaves individuais, sem liberar uploads irrestritos. Um erro de reserva é identificado como erro de banco/importação, e não como falha genérica do armazenamento.

## Descarte automático após a importação

O ZIP/JSON/CSV selecionado é lido e validado **no navegador**. O arquivo original não é enviado nem gravado no Supabase Storage; somente as imagens necessárias são transmitidas para o Cloudflare R2. Após concluir os lotes, o importador libera o arquivo interpretado da memória e confirma o encerramento da operação.

Cada foto temporária `vitrina-import/...` é removida do R2 imediatamente após a cópia definitiva ser verificada e registrada em `vitrina-media/...`. O registro de limpeza só passa para `deleted` quando o R2 confirmar exclusão (ou objeto ausente); em caso de falha, a rotina de recuperação do Worker tenta novamente **uma vez por dia, às 03:00 (horário de Brasília)**, com lotes pequenos para reduzir requisições ao Supabase. O cron diário é apenas contingência; a exclusão normal acontece imediatamente após cada foto ser promovida. O job funciona mesmo com fallback de bucket compartilhado: a API aceita exclusivamente chaves temporárias, nunca URLs de fotos definitivas. Nenhum ZIP é persistido no banco; os registros `media_temp_uploads` são metadados de controle de recuperação, mantidos por 24 horas após a exclusão física confirmada para permitir retries. Depois, o cron apaga esses registros terminais, preservando a trilha em `media_temp_audit`.

As fotos definitivas de produtos, categorias e variantes e os digests `catalog_imports` de idempotência **não são apagados**. Se um lote falhar, o reenvio do mesmo arquivo continua possível sem duplicar lotes já concluídos.

## Aceite (SEG-07, SEG-17)
- Testes de parser: foto compartilhada, foto inválida, ausente, caminho inseguro, preço de variante.
- Testar migração em ambiente isolado, RLS, rollback e repetição antes da aplicação hospedada.
- Testar importação no painel com loja de teste, envio real R2 e conferência de produtos, categorias e variantes.
- A foto de categoria é persistida; exibição nas vitrines e edição manual são etapas distintas.
