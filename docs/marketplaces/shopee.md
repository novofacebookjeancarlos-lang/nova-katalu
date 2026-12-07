# Shopee — M0
Consulta: 2026-12-07. Estado: NÃO VERIFICADO; integração NÃO INICIADA / not_homologated.

## Fontes oficiais e bloqueio
Tentativas de abertura (a ferramenta retornou URL não acessível; não é possível distinguir login, bloqueio de rede ou indexação):
- https://open.shopee.com/
- https://open.shopee.com/documents
- https://open.shopee.com/documents/v2/v2.shop.auth_partner?module=87&type=1
- https://open.shopee.com/documents/v2/v2.auth.token.get
- https://open.shopee.com/documents/v2/v2.product.add_item
- https://open.shopee.com/documents/v2/v2.order.get_order_list

Busca restrita ao domínio oficial também não retornou documentação utilizável. URLs tentadas não constituem prova de existência ou de contrato. Não foram utilizados blogs, SDKs ou conhecimento prévio.

## Matriz de pesquisa a concluir
| Item | Estado / conteúdo oficial necessário |
| --- | --- |
| a) Autenticação | NÃO VERIFICADO: autorização de seller, escopos, token/refresh e expiração, algoritmo de assinatura, callback e restrições de URI. |
| b) Teste | NÃO VERIFICADO: sandbox, contas de teste brasileiras, permissões e limitações. |
| c) Catálogo | NÃO VERIFICADO: categorias/atributos, imagens, variações, preço, GTIN, estados e moderação, publicação/edição/pausa. |
| d) Estoque e preço | NÃO VERIFICADO: endpoints, SKU/modelo/anúncio, limites e depósitos. |
| e) Pedidos | NÃO VERIFICADO: push/webhook, assinatura, dedup, consulta incremental, estados, pagamento, cancelamento, devolução, envio/etiquetas, SLA. |
| f) Taxa | NÃO VERIFICADO: quotas, códigos e repetição. |
| g) Homologação | NÃO VERIFICADO: tipo de app, requisitos de aprovação, documentos, revisão e credenciais de teste. |
| h) Brasil | NÃO VERIFICADO: elegibilidade de ERP/ISV multi-seller no Brasil, não confundir disponibilidade comercial com acesso API. |
| i) Configuração | Propostas internas: SHOPEE_ENABLED, SHOPEE_MODE, SHOPEE_REDIRECT_URI; demais nomes dependem de prova do modelo de autenticação. |

## Dependências do proprietário
Criar cadastro de integrador no portal oficial se elegível. Disponibilizar exportação/capturas ou links acessíveis das páginas de autorização, assinatura, teste, produto, estoque/preço, pedidos/push, logística, limites e aprovação para Brasil. Não enviar secrets, tokens, dados de clientes ou senhas. Não iniciar M5 para este canal sem contratos verificáveis. O motor comum pode avançar após autorização M1 sem implementar nenhuma chamada Shopee.

## Revisão 07/12/2026
Nova tentativa de abrir https://open.shopee.com/documents retornou novamente URL inacessível. Não insistir em loop. Para o proprietário fornecer, preferencialmente exportação oficial por módulo:
1. Partner registration / BR / app type / approval checklist e limites de seller autorizados.
2. Auth partner, token get, refresh, revoke, callback, escopos e algoritmo de assinatura com vetores fictícios.
3. Sandbox/host de teste/usuário de teste/fluxos suportados.
4. Category tree, attributes, mandatory fields, image upload, item add/update/delete/unlist, model/tier variation, GTIN, moderação.
5. Stock/price updates por item/modelo/warehouse, quotas e erros.
6. Order list/detail, push event IDs, assinatura/ACK/retry, estado/pagamento/cancelamento/devolução, logística/etiqueta e SLA.
7. Rate limits, retry/backoff, idempotency e versionamento.
8. Região BR, ERP/ISV multi-seller, regras de dados, documentos e aprovação.
Todos NÃO VERIFICADOS; não usar nomes de endpoints tentados como contratos. M1 não inclui campos específicos deste canal.
