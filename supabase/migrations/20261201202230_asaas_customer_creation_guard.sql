-- Impede que duas requisições tentem criar o mesmo pagador no Asaas.
-- Em falha de rede, uma reivindicação não é liberada sem conciliação,
-- evitando cadastros duplicados após resposta incerta.
alter table public.subscriptions
  add column customer_creating_since timestamptz;

comment on column public.subscriptions.customer_creating_since is
  'Reserva de criação do pagador Asaas; após resposta incerta requer recuperação por externalReference.';

-- O campo de referência de cliente é propriedade do backend, já protegido
-- contra escrita do lojista pelas políticas e privilégios existentes.
