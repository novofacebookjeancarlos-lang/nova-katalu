-- PG17: independent banner lists survive canonical theme normalization.
DO $verify$
DECLARE desktop jsonb; mobile jsonb; filtered jsonb; legacy jsonb;
BEGIN
 desktop:=public.normalize_storefront_theme(jsonb_build_object(
   'layoutId','vitrine2','settingsByLayout',jsonb_build_object(
     'vitrine2',jsonb_build_object('desktopBanners',jsonb_build_array('https://cdn.example/desktop.webp'),'mobileBanners','[]'::jsonb)
   )
 ),'storefront');
 IF desktop#>'{settingsByLayout,vitrine2,desktopBanners}' IS DISTINCT FROM '["https://cdn.example/desktop.webp"]'::jsonb
    OR desktop#>'{settingsByLayout,vitrine2,mobileBanners}' IS DISTINCT FROM '[]'::jsonb
 THEN RAISE EXCEPTION 'DEVICE_DESKTOP_ISOLATION_FAILED'; END IF;

 mobile:=public.normalize_storefront_theme(jsonb_build_object(
   'layoutId','vitrine2','settingsByLayout',jsonb_build_object(
      'vitrine2',jsonb_build_object('desktopBanners','[]'::jsonb,'mobileBanners',jsonb_build_array('https://cdn.example/mobile.webp'))
   )
 ),'catalog');
 IF mobile#>'{settingsByLayout,vitrine2,desktopBanners}' IS DISTINCT FROM '[]'::jsonb
    OR mobile#>'{settingsByLayout,vitrine2,mobileBanners}' IS DISTINCT FROM '["https://cdn.example/mobile.webp"]'::jsonb
 THEN RAISE EXCEPTION 'DEVICE_MOBILE_ISOLATION_FAILED'; END IF;

 filtered:=public.normalize_storefront_layout_options(jsonb_build_object('vitrine2',jsonb_build_object(
   'desktopBanners',jsonb_build_array('https://cdn.example/first.webp','https://cdn.example/first.webp','data:evil'),
   'mobileBanners',jsonb_build_array('https://cdn.example/mobile.webp')
 )));
 IF filtered#>'{vitrine2,desktopBanners}' IS DISTINCT FROM '["https://cdn.example/first.webp"]'::jsonb
 THEN RAISE EXCEPTION 'DEVICE_BANNER_VALIDATION_FAILED'; END IF;

 legacy:=public.normalize_storefront_layout_options(jsonb_build_object(
   'classico',jsonb_build_object('columns',3,'desktopBanners',jsonb_build_array('https://cdn.example/classico.webp'))
 ));
 IF legacy#>>'{classico,columns}' IS DISTINCT FROM '3'
    OR legacy#>'{classico,desktopBanners}' IS DISTINCT FROM '["https://cdn.example/classico.webp"]'::jsonb
    OR legacy#>'{classico,mobileBanners}' IS NOT NULL
 THEN RAISE EXCEPTION 'LEGACY_LAYOUT_SETTINGS_CHANGED'; END IF;
 RAISE NOTICE 'PASS Vitrine V2 desktop/mobile banners and canonical Classic list persist independently';
END $verify$;
