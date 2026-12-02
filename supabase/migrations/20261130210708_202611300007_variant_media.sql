alter table public.variants add column photo text,
 add column attributes jsonb not null default '{}' check (jsonb_typeof(attributes)='object');

create or replace function public.save_catalog_product(
 shop uuid, product uuid, category uuid, product_name text, product_description text,
 product_price integer, photo_urls text[], options jsonb
) returns void language plpgsql security definer set search_path=''
as $$
declare option record; existing_store uuid;
begin
 if not public.owns_store(shop) then raise exception 'Loja indisponível'; end if;
 if coalesce(jsonb_typeof(options),'null') <> 'array' or jsonb_array_length(options) not between 1 and 30
 or cardinality(photo_urls)>5
 then raise exception 'Verifique fotos e variações'; end if;
 perform pg_advisory_xact_lock(hashtextextended(product::text,0));
 select store_id into existing_store from public.products where id=product;
 if existing_store is not null and existing_store<>shop then raise exception 'Produto indisponível'; end if;
 insert into public.products(id,store_id,category_id,name,description,price_cents,photos,visible)
 values(product,shop,category,trim(product_name),product_description,product_price,photo_urls,true)
 on conflict(id) do update set category_id=excluded.category_id,name=excluded.name,description=excluded.description,
 price_cents=excluded.price_cents,photos=excluded.photos where products.store_id=shop;
 for option in select * from jsonb_to_recordset(options) as entry(id uuid,label text,stock integer,price_cents integer,photo text,attributes jsonb)
 loop
  insert into public.variants(id,store_id,product_id,label,stock,price_cents,photo,attributes)
  values(coalesce(option.id,gen_random_uuid()),shop,product,trim(option.label),option.stock,option.price_cents,option.photo,coalesce(option.attributes,'{}'))
  on conflict(id) do update set label=excluded.label,stock=excluded.stock,price_cents=excluded.price_cents,photo=excluded.photo,attributes=excluded.attributes
  where variants.store_id=shop and variants.product_id=product;
  if not found then raise exception 'Variação indisponível'; end if;
 end loop;
 delete from public.variants v where v.store_id=shop and v.product_id=product
 and not exists (select 1 from jsonb_array_elements(options) entry where entry->>'id'=v.id::text)
 and not exists (select 1 from jsonb_array_elements(options) entry where entry->>'id' is null);
end $$;

create or replace function public.public_catalog(shop_slug text) returns jsonb
language sql stable security definer set search_path = ''
as $$
 select jsonb_build_object('id',s.id,'slug',s.slug,'theme',s.published,
 'products',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,
 'description',p.description,'price_cents',p.price_cents,'photos',p.photos,
 'variants',coalesce((select jsonb_agg(jsonb_build_object('id',v.id,'label',v.label,'photo',v.photo,'attributes',v.attributes,'stock',v.stock,'price_cents',v.price_cents) order by v.label,v.id)
 from public.variants v where v.store_id=s.id and v.product_id=p.id),'[]'::jsonb)) order by p.name,p.id)
 from public.products p where p.store_id=s.id and p.visible),'[]'::jsonb))
 from public.stores s where s.slug=shop_slug and public.shop_available(s.id)
$$;
