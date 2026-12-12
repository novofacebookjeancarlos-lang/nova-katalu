-- Synthetic PostgreSQL 17 fixture for canonical PR #171; extracted only canonical function DDL; no production data.
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE TABLE public.stores (id uuid PRIMARY KEY,sales_mode text NOT NULL,draft jsonb NOT NULL,published jsonb,draft_revision bigint NOT NULL DEFAULT 0);
CREATE OR REPLACE FUNCTION public.normalize_storefront_footer(value jsonb)
 RETURNS jsonb
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
 select case when jsonb_typeof(value) = 'object' then
 jsonb_strip_nulls(
   coalesce((select jsonb_object_agg(k,left(value->>k,maxlen))
     from (values ('about',5000),('privacy',5000),('returns',5000),('shipping',5000),('measures',5000),('faq',5000),('email',200),('phone',60),('address',500),('hours',500),('document',80),('whatsappMessage',500)) f(k,maxlen)
     where jsonb_typeof(value->k)='string'), '{}'::jsonb)
   || jsonb_build_object(
    'chargeDelivery',case when jsonb_typeof(value->'chargeDelivery')='boolean' then value->'chargeDelivery' end,
    'deliveryFeeCents',case when jsonb_typeof(value->'deliveryFeeCents')='number' and value->>'deliveryFeeCents' ~ '^[0-9]{1,8}$' then value->'deliveryFeeCents' end,
    'cashPayment',case when jsonb_typeof(value->'cashPayment')='boolean' then value->'cashPayment' end,
    'delivery',case when jsonb_typeof(value->'delivery')='boolean' then value->'delivery' end,
    'pickup',case when jsonb_typeof(value->'pickup')='boolean' then value->'pickup' end,
    'pickupAddress',case when jsonb_typeof(value->'pickupAddress')='string' then left(value->>'pickupAddress',500) end,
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
$function$
;

CREATE OR REPLACE FUNCTION public.normalize_storefront_layout_options(value jsonb)
 RETURNS jsonb
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
 select coalesce(jsonb_object_agg(id, jsonb_strip_nulls(jsonb_build_object(
    'columns', case when value->id->>'columns' ~ '^[1-6]$' then least(5,(value->id->>'columns')::int) end,
    'showRelated', value->id->'showRelated' is distinct from 'false'::jsonb,
    'sections', case when jsonb_typeof(value->id->'sections') = 'array' then
      (select coalesce(jsonb_agg(name order by first_position), '[]'::jsonb)
       from (select name,min(pos) as first_position
         from jsonb_array_elements_text(value->id->'sections') with ordinality as items(name,pos)
         where name in ('banner','categories','products') group by name) distinct_sections)
    end
 ))), '{}'::jsonb)
 from unnest(array['geral','colecoes','fitness','sneakers','rituais','classico']) as id
 where jsonb_typeof(value->id) = 'object'
$function$
;

CREATE OR REPLACE FUNCTION public.normalize_storefront_theme(value jsonb, mode text)
 RETURNS jsonb
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
 select jsonb_strip_nulls(jsonb_build_object(
  'schemaVersion', 1,
    'palette', (
      select jsonb_object_agg(color_key, lower(value #>> array['palette', color_key]))
      from unnest(array['background','surface','text','primary','promotion']) as keys(color_key)
      where value #>> array['palette', color_key] ~ '^#[0-9A-Fa-f]{6}$'
      having count(*) = 5
    ),
  
  'layoutId', case when value->>'layoutId' in ('geral','colecoes','fitness','sneakers','rituais','classico')
    then value->>'layoutId' else 'geral' end,
  'name', left(value->>'name',120), 'segment', left(value->>'segment',180), 'headline', left(value->>'headline',100),
  'logo', case when value->>'logo' ~ '^https?://' then value->>'logo' end,
  'banner', case when value->>'banner' ~ '^https?://' then value->>'banner' end,
  'banners', case when jsonb_typeof(value->'banners')='array' then (select coalesce(jsonb_agg(url order by first_pos),'[]'::jsonb) from (select url,min(pos) first_pos from jsonb_array_elements_text(value->'banners') with ordinality e(url,pos) where url ~ '^https?://' and length(url)<=2048 group by url order by first_pos limit 10) items) end,
  'accent', case when value->>'accent' ~ '^#[[:xdigit:]]{6}$' then value->>'accent' end,
  'font', case when value->>'font' in ('moderno','editorial','classico','urbano','minimal','contemporaneo','revista','elegante','boutique','popular','moderno-serifa','editorial-limpo') then value->>'font' end,
  'radius', case when value->>'radius' in ('sm','md','lg') then value->>'radius' end,
  'buttonStyle', case when value->>'buttonStyle' in ('solid','outline') then value->>'buttonStyle' end,
  'whatsapp', left(value->>'whatsapp',40),
  'settingsByLayout', public.normalize_storefront_layout_options(value->'settingsByLayout'),
  'settings', jsonb_build_object(
   'footer', public.normalize_storefront_footer(value#>'{settings,footer}'),
   'purchaseMode', case when mode = 'storefront' then 'both'
    when value#>>'{settings,purchaseMode}' in ('whatsapp','both','bag','browse') then value#>>'{settings,purchaseMode}' else 'both' end,
   'showPrice', case when mode = 'storefront' then true else value#>'{settings,showPrice}' is distinct from 'false'::jsonb end,
   'showSearch', value#>'{settings,showSearch}' is distinct from 'false'::jsonb,
   'showCategories', value#>'{settings,showCategories}' is distinct from 'false'::jsonb,
   'showSoldOut', value#>'{settings,showSoldOut}' is distinct from 'false'::jsonb,
   'showPromotion', value#>'{settings,showPromotion}' is distinct from 'false'::jsonb,
   'allowPickup', case when jsonb_typeof(value#>'{settings,allowPickup}')='boolean' then value#>'{settings,allowPickup}' end,
   'originPostalCode', case when value#>>'{settings,originPostalCode}' ~ '^[0-9]{8}$' then value#>>'{settings,originPostalCode}' end,
   'announcement', left(value#>>'{settings,announcement}',100),
   'addLabel', left(value#>>'{settings,addLabel}',40),
   'installments',case when value#>>'{settings,installments}' ~ '^([1-9]|1[0-9]|2[0-4])$' then (value#>>'{settings,installments}')::integer end,
   'pixPercent',case when value#>>'{settings,pixPercent}' ~ '^[0-9]{1,2}(\.[0-9]{1,4})?$' then case when (value#>>'{settings,pixPercent}')::numeric between 0 and 50 then (value#>>'{settings,pixPercent}')::numeric end end
  )
 ))
$function$
;

CREATE OR REPLACE FUNCTION public.normalize_storefront_columns()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
 new.draft := public.normalize_storefront_theme(new.draft, new.sales_mode);
 if new.published is not null then
   new.published := public.normalize_storefront_theme(new.published, new.sales_mode);
 end if;
 return new;
end;
$function$
;

CREATE TRIGGER stores_normalize_storefront
BEFORE INSERT OR UPDATE OF draft,published,sales_mode ON public.stores
FOR EACH ROW EXECUTE FUNCTION public.normalize_storefront_columns();

INSERT INTO public.stores(id,sales_mode,draft,published)
SELECT gen_random_uuid(), case when n%2=0 then 'storefront' else 'catalog' end,
       jsonb_build_object('layoutId',case when n<=5 then 'geral' else 'classico' end,
         'name','Fixture '||n,
         'font','revista','banner','https://example.invalid/banner.png',
         'settings',jsonb_build_object('showSearch',false,'showPrice',true),
         'settingsByLayout','{}'::jsonb),
       case when n in (1,6,7,8) then
         jsonb_build_object('layoutId',case when n=1 then 'geral' else 'classico' end,
           'name','Published fixture '||n,
           'font','revista','banner','https://example.invalid/public.png',
           'settings',jsonb_build_object('showSearch',false,'showPrice',true),
           'settingsByLayout','{}'::jsonb)
       else null end
FROM generate_series(1,9) AS n;

-- A legacy segment carrying layout-specific settings, to verify relocation.
INSERT INTO public.stores(id,sales_mode,draft,published)
VALUES(gen_random_uuid(),'catalog',jsonb_build_object(
  'layoutId','fitness','name','Synthetic fitness','settingsByLayout',
  jsonb_build_object('fitness',jsonb_build_object('columns',3)),
  'settings',jsonb_build_object('showSearch',false)),NULL);

CREATE TABLE fixture_before AS SELECT id,draft,published FROM public.stores;
DO $pre$
BEGIN
 IF (SELECT count(*) FROM public.stores WHERE draft->>'layoutId'='geral')<>5
    OR (SELECT count(*) FROM public.stores WHERE published->>'layoutId'='geral')<>1
    OR (SELECT count(*) FROM public.stores WHERE draft->>'layoutId'='classico')<>4
    OR (SELECT count(*) FROM public.stores WHERE published->>'layoutId'='classico')<>3
 THEN RAISE EXCEPTION 'E1_FIXTURE_INVALID'; END IF;
END $pre$;
