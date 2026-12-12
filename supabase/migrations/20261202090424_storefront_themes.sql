create function public.normalize_storefront_layout_options(value jsonb)
returns jsonb language sql immutable set search_path = '' as $$
 select coalesce(jsonb_object_agg(id, jsonb_strip_nulls(jsonb_build_object(
    'columns', case when value->id->>'columns' ~ '^[2-6]$' then (value->id->>'columns')::int end,
    'showRelated', value->id->'showRelated' is distinct from 'false'::jsonb,
    'sections', case when jsonb_typeof(value->id->'sections') = 'array' then
      (select coalesce(jsonb_agg(name order by first_position), '[]'::jsonb)
       from (select name,min(pos) as first_position
         from jsonb_array_elements_text(value->id->'sections') with ordinality as items(name,pos)
         where name in ('banner','categories','products') group by name) distinct_sections)
    end
 ))), '{}'::jsonb)
 from unnest(array['geral','colecoes','fitness','sneakers','rituais']) as id
 where jsonb_typeof(value->id) = 'object'
$$;

create function public.normalize_storefront_theme(value jsonb, mode text)
returns jsonb language sql immutable set search_path = '' as $$
 select jsonb_strip_nulls(jsonb_build_object(
  'schemaVersion', 1,
  'layoutId', case when value->>'layoutId' in ('geral','colecoes','fitness','sneakers','rituais')
    then value->>'layoutId' else 'geral' end,
  'name', left(value->>'name',120), 'segment', left(value->>'segment',180), 'headline', left(value->>'headline',100),
  'logo', case when value->>'logo' ~ '^https?://' then value->>'logo' end,
  'banner', case when value->>'banner' ~ '^https?://' then value->>'banner' end,
  'accent', case when value->>'accent' ~ '^#[[:xdigit:]]{6}$' then value->>'accent' end,
  'font', case when value->>'font' in ('moderno','editorial','classico') then value->>'font' end,
  'radius', case when value->>'radius' in ('sm','md','lg') then value->>'radius' end,
  'buttonStyle', case when value->>'buttonStyle' in ('solid','outline') then value->>'buttonStyle' end,
  'whatsapp', left(value->>'whatsapp',40),
  'settingsByLayout', public.normalize_storefront_layout_options(value->'settingsByLayout'),
  'settings', jsonb_build_object(
   'purchaseMode', case when mode = 'storefront' then 'both'
    when value#>>'{settings,purchaseMode}' in ('whatsapp','both','bag','browse') then value#>>'{settings,purchaseMode}' else 'both' end,
   'showPrice', case when mode = 'storefront' then true else value#>'{settings,showPrice}' is distinct from 'false'::jsonb end,
   'showSearch', value#>'{settings,showSearch}' is distinct from 'false'::jsonb,
   'showCategories', value#>'{settings,showCategories}' is distinct from 'false'::jsonb,
   'showSoldOut', value#>'{settings,showSoldOut}' is distinct from 'false'::jsonb,
   'showPromotion', value#>'{settings,showPromotion}' is distinct from 'false'::jsonb,
   'announcement', left(value#>>'{settings,announcement}',100),
   'addLabel', left(value#>>'{settings,addLabel}',40)
  )
 ))
$$;

create function public.normalize_storefront_columns()
returns trigger language plpgsql set search_path = '' as $$
begin
 new.draft := public.normalize_storefront_theme(new.draft, new.sales_mode);
 if new.published is not null then
   new.published := public.normalize_storefront_theme(new.published, new.sales_mode);
 end if;
 return new;
end;
$$;

create trigger stores_normalize_storefront
before insert or update of draft,published,sales_mode on public.stores
for each row execute function public.normalize_storefront_columns();

update public.stores set draft=draft, published=published;

create or replace function public.public_catalog(shop_slug text) returns jsonb
language sql stable security definer set search_path = ''
as $$
 select jsonb_build_object('id',s.id,'slug',s.slug,'sales_mode',s.sales_mode,'theme',cfg.theme,
 'products',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,
 'category',c.name,'description',p.description,'photos',p.photos,
 'variants',coalesce((select jsonb_agg(jsonb_build_object('id',v.id,'label',v.label,'photo',v.photo,'attributes',v.attributes,'stock',v.stock)
   || case when flags.show_price then jsonb_build_object('price_cents',v.price_cents) else '{}'::jsonb end order by v.label,v.id)
 from public.variants v where v.store_id=s.id and v.product_id=p.id),'[]'::jsonb))
   || case when flags.show_price then jsonb_build_object('price_cents',p.price_cents,'sale_price_cents',p.sale_price_cents) else '{}'::jsonb end order by p.name,p.id)
 from public.products p left join public.categories c on c.store_id=p.store_id and c.id=p.category_id
 where p.store_id=s.id and p.visible),'[]'::jsonb))
 from public.stores s
 cross join lateral (select public.normalize_storefront_theme(s.published,s.sales_mode) as theme) cfg
 cross join lateral (select cfg.theme#>'{settings,showPrice}' = 'true'::jsonb as show_price) flags
 where s.slug=shop_slug and public.shop_available(s.id)
$$;

alter function public.submit_order(uuid,uuid,text,text,jsonb) rename to submit_catalog_order_internal;
revoke all on function public.submit_catalog_order_internal(uuid,uuid,text,text,jsonb) from public, anon, authenticated;

create function public.submit_order(shop uuid, request_key uuid, mode text, customer_name text, basket jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
begin
 if not exists (
   select 1 from public.stores s where s.id=shop and s.sales_mode='catalog'
    and public.normalize_storefront_theme(s.published,s.sales_mode)#>>'{settings,purchaseMode}' in ('bag','both')
 ) then raise exception 'Sacola indisponível'; end if;
 return public.submit_catalog_order_internal(shop,request_key,mode,customer_name,basket);
end
$$;

revoke all on function public.submit_order(uuid,uuid,text,text,jsonb) from public;
grant execute on function public.submit_order(uuid,uuid,text,text,jsonb) to anon, authenticated;

create function public.catalog_order_message(shop uuid, order_id uuid, request_key uuid)
returns text language sql stable security definer set search_path = '' as $$
 select 'Olá! Meu pedido é ' || o.id::text || E'.\n' ||
   (select string_agg((item->>'quantity') || ' × ' || (item->>'name') ||
      case when item->>'label' <> 'Padrão' then ' (' || (item->>'label') || ')' else '' end, E'\n')
    from jsonb_array_elements(o.items) item)
 from public.orders o
 where o.store_id=shop and o.id=order_id and o.request_id=request_key and o.channel='whatsapp'
$$;
revoke all on function public.catalog_order_message(uuid,uuid,uuid) from public;
grant execute on function public.catalog_order_message(uuid,uuid,uuid) to anon, authenticated;
