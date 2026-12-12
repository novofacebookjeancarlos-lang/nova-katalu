# Importação ZIP — Nova Katálu

Formato Katálu v1, UTF-8, arquivo catalogo.json e imagens locais no ZIP. Preços em reais, estoque inteiro. Exemplo:

```json
{"version":1,"categories":[{"external_id":"camisetas","name":"Camisetas","image":"categorias/camisetas.webp"}],"products":[{"name":"Camiseta básica","category_external_id":"camisetas","price":79.90,"sale_price":69.90,"sku":"CAM-01","description":"Produto de demonstração","images":["produtos/cam-01.webp"],"variants":[{"combination":{"Cor":"Preto","Tamanho":"M"},"sku":"CAM-01-PRE-M","stock":10,"price":69.90,"image":"produtos/cam-01.webp"}]}]}
```

Até 1.000 produtos por ZIP, 100 categorias, até 6 fotos distintas por produto conforme o limite global da conta, 200 variações por produto, 6.200 arquivos, 150 MB compactados, 360 MB extraídos e 5 MB por imagem. A importação é dividida em lotes de 100 produtos (cada lote é atômico) e o mesmo arquivo pode ser reenviado para retomar lotes já importados sem duplicação. JPG, PNG, WebP, AVIF. Produtos sem variantes explícitas usam estoque do produto em uma variante Padrão. Uma categoria por produto no schema atual. As fotos são enviadas ao R2 pela API existente; o banco armazena URLs. Categorias com mesmo nome e imagem já existente são preservadas. Repetir o ZIP idêntico não duplica registros; um ZIP alterado não é uma atualização de SKU. Upload R2 anterior à transação pode deixar arquivos órfãos após falha, e o retry na mesma tela reutiliza os uploads.

## Aceite (SEG-07, SEG-17)
- Testes de parser: foto compartilhada, foto inválida, ausente, caminho inseguro, preço de variante.
- Testar migração em ambiente isolado, RLS, rollback e repetição antes da aplicação hospedada.
- Testar importação no painel com loja de teste, envio real R2 e conferência de produtos, categorias e variantes.
- A foto de categoria é persistida; exibição nas vitrines e edição manual são etapas distintas.
