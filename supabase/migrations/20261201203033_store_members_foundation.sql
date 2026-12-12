-- Base para equipes sem transformar permissões do lojista em acesso global.
-- V1 preserva a regra uma conta proprietária = um catálogo.
create table public.store_members (
  store_id uuid not null references public.stores(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check(role in ('owner','manager','editor','viewer')),
  created_at timestamptz not null default now(),
  primary key (store_id,user_id)
);
create index store_members_user on public.store_members(user_id,store_id);
create unique index store_members_single_owner on public.store_members(store_id) where role='owner';

-- Proprietário e membro veem apenas a própria relação; nenhum lojista
-- pode inserir, promover ou remover papéis diretamente pelo navegador.
alter table public.store_members enable row level security;
create policy store_members_read on public.store_members for select to authenticated
using (user_id=(select auth.uid()) or public.owns_store(store_id));
grant select on public.store_members to authenticated;
grant all on public.store_members to service_role;

create function public.has_store_role(shop uuid, accepted_roles text[])
returns boolean language sql stable security definer set search_path=''
as $$
  select (select auth.uid()) is not null and exists (
    select 1 from public.store_members m
    where m.store_id=shop and m.user_id=(select auth.uid())
      and m.role=any(accepted_roles)
  )
$$;
revoke all on function public.has_store_role(uuid,text[]) from public;
grant execute on function public.has_store_role(uuid,text[]) to authenticated;

-- Backfill e provisionamento atômico de futuros proprietários. SECURITY
-- DEFINER aqui é necessário por não haver INSERT público em store_members.
create function public.provision_store_owner()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
  insert into public.store_members(store_id,user_id,role)
  values(new.id,new.owner_id,'owner');
  return new;
end $$;
revoke all on function public.provision_store_owner() from public;
create trigger provision_store_owner_after_insert
after insert on public.stores
for each row execute function public.provision_store_owner();

insert into public.store_members(store_id,user_id,role)
select s.id,s.owner_id,'owner' from public.stores s
on conflict (store_id,user_id) do nothing;

-- Sem alterar políticas atuais de edição: habilitar papéis de equipe exige
-- revisão por função, com contratos explícitos para cada operação.
