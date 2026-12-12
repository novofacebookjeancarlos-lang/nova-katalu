# Revisão da transição protegida — 05/12/2026
Evidência: run 47523916664, job 145686046298, artifact 15934031588. Diff integral dos dumps protegidos: somente o bloco de trigger abaixo foi removido; nenhuma outra linha mudou.

```sql
CREATE TRIGGER ai_trial_on_signup AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION ai_private.grant_trial_on_signup();
```

Definição histórica em 20261203190000_ai_one_time_trial.sql:
```sql
create function ai_private.grant_trial_on_signup() returns trigger
 language plpgsql security definer set search_path='' as $$
begin
 insert into public.ai_trial_grants(owner_id) values(new.id) on conflict(owner_id) do nothing;
 return new;
end $$;
revoke all on function ai_private.grant_trial_on_signup() from public,anon,authenticated,service_role;
```

Origem: Roberto ai-finance.candidate.sql, blob original be9767a68bd32c85982040b675c86f37d8d67483, atual 62b5f139c5384ebaa75cac7a8e7a44ebc90044c0. A proposta retira o trigger de grant gratuito e de reserva gratuita, zera configuração semanal, substitui ai_trial_remaining por SELECT 0 e usa carteira paga. A cortesia comercial de 30 dias não é crédito de IA e não foi removida.

Decisão: substituição necessária. O gate exige exatamente uma ocorrência do bloco histórico e compara todos os bytes restantes com o dump posterior; qualquer outra diferença falha. O caminho de preview antigo continua com cmp integral. O teste transacional de cadastro verifica ausência de grant, trigger legal vigente, saldo gratuito zero e ACL da função aposentada. O fixture é revertido. Nenhuma escrita oficial. CI ainda precisa comprovar a revisão.
