create table public.bling_oauth_backoff (
  singleton boolean primary key default true check (singleton),
  retry_at timestamptz not null
);
alter table public.bling_oauth_backoff enable row level security;
revoke all on public.bling_oauth_backoff from public,anon,authenticated;
grant select,insert,update on public.bling_oauth_backoff to service_role;

create function public.bling_extend_oauth_backoff(retry_after timestamptz)
returns void language sql security invoker set search_path='' as $$
  insert into public.bling_oauth_backoff(singleton,retry_at) values(true,retry_after)
  on conflict(singleton) do update set retry_at=greatest(bling_oauth_backoff.retry_at,excluded.retry_at);
$$;
revoke all on function public.bling_extend_oauth_backoff(timestamptz) from public,anon,authenticated;
grant execute on function public.bling_extend_oauth_backoff(timestamptz) to service_role;

do $$ begin
  perform public.bling_extend_oauth_backoff(now()-interval '1 second');
  perform public.bling_extend_oauth_backoff(now()-interval '2 seconds');
  if (select retry_at from public.bling_oauth_backoff where singleton) <> now()-interval '1 second' then
    raise exception 'Bling backoff must never shorten';
  end if;
end $$;
