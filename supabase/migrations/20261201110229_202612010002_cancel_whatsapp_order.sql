create function public.cancel_whatsapp_order(shop uuid, order_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  selected public.orders%rowtype;
  item record;
begin
  if not public.owns_store(shop) then raise exception 'Loja indisponível'; end if;
  select * into selected from public.orders
  where id = order_id and store_id = shop for update;

  if not found or selected.channel <> 'whatsapp' then raise exception 'Pedido indisponível para cancelamento'; end if;
  if selected.status = 'canceled' then return; end if;
  if selected.status <> 'requested' then raise exception 'Pedido indisponível para cancelamento'; end if;

  if selected.confirmed_at is not null then
    for item in
      select * from jsonb_to_recordset(selected.items) as line(variant uuid, quantity integer)
      order by variant
    loop
      perform public.adjust_catalog_stock(shop, item.variant, item.quantity, 'Cancelamento ' || order_id::text);
    end loop;
  end if;

  update public.orders set status = 'canceled' where id = order_id and store_id = shop;
end
$$;
revoke all on function public.cancel_whatsapp_order(uuid,uuid) from public;
grant execute on function public.cancel_whatsapp_order(uuid,uuid) to authenticated;
