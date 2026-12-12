BEGIN;
DO $test$
DECLARE cols integer; norm jsonb; f text;
BEGIN
 FOR cols IN 1..5 LOOP
  norm:=public.normalize_storefront_theme(jsonb_build_object('layoutId','colecoes','font','revista','banners',jsonb_build_array('https://example.invalid/1.png','https://example.invalid/2.png'),'settingsByLayout',jsonb_build_object('colecoes',jsonb_build_object('columns',cols))),'catalog');
  IF (norm#>>'{settingsByLayout,colecoes,columns}')::integer IS DISTINCT FROM cols OR norm->>'font' IS DISTINCT FROM 'revista' OR jsonb_array_length(norm->'banners') IS DISTINCT FROM 2 THEN RAISE EXCEPTION 'Appearance persistence mismatch: %',cols; END IF;
 END LOOP;
 FOREACH f IN ARRAY ARRAY['moderno','editorial','classico','urbano','minimal','contemporaneo','revista','elegante','boutique','popular','moderno-serifa','editorial-limpo'] LOOP
  IF public.normalize_storefront_theme(jsonb_build_object('font',f),'catalog')->>'font' IS DISTINCT FROM f THEN RAISE EXCEPTION 'Font discarded: %',f; END IF;
 END LOOP;
 FOREACH f IN ARRAY ARRAY['geral','fitness','sneakers','rituais','unexpected'] LOOP
  norm:=public.normalize_storefront_theme(jsonb_build_object('layoutId',f,'name','Preserve','settingsByLayout',jsonb_build_object(f,jsonb_build_object('columns',3),'colecoes',jsonb_build_object('columns',2),'classico',jsonb_build_object('columns',4))),'catalog');
  IF norm->>'layoutId' IS DISTINCT FROM 'classico' OR norm->>'name' IS DISTINCT FROM 'Preserve' OR (norm->'settingsByLayout') ? f OR norm#>>'{settingsByLayout,classico,columns}' IS DISTINCT FROM '4' OR norm#>>'{settingsByLayout,colecoes,columns}' IS DISTINCT FROM '2' THEN RAISE EXCEPTION 'Retired layout remains or approved data lost: %',f; END IF;
 END LOOP;
 IF public.normalize_storefront_theme('{}'::jsonb,'catalog')->>'layoutId' IS DISTINCT FROM 'classico' THEN RAISE EXCEPTION 'Default layout not canonical'; END IF;
 IF has_function_privilege('anon','public.public_media_reference_allowed(uuid,text)','EXECUTE') OR has_function_privilege('authenticated','public.public_media_reference_allowed(uuid,text)','EXECUTE') OR NOT has_function_privilege('service_role','public.public_media_reference_allowed(uuid,text)','EXECUTE') THEN RAISE EXCEPTION 'Media lookup permissions invalid'; END IF;
 IF public.public_media_reference_allowed(gen_random_uuid(),'../invalid') THEN RAISE EXCEPTION 'Invalid key allowed'; END IF;
 RAISE NOTICE 'PASS layout columns 1-5, 12 font options, multi-banner persistence and service-only media reference lookup';
END $test$;
ROLLBACK;
