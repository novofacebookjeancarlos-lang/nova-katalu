# F04-B — expansão administrativa: candidato de auditoria

Base publicada: 756b7c59fd9ffa7b856769540e5d19b0b82c0725. Referência única https://demo.tailadmin.com/, licença e coleta aprovadas na F04. Escopo: apresentação, testes e documentação. Sem reativar módulos em standby.

| Área | Rotas / componentes | Tratamento | Evidência exigida |
|---|---|---|---|
| Dashboard | /painel | Fundação publicada preservada | F04 app, seis larguras |
| Produtos/variações | produtos, Products, ProductForm | Listagem/editor aprovados; menu e drawer com tokens | merchant, forms |
| Categorias | categorias | Gerenciar corrigido preservado; menu com tokens | merchant, forms |
| Estoque | estoque, Inventory | Lista mobile e escrita única preservadas | merchant |
| Clientes | clientes, Customers | Menu/drawer canônicos | merchant, forms |
| Pedidos | pedidos, catalogo-pedidos, loja-pedidos | Filtros/detalhes aprovados preservados | merchant, forms |
| Financeiro | faturamento, contas-pagar | Métricas, indicadores, abas e filtros com tokens da fundação | merchant, forms/axe |
| Integrações | loja-integracoes, dominio, loja-frete | Grade responsiva de provedores, ações/estados e DNS, logos preservados | forms, marketplace standby |
| Configuração | configurar-loja, configuracao, catalogo-config, loja-config | Hierarquia e painéis; aparência e prévia isoladas | forms, F02 |
| Importação | importar | Fluxo existente, layout canônico e campo de arquivo | forms |
| Compras/cupons | compras, marketing | Formulários existentes e gaveta canônica | forms |
| Conta | /conta | Painéis, campos e botões | forms |
| Licença/recursos | /checkout, upgrades, lifetime, revenda | Redirecionamentos e condições comerciais intactos, seleção e ações visuais | forms, reconstruction |
| Prévia | previa | Nenhuma alteração de vitrine | F02 |
| IA / marketplaces / Bling / ERP / Feed | standby | Não reativar | product-scope + security |
| Control | resumo, usuarios, lojas, assinaturas, seguranca, uso, configuracoes, operacao, cobrancas, auditoria, componentes | Mesmo AdminShell responsivo; tabela, filtros, biblioteca e paginação | control-expanded |
| Detalhe de loja/Operações | lojas?loja=, operacao | Gaveta canônica; suporte, monitoramento, conciliação, armazenamento e backup | control-expanded |
| Login/cadastro/recuperação | /acesso | Outfit, formulário à esquerda, identidade à direita, mobile uma coluna | forms, reconstruction |
| Confirmação/redefinição | /confirmar-email, /recuperar-senha | Escopo no link e modal, lógica/token intactos | forms |
| Onboarding | /onboarding, identidade, licença, pendência | Mesmo shell de acesso, seleção vitalícia com tokens | forms, reconstruction |
| Revenda | /revenda, /revenda-entrada | Mesmo shell e seleção de licença, sem alterar valores | forms |
| Legal/landing/lojas públicas | /, /loja/*, /l/*, termos, privacidade | Fora do redesign | F02, public strict |

## Aprovação visual e limites
Comparações mantêm a base publicada para Control/público e o SHA F04 aprovado para merchant. Não trocar referência antes da auditoria das capturas. Relatório combinado público/autenticação continua obrigatório, com relatórios adicionais de landing/lojas e autenticação separados. Falha em qualquer grupo bloqueia o gate; não alterar tolerâncias ou exceções. Control expandido em seis larguras, capturas adicionais fora do conjunto antigo comparável. F02 mantém 108 pares e 54 verificações de herança. Módulos aprovados foram preservados, não reconstruídos.

Este inventário é implementação e cobertura planejada, **não aprovação de testes nem certificação visual de cada estado**. Revisar capturas reais, resultados funcionais, axe e diferenças por tela, registrar pendências antes de merge. Sem merge/deploy e sem alteração de regras, API, banco, F03 ou layouts públicos.
