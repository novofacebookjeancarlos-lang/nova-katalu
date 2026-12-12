create schema if not exists control_private;
revoke all on schema control_private from public, anon, authenticated;

create table control_private.code_config (
  singleton boolean primary key default true check(singleton),
  code_hash text not null
);
create table control_private.code_attempts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  window_start timestamptz not null,
  attempts integer not null
);
create table control_private.code_sessions (
  session_id uuid primary key references auth.sessions(id) on delete cascade,
  expires_at timestamptz not null
);
revoke all on all tables in schema control_private from public, anon, authenticated;

create function public.unlock_control_code(p_code text)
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
  if tries is null then return false; end if;
  if extensions.crypt(p_code, stored_hash) is distinct from stored_hash then return false; end if;

  insert into control_private.code_sessions values (sid, tick + interval '4 hours')
  on conflict (session_id) do update set expires_at = excluded.expires_at;
  delete from control_private.code_attempts where user_id = actor;
  return true;
end;
$$;
revoke all on function public.unlock_control_code(text) from public, anon, authenticated;
grant execute on function public.unlock_control_code(text) to authenticated;

create or replace function public.is_platform_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select public.has_platform_admin_membership() and (
    coalesce((select auth.jwt()->>'aal') = 'aal2', false)
    or exists (
      select 1 from control_private.code_sessions c
      join auth.sessions s on s.id = c.session_id
      where c.session_id = (select nullif(auth.jwt()->>'session_id','')::uuid)
        and s.user_id = (select auth.uid())
        and c.expires_at > statement_timestamp()
    )
  )
$$;
