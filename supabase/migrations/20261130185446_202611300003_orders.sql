create function public.submit_order(shop uuid, request_key uuid, mode text, customer_name text, basket jsonb)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare existing uuid; item record; selected record; sum_cents bigint:=0; snapshot jsonb:='[]';
begin
 if not public.shop_available(shop) then raise exception 'Loja indisponível'; end if;
 if request_key is null or mode not in ('online','whatsapp') or coalesce(length(trim(customer_name)),0) not between 2 and 120
 or coalesce(jsonb_typeof(basket),'null') <> 'array' or jsonb_array_length(basket) not between 1 and 30
 then raise exception 'Pedido inválido'; end if;
 perform pg_advisory_xact_lock(hashtextextended(shop::text||request_key::text,0));
 select id into existing from public.orders where store_id=shop and request_id=request_key;
 if existing is not null then return existing; end if;
 for item in select variant_id,sum(quantity)::bigint as quantity
 from jsonb_to_recordset(basket) as entry(variant_id uuid,quantity integer) group by variant_id order by variant_id
 loop
  select v.id,v.label,v.stock,p.name,coalesce(v.price_cents,p.price_cents) as price into selected
  from public.variants v join public.products p on p.store_id=v.store_id and p.id=v.product_id
  where v.store_id=shop and v.id=item.variant_id and p.visible;
  if not found or item.quantity is null or item.quantity not between 1 and least(99,selected.stock)
  then raise exception 'Verifique os itens e o estoque'; end if;
  sum_cents:=sum_cents+selected.price*item.quantity;
  snapshot:=snapshot||jsonb_build_array(jsonb_build_object('variant',selected.id,'name',selected.name,'label',selected.label,'price_cents',selected.price,'quantity',item.quantity));
 end loop;
 insert into public.orders(store_id,request_id,channel,status,buyer,total_cents,items)
 values(shop,request_key,mode,case when mode='online' then 'pending' else 'requested' end,trim(customer_name),sum_cents,snapshot)
 returning id into existing;
 return existing;
end $$;
revoke all on function public.submit_order(uuid,uuid,text,text,jsonb) from public;
grant execute on function public.submit_order(uuid,uuid,text,text,jsonb) to anon,authenticated;
