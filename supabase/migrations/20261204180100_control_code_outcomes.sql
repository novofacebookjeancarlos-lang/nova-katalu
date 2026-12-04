-- SEG-08 and SEG-11: count additional-code refusals and rate limits without storing codes or identities.
alter table control_private.operation_outcomes drop constraint operation_outcomes_operation_check;
alter table control_private.operation_outcomes add constraint operation_outcomes_operation_check
 check(operation in ('catalog_order','storefront_checkout','shipping_quote','asaas_webhook','mercadopago_webhook','control_code'));

create or replace function public.unlock_control_code(p_code text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  sid uuid := nullif(auth.jwt()->>'session_id', '')::uuid;
  tick timestamptz := statement_timestamp();
  tries integer;
  stored_hash text;
begin
  if actor is null or sid is null or p_code is null
     or octet_length(p_code) not between 1 and 72
     or not public.has_platform_admin_membership()
     or not exists(select 1 from auth.sessions s where s.id = sid and s.user_id = actor)
  then return false; end if;

  select code_hash into stored_hash from control_private.code_config where singleton for share;
  if stored_hash is null then return false; end if;

  insert into control_private.code_attempts as a values (actor, tick, 1)
  on conflict (user_id) do update set
    attempts = case when a.window_start <= tick - interval '15 minutes' then 1 else a.attempts + 1 end,
    window_start = case when a.window_start <= tick - interval '15 minutes' then tick else a.window_start end
  where a.window_start <= tick - interval '15 minutes' or a.attempts < 5
  returning attempts into tries;
  if tries is null then
    perform public.record_control_outcome('control_code','limited');
    return false;
  end if;
  if extensions.crypt(p_code, stored_hash) is distinct from stored_hash then
    perform public.record_control_outcome('control_code','rejected');
    return false;
  end if;

  insert into control_private.code_sessions values (sid, tick + interval '4 hours')
  on conflict (session_id) do update set expires_at = excluded.expires_at;
  delete from control_private.code_attempts where user_id = actor;
  return true;
end;
$$;
revoke all on function public.unlock_control_code(text) from public, anon, authenticated;
grant execute on function public.unlock_control_code(text) to authenticated;
