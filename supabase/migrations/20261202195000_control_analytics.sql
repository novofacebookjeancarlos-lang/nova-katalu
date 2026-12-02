create function control_private.store_usage(target uuid default null)
returns table(store_id uuid, products bigint, visible_products bigint, photos bigint, categories bigint)
language sql stable set search_path = '' as $$
  with selected as (
    select id, draft, published from public.stores where target is null or id = target
  ), product_counts as (
    select p.store_id, count(*) total, count(*) filter (where p.visible) visible
    from public.products p join selected s on s.id=p.store_id group by p.store_id
  ), category_counts as (
    select c.store_id, count(*) total from public.categories c join selected s on s.id=c.store_id group by c.store_id
  ), media as (
    select p.store_id, unnest(p.photos) url from public.products p join selected s on s.id=p.store_id
    union all select v.store_id, v.photo from public.variants v join selected s on s.id=v.store_id
    union all select c.store_id, c.photo from public.categories c join selected s on s.id=c.store_id
    union all
    select s.id, image.url from selected s cross join lateral (values (s.draft),(s.published)) theme(doc)
    cross join lateral (
      select theme.doc->>'logo' url union all select theme.doc->>'banner'
      union all select jsonb_array_elements_text(case when jsonb_typeof(theme.doc->'banners')='array' then theme.doc->'banners' else '[]'::jsonb end)
    ) image
  ), photo_counts as (
    select m.store_id, count(distinct m.url) total from media m where btrim(m.url)<>'' group by m.store_id
  )
  select s.id, coalesce(p.total,0), coalesce(p.visible,0), coalesce(m.total,0), coalesce(c.total,0)
  from selected s left join product_counts p on p.store_id=s.id
  left join photo_counts m on m.store_id=s.id left join category_counts c on c.store_id=s.id;
$$;

create function public.control_usage()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_platform_admin() then raise exception 'Acesso administrativo obrigatório' using errcode='42501'; end if;
  return (
    with usage as (select * from control_private.store_usage()),
    listed as (
      select s.slug, coalesce(nullif(s.draft->>'name',''),s.slug) name, u.email, a.products, a.photos, a.categories
      from usage a join public.stores s on s.id=a.store_id join auth.users u on u.id=s.owner_id
    ), owners as (
      select u.id, u.email, count(*) stores, sum(a.products) products, sum(a.photos) photos
      from usage a join public.stores s on s.id=a.store_id join auth.users u on u.id=s.owner_id group by u.id,u.email
    )
    select jsonb_build_object(
      'accounts',(select count(*) from auth.users),
      'clients',(select count(*) from owners),
      'products',(select coalesce(sum(products),0) from usage),
      'photos',(select coalesce(sum(photos),0) from usage),
      'published',(select count(*) from public.stores where published is not null and suspended_at is null),
      'byProducts',(select coalesce(jsonb_agg(to_jsonb(t)),'[]') from (select * from owners order by products desc,id limit 20) t),
      'byPhotos',(select coalesce(jsonb_agg(to_jsonb(t)),'[]') from (select * from owners order by photos desc,id limit 20) t),
      'stores',(select coalesce(jsonb_agg(to_jsonb(t)),'[]') from (select * from listed order by photos desc,slug limit 20) t)
    )
  );
end;
$$;

create function public.control_store_detail(store_slug text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare target uuid;
begin
  if not public.is_platform_admin() then raise exception 'Acesso administrativo obrigatório' using errcode='42501'; end if;
  select s.id into target from public.stores s where s.slug=store_slug;
  if target is null then return null; end if;
  return (
    select jsonb_build_object(
      'id',s.id,'slug',s.slug,'name',coalesce(nullif(s.draft->>'name',''),s.slug),'email',u.email,
      'createdAt',u.created_at,'published',s.published is not null,'suspendedAt',s.suspended_at,
      'step',s.onboarding_step,'mode',s.sales_mode,'usage',to_jsonb(a),
      'subscription',case when b.store_id is not null then jsonb_build_object('status',b.status,'paidUntil',b.paid_until,'monthlyCents',b.monthly_cents,'environment',b.provider_environment) end,
      'charges',(select coalesce(jsonb_agg(to_jsonb(t)),'[]') from (select provider_payment_id,store_id,status,due_on,amount_cents from public.billing_charges where store_id=target order by due_on desc,provider_payment_id limit 50) t),
      'events',(select coalesce(jsonb_agg(to_jsonb(t)),'[]') from (select id,store_id,actor_id,action,reason,occurred_at from public.admin_events where store_id=target order by occurred_at desc,id limit 50) t),
      'products',(select coalesce(jsonb_agg(to_jsonb(t)),'[]') from (select id,name,price_cents,sale_price_cents,visible,cardinality(photos) photos from public.products where store_id=target order by name,id limit 100) t)
    )
    from public.stores s join auth.users u on u.id=s.owner_id
    join control_private.store_usage(target) a on a.store_id=s.id
    left join public.subscriptions b on b.store_id=s.id where s.id=target
  );
end;
$$;

create function public.control_finance(start_on date, end_on date, charge_status text default null, search_slug text default '', page_number integer default 1)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_platform_admin() then raise exception 'Acesso administrativo obrigatório' using errcode='42501'; end if;
  if start_on is null or end_on is null or start_on>end_on or end_on-start_on>366 or page_number not between 1 and 100000 then
    raise exception 'Filtro financeiro inválido' using errcode='22023';
  end if;
  return (
    with period as (
      select c.provider_payment_id,c.store_id,s.slug,c.amount_cents,c.due_on,c.status
      from public.billing_charges c join public.stores s on s.id=c.store_id
      where c.due_on between start_on and end_on
      and (coalesce(search_slug,'')='' or strpos(lower(s.slug),lower(search_slug))>0)
    ), filtered as (
      select * from period where
        charge_status is null or
        (charge_status='late' and (status='late' or (status='pending' and due_on<(now() at time zone 'America/Sao_Paulo')::date))) or
        (charge_status='pending' and status='pending' and due_on>=(now() at time zone 'America/Sao_Paulo')::date) or
        (charge_status not in ('pending','late') and status=charge_status)
    ), page_rows as (
      select * from filtered order by due_on desc,provider_payment_id offset ((page_number-1)*30) limit 30
    )
    select jsonb_build_object(
      'paid',coalesce(sum(amount_cents) filter(where status='paid'),0),
      'pending',coalesce(sum(amount_cents) filter(where status='pending' and due_on>=(now() at time zone 'America/Sao_Paulo')::date),0),
      'late',coalesce(sum(amount_cents) filter(where status='late' or (status='pending' and due_on<(now() at time zone 'America/Sao_Paulo')::date)),0),
      'reversed',coalesce(sum(amount_cents) filter(where status='reversed'),0),
      'total',(select count(*) from filtered),
      'rows',(select coalesce(jsonb_agg(to_jsonb(p) order by p.due_on desc,p.provider_payment_id),'[]') from page_rows p)
    ) from period
  );
end;
$$;

revoke all on function public.control_usage(),public.control_store_detail(text),public.control_finance(date,date,text,text,integer) from public,anon,authenticated;
grant execute on function public.control_usage(),public.control_store_detail(text),public.control_finance(date,date,text,text,integer) to authenticated;
