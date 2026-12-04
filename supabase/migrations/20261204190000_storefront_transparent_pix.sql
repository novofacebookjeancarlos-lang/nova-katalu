-- F7 / PAG-02 / SEG-04. Exclusive payment mode per order; no public grants.
set local lock_timeout = '5s';
alter table public.storefront_payment_attempts
  add column payment_mode text not null default 'pro' check (payment_mode in ('pro','pix','card')),
  add column pix_payment_id text unique,
  add column pix_display jsonb,
  add column card_payment_id text unique,
  add constraint storefront_attempt_mode_check check (
    (payment_mode='pro' and pix_payment_id is null and pix_display is null and card_payment_id is null)
    or (payment_mode='pix' and preference_id is null and checkout_url is null
        and card_payment_id is null and ((pix_payment_id is null)=(pix_display is null)))
    or (payment_mode='card' and preference_id is null and checkout_url is null and pix_payment_id is null and pix_display is null)
  );

-- Lock order and variants, then extend only a still-valid reservation.
-- MP requires at least 30 minutes of Pix validity. Reserve 40 minutes for a 35-minute QR.
create function public.claim_storefront_pix(shop uuid, order_ref uuid, mode text default 'pix')
returns boolean language plpgsql security invoker set search_path=''
as $$
declare expected_count integer; held_count integer;
begin
  if mode not in ('pix','card') or mode is null then return false; end if;
  select jsonb_array_length(items) into expected_count from public.orders
    where id=order_ref and store_id=shop and channel='online' and payment_status='pending' for update;
  if not found or expected_count<1 then return false; end if;
  perform v.id from public.variants v join public.storefront_stock_reservations r
    on r.variant_id=v.id and r.store_id=v.store_id
    where r.order_id=order_ref and r.store_id=shop order by v.id for update of v;
  select count(*) into held_count from public.storefront_stock_reservations
    where order_id=order_ref and store_id=shop and held_until>now()
    and consumed_at is null and released_at is null;
  if held_count<>expected_count then return false; end if;
  update public.storefront_payment_attempts set creation_started_at=now()
    where order_id=order_ref and store_id=shop and payment_mode=mode
      and creation_started_at is null;
  if not found then return false; end if;
  update public.storefront_stock_reservations set held_until=greatest(held_until,now()+interval '40 minutes')
    where order_id=order_ref and store_id=shop and consumed_at is null and released_at is null;
  return true;
end $$;
revoke all on function public.claim_storefront_pix(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.claim_storefront_pix(uuid,uuid,text) to service_role;

alter table public.commerce_connections add column provider_public_key text check(provider_public_key is null or (provider='mercadopago' and provider_public_key ~ '^(APP_USR|TEST)-[A-Za-z0-9-]{10,150}$'));
create function public.katalu_transparent_release_marker() returns text language sql stable security invoker set search_path='' as $$ select 'transparent-20261204190000'::text $$;
revoke all on function public.katalu_transparent_release_marker() from public;
grant execute on function public.katalu_transparent_release_marker() to anon,authenticated,service_role;
