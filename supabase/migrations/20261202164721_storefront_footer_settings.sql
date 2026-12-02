create or replace function public.normalize_storefront_footer(value jsonb)
returns jsonb language sql immutable set search_path = '' as $$
 select case when jsonb_typeof(value) = 'object' then
 jsonb_strip_nulls(
   coalesce((select jsonb_object_agg(k,left(value->>k,maxlen))
     from (values ('about',5000),('privacy',5000),('returns',5000),('shipping',5000),('measures',5000),('faq',5000),('email',200),('phone',60),('address',500),('hours',500),('document',80),('whatsappMessage',500)) f(k,maxlen)
     where jsonb_typeof(value->k)='string'), '{}'::jsonb)
   || jsonb_build_object(
    'style',case when value->>'style' in ('auto','light','dark') then value->>'style' end,
    'floatingWhatsapp',case when jsonb_typeof(value->'floatingWhatsapp')='boolean' then value->'floatingWhatsapp' end,
    'showSecurity',case when jsonb_typeof(value->'showSecurity')='boolean' then value->'showSecurity' end,
    'social',case when jsonb_typeof(value->'social')='object' then
      coalesce((select jsonb_object_agg(k,left(value->'social'->>k,500))
        from unnest(array['instagram','facebook','youtube','tiktok']) as k
        where jsonb_typeof(value->'social'->k)='string' and value->'social'->>k ~ '^https?://'), '{}'::jsonb) end,
    'payments',case when jsonb_typeof(value->'payments')='array' then
      (select coalesce(jsonb_agg(k order by k),'[]'::jsonb) from (select distinct k
       from jsonb_array_elements_text(value->'payments') as k
       where k in ('pix','visa','mastercard','amex','diners','elo','hipercard','hiper','discover','bradesco','santander')) accepted) end
   )
 ) end
$$;

do $migration$
declare
  definition text;
  needle text := '''settings'', jsonb_build_object(';
begin
  definition := pg_get_functiondef('public.normalize_storefront_theme(jsonb,text)'::regprocedure);
  if position('public.normalize_storefront_footer' in definition) = 0 then
    if position(needle in definition) = 0 then raise exception 'Storefront normalization changed; review before applying footer migration'; end if;
    execute replace(definition, needle, needle || E'\n   ''footer'', public.normalize_storefront_footer(value#>''{settings,footer}''),');
  end if;
end
$migration$;
