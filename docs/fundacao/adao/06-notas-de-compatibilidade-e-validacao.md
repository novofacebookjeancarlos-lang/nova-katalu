# Missão 02 — Compatibilidade, diferenças e evidência de testes

## Decisões técnicas desta rodada

1. `evaluateAccess` exige ambiente + conta do provedor, valida contrato, cobertura e medidor isolados por escopo.
2. Contratos cancelados com cobertura já paga não perdem o acesso só porque a renovação foi desligada; históricos sem vigência não causam falsos erros de duplicidade. Dois contratos com cobertura simultânea geram erro de conciliação (não escolha arbitrária).
3. O status do contrato, estado monetário, impedimento administrativo, inadimplência e fim de renovação são independentes. Pagamento pendente não autoriza acesso.
4. `[startOn,endExclusive)` é a convenção interna; `paid_until` ainda é inclusivo no DB e convertido por `dayAfter` (inclusive fevereiro e ano bissexto).
5. Quota ausente ≠ ilimitado. `unlimited` é explícito. Criação, atualização que aumente uso e consumo precisam de medidor presente e quantidade solicitada; leitura/exclusão não consomem quota.
6. `CommercialUsagePort` define a **garantia SQL futura**, não há promessa de transação real no TypeScript.
7. O fluxo de quote no servidor só confia em `loadQuoteById` com `integrityVerified`; data de validade, actor, store, ambiente, conta, preço, limites, oferta e versão são conferidos. Após primeiro aceite, replays idempotentes preservam preço aceito.
8. `assessChange` programa upgrades e downgrades novos para o próximo ciclo; não altera `paid-upgrade.server.ts` legado. Sem cobrança proporcional.
9. `confirmedCashCents` e `contractedMrrCents` não são funções de reconhecimento contábil e não usam `AccessDecision`.
10. As 12 fixtures de futuros serviços não habilitam venda, conectores, onboarding, segredo ou cobrança.

## Riscos e limitações

- Banco vivo ainda possui `subscriptions_legacy_store_unique`, índice que obstrui uma assinatura por adicional numa mesma loja; bloquear oferta real até migração com Roberto.
- `CommercialReadPort` é especificação, não adaptador Supabase real; a decisão SQL atual continua autoritativa durante migração.
- `CommercialFinancePort` é especificação, não adaptador Asaas real; não houve pagamento, alteração de variáveis ou webhook.
- Os testes de concorrência foram feitos com adaptador simulado serializado. Falta ensaio de duas sessões/transações no PostgreSQL com `SELECT ... FOR UPDATE` e UNIQUE.
- Sem clone completo do repositório (acesso GitHub via conector e terminal sem DNS externo), a suíte total, `npm run check`, `npm test` e `npm run build` do **repositório inteiro** não podem ser atestados. Ver comandos isolados e respectivos logs antes de liberação.
- A implementação nova não altera políticas existentes em produção nem executa migrações.

## Procedimento de validação do coordenador

Após checkout da branch no ambiente com clone completo: `npm ci`, `npm run check`, `npm test`, `npm run build`. Registrar SHA, versões Node/TS, retorno e logs. Conferir `node --experimental-strip-types --test tests/commercial-core.test.mjs` em Node 22+; em runtime de Worker, rodar também testes da UI e de compatibilidade RPC. Executar concorrência em banco de CI **descartável** quando o SQL proposto for implementado e aprovado.

## Alerta de segurança do mapeamento

Não presumir que um `ProviderScope` ou `authorized:true` vindo do navegador é confiável: o servidor precisa derivá-lo de sessão verificada, ambiente confiável e conta Asaas, e a persistência deve aplicar RLS/grants e checagens de tenant. A checagem pura não substitui essa fronteira.

## Execução realizada em 04/12/2026 — evidência local, escopo isolado

Foram executados **efetivamente** os três comandos em um pacote de validação isolado contendo apenas os fontes da Missão 02. Para evitar confusão, `package.json` e `.isolated-verification/` foram criados **somente no workspace local de testes**, não incluídos no commit GitHub. Ambiente: Node `v22.16.0`, TypeScript `5.8.3` global, sem rede externa no terminal.

| Comando isolado | Resultado real | Instrumento |
|---|---|---|
| `npm run check` | **exit 0** | `tsc --noEmit`, `strict`, `noUncheckedIndexedAccess` sobre `commercial-core/*.ts` |
| `npm test` | **exit 0: 75/75 passaram** | `node --experimental-strip-types --test tests/*.test.mjs` (somente suíte comercial) |
| `npm run build` | **exit 0** | `tsc` com `rewriteRelativeImportExtensions` gerando JS do domínio; **não** Vite/Nitro/Workers |

Os logs foram gerados como `adao_m02_check.log`, `adao_m02_test.log`, `adao_m02_build.log` no workspace de execução. Esses resultados **não significam** que `npm run check`, `npm test` e `npm run build` do projeto **inteiro** passaram; sem checkout integral e dependências instaladas eles não foram executados. O CI de GitHub não foi disparado porque os workflows existentes dependem de `main`, PR ou acionamento manual; alterar workflows da Eva foi expressamente proibido. Nenhuma chave/credencial de produção foi utilizada.

**Revisão adicional de segurança:** `AccessDecision` também identifica loja, conta/ambiente, serviço, recurso e ação. A reserva compara esses identificadores com o contexto autenticado para impedir trocar `domains` por outro recurso ou reutilizar uma decisão de outro tenant. `makeContractIntent()` rejeita runtime snapshots desserializados do navegador, exigindo quote produzida/validada nesta instância do servidor. Isso não substitui a verificação de persistência e Auth do caso de uso.
