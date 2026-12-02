-- SEG-10/SEG-11: qualquer acesso do Control exige MFA (aal2).
-- A consulta de pertinência só responde sobre a própria identidade; não expõe listagem de admins.
create function public.has_platform_admin_membership()
returns boolean language sql stable security definer set search_path=''
as $$
  select (select auth.uid()) is not null and exists(
    select 1 from public.platform_admins a where a.user_id=(select auth.uid())
  )
$$;
revoke all on function public.has_platform_admin_membership() from public;
grant execute on function public.has_platform_admin_membership() to authenticated;

create or replace function public.is_platform_admin()
returns boolean language sql stable security definer set search_path=''
as $$
  select coalesce((select auth.jwt()->>'aal')='aal2',false)
     and public.has_platform_admin_membership()
$$;
revoke all on function public.is_platform_admin() from public;
grant execute on function public.is_platform_admin() to authenticated;

-- Funções administrativas já delegam a is_platform_admin(); sua autorização
-- passará a exigir aal2 sem reescrever dados ou permissões dos lojistas.
