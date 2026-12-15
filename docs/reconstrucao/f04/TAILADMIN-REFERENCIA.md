# F04 — TailAdmin, referência única

Determinação do proprietário de 15/12/2026 substitui a direção anterior; o HTML anterior permanece como histórico e não como referência. Demonstração https://demo.tailadmin.com/ e https://demo.tailadmin.com/billing. Código gratuito MIT https://github.com/TailAdmin/free-react-tailwind-admin-dashboard/tree/486ed748b21e032a4432effeca4ef3684fa223d3; licença incluída. Outfit variável oficial Google Fonts, SIL OFL, blob 466d6245f9582df39bf73da91a8b3c938fd061cd; licença distribuída junto. Sem dependência ou serviço contratado.

## Mapeamento visual
- Shell gratuito: rail 290/90 px, topo 76 px, breakpoint XL, busca, ícones 20, seleção brand-50. Adaptado ao AdminShell existente com a mesma navegação autorizada. Cabeçalho antigo do Merchant removido. Busca navega apenas para seções permitidas, sem nova API. Sem notificações ou indicadores fictícios.
- Outfit, branco, gray-50, gray-200, brand-500/600 e sombras discretas; tokens administrativos no Vitrina existente. Valores root originais preservados e restaurados na fronteira F02.
- Dashboard: métricas primeiro, ícone em bloco 48 px, contorno cinza, espaço e hierarquia do TailAdmin. Dados e gráficos existentes preservados.
- Produtos, cadastro e pedidos: listas, filtros, paginação e campos existentes; sem trocar handlers, contratos ou operações comerciais. Não importar código PRO. Control ainda não migrado.
- Referências consultadas: eCommerce, Billing, Products, Add Product, Invoices, Transactions, Form Elements, Form Layout, Data Tables, Pricing, Integrations, Buttons, Dialogs, Notifications, Pagination, Sign In; código gratuito de layout, sidebar, header, card, button, table, input, dashboard e métricas inspecionado. O inventário integral de rotas e capturas comparativas permanece necessário; não afirmar fidelidade pixel a pixel antes da captura.

## Escopo da aprovação
Primeira implementação real na aplicação (fixtures em homologação), não um template paralelo. Revisão antes de expansão para Control, demais páginas e estados, financeiro e assinatura, considerando os recursos que efetivamente existem na versão vitalícia. Nenhuma migração, API, estoque, permissões, pagamento, personalização ou layout público alterado. Nenhum merge/deploy. Validação pendente no candidato.
