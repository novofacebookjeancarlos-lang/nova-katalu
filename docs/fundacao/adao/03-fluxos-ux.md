# UX proposta — Meu Plano, Contratações e Pagamentos

**Sem editar telas nesta missão.** Todas as ações consultam o backend e exibem o mesmo contrato de acesso, não executam lógica de cobrança no navegador.

## Meu Plano

- Exibir Catálogo/Loja atual, limites contratados e consumo real, data de vencimento, período pago, valor fixado/versão contratada, estado (`ativo`, `cortesia`, `atraso`, `em conciliação`), aviso claro de necessidade de regularização.
- Para seleção personalizada: cotação server-side com número de produtos/fotos/vídeos, versão, total e confirmação. Preço diferente após reload = pedir novo aceite; trial identificado **sem receita**.
- Upgrade acima de uso: após pagamento verificado. Downgrade para menor limite: bloquear se uso ultrapassa limite e, caso elegível, agendar próximo ciclo; não recalcular fatura passada.

## Contratações

- Cards de adicionais por serviço: nome/benefício, preço/ciclo ou 'em preparação', licença ativa, limite e uso, vencimento individual, botão contratar/cancelar individualmente.
- Mostrar passos `selecionado → confirmado → pagamento pendente → conferência → disponível`, com recuperação se fechar a página. A liberação real depende de `evaluateAccess` e RPCs atuais; nunca apenas do clique.
- Para `domain`: R$ 4,99 por mês, observação de que registro do domínio não é incluído, instruções DNS, carência 3 dias e retorno ao endereço padrão se não pagar.
- Recursos não comercializados (`public_sale_enabled=false` ou `monthly_cents=null`) não exibem CTA de cobrança funcional.

## Pagamentos

- Seções separadas de **plano principal**, **mensalidades por adicional** e **serviços avulsos**. Cada fatura possui ID interno, vencimento, valor contratado, estado, referência e opção segura de abrir pagamento Asaas (URL validada).
- Renovar/regularizar: **reutiliza** a cobrança pendente ou atrasada existente; nunca cria segundo PIX só porque usuário clicou novamente.
- Cancelar adicional: confirmação com vigência paga restante; progresso `solicitado → processando → confirmado`. Reembolso/reversão exige política e intervenção conforme fluxo financeiro.
- Exibir estados de erro recuperáveis e `última atualização` sem expor webhook, tokens ou nomes de schema. Não misturar receita Katáluu com recebíveis de Mercado Pago do lojista.

## Contratos de UI a consumir após integração

`getOverview(storeId)` retorna plano/adicionais com `AccessDecision`, cotação atual e faturas; `createQuote(serviceCode,selection)`, `acceptQuote(quoteId,expectedTotalCents,priceVersion)`, `getInvoice(contractId)`, `requestCancel(contractId)`, `requestRegularize(contractId)`. São **use cases propostos**, ainda não endpoints públicos. Todos revalidam Auth, RBAC, tenancy, estados e rate limits no servidor.
