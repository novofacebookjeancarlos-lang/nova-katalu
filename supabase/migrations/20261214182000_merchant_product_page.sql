create function public.merchant_product_page(
  shop uuid, page_offset integer, category uuid, visibility text, sort_by text, phrase text
) returns jsonb
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  term text := lower(coalesce(phrase,''));
begin
  if not coalesce(public.owns_store(shop),false) then
    raise exception 'MERCHANT_PRODUCT_PAGE_ACCESS_DENIED' using errcode = '42501';
  end if;
  if page_offset is null or page_offset < 0 or page_offset > 100000 or length(term) > 250 then
    raise exception 'MERCHANT_PRODUCT_PAGE_INVALID_FILTER' using errcode = '22023';
  end if;
  return (
    with page as materialized (
      select p.id,p.category_id,p.name,p.price_cents,p.sale_price_cents,p.photos,
             p.visible,p.archived_at,p.sku
      from public.products p
      where p.store_id=shop and (category is null or p.category_id=category)
        and case when visibility='archived' then p.archived_at is not null
          else p.archived_at is null and (
            coalesce(visibility,'') not in ('visible','hidden') or p.visible=(visibility='visible')) end
        and (term='' or strpos(lower(p.name),term)>0 or strpos(lower(p.sku),term)>0
          or strpos(lower(p.barcode),term)>0 or exists (
            select 1 from public.variants v where v.store_id=shop and v.product_id=p.id
              and strpos(lower(v.sku),term)>0))
      order by case when sort_by='price' then p.price_cents end,
               case when sort_by is distinct from 'price' then p.name end, p.id
      offset page_offset limit 51
    )
    select coalesce(jsonb_agg(to_jsonb(page)||jsonb_build_object('variants',(
      select coalesce(jsonb_agg(jsonb_build_object('stock',v.stock,'photo',v.photo) order by v.id),'[]'::jsonb)
      from public.variants v where v.store_id=shop and v.product_id=page.id
    )) order by case when sort_by='price' then page.price_cents end,
                case when sort_by is distinct from 'price' then page.name end,page.id),'[]'::jsonb)
    from page
  );
end;
$$;
revoke all on function public.merchant_product_page(uuid,integer,uuid,text,text,text) from public, anon, authenticated, service_role;
grant execute on function public.merchant_product_page(uuid,integer,uuid,text,text,text) to authenticated;
