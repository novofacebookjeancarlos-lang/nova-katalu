BEGIN;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000004',false);
SELECT set_config('request.jwt.claim.role','authenticated',false);

SELECT public.commercial_import_catalog_atomic(
 (SELECT id FROM public.stores WHERE slug='nova-rebuild'),
 repeat('7',64), ARRAY['CSV'],
 jsonb_build_array(jsonb_build_object('name','Último produto 7',
  'category','CSV','description','Teste de corrida real',
  'price_cents',1200,'photos','[]'::jsonb,
  'variants',jsonb_build_array(jsonb_build_object('label','Única','stock',1)))),
 '[]'::jsonb) AS imported;
COMMIT;
