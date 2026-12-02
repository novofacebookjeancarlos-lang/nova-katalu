create table public.catalog_imports (
  store_id uuid not null references public.stores(id),
  digest text not null check (digest ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  primary key (store_id, digest)
);
alter table public.catalog_imports enable row level security;
create policy catalog_imports_read on public.catalog_imports for select to authenticated using (public.owns_store(store_id));
create policy catalog_imports_create on public.catalog_imports for insert to authenticated with check (public.owns_store(store_id));
grant select, insert on public.catalog_imports to authenticated;

create function public.import_catalog_backup(shop uuid, backup_digest text, category_names text[], products jsonb)
returns boolean language plpgsql security invoker set search_path = ''
as $$
declare
  item record;
  category_name text;
  category_id uuid;
  product_id uuid;
  identified_variants jsonb;
begin
  if not public.owns_store(shop) then raise exception 'Loja indisponível'; end if;
  if coalesce(jsonb_typeof(products), '') <> 'array'
    or jsonb_array_length(products) not between 1 and 100
    or coalesce(cardinality(category_names), 0) > 100 then
    raise exception 'O backup deve conter até 100 produtos e categorias';
  end if;

  insert into public.catalog_imports(store_id, digest) values (shop, backup_digest)
  on conflict do nothing;
  if not found then return false; end if;

  foreach category_name in array coalesce(category_names, array[]::text[]) loop
    insert into public.categories(store_id, name) values (shop, trim(category_name))
    on conflict (store_id, name) do nothing;
  end loop;

  for item in select * from jsonb_to_recordset(products)
    as product(name text, category text, description text, price_cents integer, photos text[],
      variants jsonb, sku text, barcode text, visible boolean)
  loop
    select id into category_id from public.categories
    where store_id = shop and name = item.category;
    if item.category is not null and category_id is null then raise exception 'Categoria indisponível'; end if;

    product_id := gen_random_uuid();
    select jsonb_agg(value || jsonb_build_object('id',gen_random_uuid())) into identified_variants
    from jsonb_array_elements(item.variants);

    perform public.save_catalog_product_details(shop, product_id, category_id, item.name,
      item.description, item.price_cents, item.photos, identified_variants, item.sku, item.barcode);
    if not coalesce(item.visible, false) then
      update public.products set visible = false where store_id = shop and id = product_id;
    end if;
  end loop;

  return true;
end
$$;
revoke all on function public.import_catalog_backup(uuid,text,text[],jsonb) from public;
grant execute on function public.import_catalog_backup(uuid,text,text[],jsonb) to authenticated;
