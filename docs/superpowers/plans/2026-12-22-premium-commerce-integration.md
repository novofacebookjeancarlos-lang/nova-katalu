# Integração comercial da arara Premium — Implementation Plan

**Goal:** importar e editar produtos reais com vistas por cor, usando a cadeia comercial existente, sem alterar a apresentação homologada.

**Architecture:** metadados opcionais de vistas referenciam exclusivamente as imagens que já estão na galeria canônica. O importador continua promovendo as mesmas imagens ao R2 e chamando a transação comercial existente; o servidor valida as três vistas e projeta somente referências autorizadas. O editor atual permite modificar esses metadados, sem outro cadastro. A mesma sacola, preços, estoque, checkout, cupom, frete e financeiro permanecem as autoridades comerciais.

**Spec:** pedido do proprietário de 22/12/2026; AGENTS.md; docs/especificacao-katalu-2.md (DAD-03/04/07, PED-01, SEG-07/16/17, PAG-01..06, ARQ-01..10).

## Global constraints
- Não modificar CSS, marca, imagens originais, estrutura de vitrine, física, tempos de animação ou identidade persistida do layout.
- Nenhuma alteração em produção, plano, credencial ou loja existente. Banco aditivo, teste em ambiente descartável; release só após aceite.
- Um produto, variantes, ledger, pedido, cobrança e painel; não criar motor comercial paralelo.
- Respeitar cotas (atualmente seis fotos únicas por produto), sessão, isolamento de loja e mídia.

## Tasks
- [x] Reproduzir limitação em rail-media.ts: uma foto real não recebe vistas do ZIP; teste com 50 produtos e duas cores.
- [x] Estender manifest.ts com grupos de vistas opcionais (frente, costas, lateral, cabide) e dados opcionais de custo/frete; manter CSV/ZIP legados.
- [x] Resolver as referências após promoção do R2, persistir e validar no importador atômico existente; filtrar projeção pública por media.urls.
- [x] Editor único: vincular fotos existentes a vistas e salvar junto do RPC canônico; remover vínculos obsoletos ao apagar imagem.
- [x] Consumir os metadados na arara e na inspeção, mantendo o motor original e a demo. Exibir costas apenas se explicitamente fornecidas.
- [ ] Testar rejeição de URL fora da galeria, duplicação/retry, estoque indisponível, ausência de vista, limite de mídia, frete/cupom/checkout em mock e isolamento em PG17.
- [ ] Rodar gates, registrar resultados e lacunas. Nenhuma venda real/sandbox externo presumida.

## Como preparar o ZIP de uma loja

Use a importação de produtos já disponível no painel. O ZIP contém `catalogo.json` e as imagens reais nos caminhos indicados. Exemplo de uma peça com duas cores (frente e costas em cada cor):

```json
{
  "version": 1,
  "categories": [{"external_id": "blusas", "name": "Blusas"}],
  "products": [{
    "name": "Blusa canelada",
    "description": "Composição e cuidados conforme ficha do fornecedor",
    "category_external_id": "blusas",
    "price": 129.90,
    "cost": 40.00,
    "sku": "BL001",
    "shipping": {"weight_kg": 0.35, "height_cm": 5, "width_cm": 20, "length_cm": 30},
    "images": ["BL001/areia-frente.webp", "BL001/areia-costas.webp", "BL001/preto-frente.webp", "BL001/preto-costas.webp"],
    "rail_views": [
      {"front": "BL001/areia-frente.webp", "back": "BL001/areia-costas.webp", "hanger": true},
      {"front": "BL001/preto-frente.webp", "back": "BL001/preto-costas.webp", "hanger": true}
    ],
    "variants": [
      {"combination": {"Cor": "Areia", "Tamanho": "P"}, "image": "BL001/areia-frente.webp", "stock": 4, "sku": "BL001-AREIA-P"},
      {"combination": {"Cor": "Preto", "Tamanho": "M"}, "image": "BL001/preto-frente.webp", "stock": 7, "sku": "BL001-PRETO-M"}
    ],
    "status": "active"
  }]
}
```

- Os preços e custos em reais são convertidos para centavos; medidas são kg/cm. Use dimensões reais da embalagem para cotação. Cada combinação de tamanho e cor tem estoque e SKU próprios; preço da variante é opcional.
- Duas fotos por cor, lateral opcional. `hanger: true` indica que o cabide já está na imagem; `false` deixa o expositor usar seu cabide. Use mesma escala, fundo transparente quando apropriado e alta resolução; não invente costas. Preserve o original; não é necessária conversão para SVG.
- O teto contratado é autoridade do servidor. Seis fotos únicas por produto permitem três cores com frente/costas, ou duas cores com frente/lateral/costas. ZIP até 150 MB; respeite o tamanho individual e cota de objetos já existente. 50 peças com duas cores têm 200 fotos e uma transação de 50 produtos.
- `rail_views` é opcional; arquivos legados continuam válidos. Para o Premium, cada cor precisa apontar para sua própria frente. A seção opcional no formulário atual permite corrigir a associação.

## Homologação antes de release

1. Executar gates de CI do SHA, incluindo arquitetura, build, layout original em mobile/desktop e checkout simulado com cupom e frete.
2. Em banco/loja descartável com migração aplicada, importar ZIP real de 50 produtos; repetir e conferir ausência de duplicidade, edição de uma peça e projeção de todas as variantes.
3. Com credenciais sandbox separadas, cotar frete pelo CEP, aplicar cupom, comprar por Pix/cartão, conferir webhook, pedido, baixa de estoque, receita/taxa/custo no financeiro e cancelamento/devolução conforme contratos existentes; conferir isolamento com segunda loja e regressão nos layouts antigos.
4. Somente após aceite explícito do proprietário executar release pelo pipeline autorizado. Aplicar migração antes de servir frontend que lê a nova coluna.
