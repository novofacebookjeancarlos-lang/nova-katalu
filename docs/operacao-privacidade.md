# Privacidade e documentos comerciais da Katáluu

## Cancelamento assistido

- Monitorar a caixa de suporte e registrar data e hora do recebimento. Responder com confirmação e data de encerramento após identificar conta, loja e assinatura.
- Conferir recorrência e cobranças no Asaas. Durante a cortesia, cancelar a primeira cobrança programada se o pedido foi recebido antes do vencimento. Em período pago, impedir a renovação e manter a vigência já quitada. Conferir cobranças abertas para evitar débito posterior incompatível com o pedido.
- Em arrependimento aplicável ou cobrança indevida, registrar o estorno e confirmar ao cliente. A solicitação por e-mail abre atendimento, sem cancelar automaticamente no Asaas.
- Quando houver pedido de cópia ou exclusão, tratar pelo processo de direitos e manter o registro mínimo necessário.

## Antes da publicação

- Preencher e conferir identificação comercial e e-mails públicos. Definir o responsável por monitorar os dois canais.
- Aprovar as condições de cancelamento, arrependimento, reembolso, encerramento e destino dos dados. Conferir com o fluxo real do Asaas, da cortesia ao primeiro vencimento. Fechar a revisão comercial dos Termos antes de ativar o aceite.
- Confirmar nos contratos de fornecedores as regiões de tratamento, subprocessadores, bases legais e mecanismos de transferência internacional aplicáveis. Incorporar os resultados à política.
- Aplicar e testar a migração de aceite, versionar o texto aprovado em Git e só então publicar com o aceite ativo. A variável `NOVA_KATALU_COMMERCIAL_TERMS` controla a ativação. Os aceites da tela de cadastro são registrados no banco quando a conta é criada. O registro contém identificador, versão e data do servidor, e é removido junto à conta. Avaliar a retenção de comprovantes no encerramento antes da ativação. Contas existentes não recebem aceite retroativo.
- Validar os destinatários com uma solicitação de teste e verificar se landing, login, cadastro e checkout chegam às páginas corretas nos domínios de produção.
- Conferir o tráfego de rede e o armazenamento em sessão limpa, com bloqueio de extensões, nos domínios de marketing, app, checkout, Control e em uma vitrine. A inspeção do código não encontrou tags de publicidade ou analytics de terceiros. Conferir injeções do Cloudflare e do ambiente. Registrar nome, fornecedor, duração e finalidade de cada item.
- Se houver tags opcionais sujeitas a consentimento, manter o carregamento desligado por padrão, oferecer aceitar, rejeitar e configurar com destaque equivalente, e manter atalho de preferências. Testar ausência de tráfego antes do aceite e após recusa ou revogação. Sem tags opcionais, publicar a política de cookies sem apresentar aceite para finalidades que a plataforma não usa.

## Inventário inicial

| Fluxo | Dados e finalidade | Destinos a conferir |
|---|---|---|
| Conta e autenticação | Nome, e-mail, sessão, verificação e segurança | Supabase, Turnstile e entrega de e-mail |
| Cobrança | Nome, CPF/CNPJ, e-mail, plano, vencimentos e pagamento | Supabase, Asaas e avisos transacionais |
| Vitrines e pedidos | Conteúdo público, contato, itens, pagamento e entrega conforme modalidade | Supabase, Cloudflare/R2, WhatsApp e, se ativos, Mercado Pago e Melhor Envio |
| IA | Instruções e arquivos selecionados pelo lojista, saldo e consumo | Infraestrutura da plataforma e OpenAI quando ativo |
| Atendimento e direitos | Identificação proporcional, protocolo, resultado e datas | Caixa monitorada e registro restrito do atendimento |

Classificar a Katáluu como controladora da operação da conta e da assinatura. Registrar as operações em que atua seguindo instruções do lojista. Definir, por categoria, começo e fim da retenção, destino em backups, exceções legais e responsável pela execução. Rever a necessidade de coletar CPF já na adesão à cortesia.

## Atendimento e incidentes

1. Confirmar o recebimento, criar protocolo interno, classificar a solicitação e identificar o responsável. Verificar identidade proporcionalmente, sem coletar senha ou código.
2. Consultar os registros pertinentes e responder pelo canal verificado. Aplicar os prazos conforme o direito, incluindo o regime aplicável à confirmação ou acesso. Registrar decisão, data e fundamento, inclusive quando houver retenção obrigatória.
3. Em incidente, conter o acesso, preservar evidências e avaliar dados atingidos, titulares e risco relevante. Quando houver dever de comunicação, seguir a Resolução CD/ANPD nº 15/2024 e registrar a decisão e os prazos. Verificar o enquadramento para eventual dispensa de encarregado e manter canal disponível.

- [Lei Geral de Proteção de Dados](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm)
- [Decreto do comércio eletrônico](https://www.planalto.gov.br/ccivil_03/_ato2011-2014/2013/decreto/d7962.htm)
- [Guia de cookies da ANPD](https://www.gov.br/anpd/pt-br/centrais-de-conteudo/materiais-educativos-e-publicacoes/guia-orientativo-cookies-e-protecao-de-dados-pessoais.pdf)
- [Comunicação de incidentes à ANPD](https://www.gov.br/anpd/pt-br/canais_atendimento/agente-de-tratamento/comunicado-de-incidente-de-seguranca-cis)
