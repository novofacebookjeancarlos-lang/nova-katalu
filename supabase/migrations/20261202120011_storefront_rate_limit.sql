-- SEG-08: limite de tentativas públicas sem guardar IP em texto claro.
create table public.storefront_rate_events (
  key_hash text not null check(length(key_hash)=64),
  action text not null check(action in ('quote','checkout')),
  created_at timestamptz not null default now()
);
create index storefront_rate_events_lookup_idx
 on public.storefront_rate_events(key_hash,action,created_at desc);
alter table public.storefront_rate_events enable row level security;
revoke all on public.storefront_rate_events from anon,authenticated;
grant all on public.storefront_rate_events to service_role;

create function public.consume_storefront_rate_limit(
  ip_digest text, operation text
) returns boolean language plpgsql security definer set search_path=''
as $function$
declare amount integer; allowed integer;
begin
  if ip_digest !~ '^[0-9a-f]{64}$' or operation not in ('quote','checkout')
    then raise exception 'Limite inválido'; end if;
  perform pg_advisory_xact_lock(hashtextextended(ip_digest||operation,0));
  allowed := case operation when 'quote' then 30 else 10 end;
  select count(*) into amount from public.storefront_rate_events
    where key_hash=ip_digest and action=operation
      and created_at>now()-interval '10 minutes';
  if amount>=allowed then return false; end if;
  insert into public.storefront_rate_events(key_hash,action)
    values(ip_digest,operation);
  return true;
end $function$;
revoke all on function public.consume_storefront_rate_limit(text,text) from public;
grant execute on function public.consume_storefront_rate_limit(text,text) to service_role;
