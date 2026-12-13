-- Importador aceita ate 6.200 entradas ZIP (manifesto + ate 6.199 imagens).
-- O teto original de 800 fotos bloqueava importacoes validas com ~1.060 fotos
-- (screenshot / operacao com exatamente 800 reservas). Apenas ajusta o teto;
-- preserva autenticacao, permissao da loja, quotas, validacao, lock e ACL.
-- Nao apaga imagens publicadas ou registros de importacao.
BEGIN;
SET LOCAL lock_timeout='5s';
CREATE OR REPLACE FUNCTION public.media_temp_reserve(
 shop uuid,operation_id uuid,object_key text,bytes integer,sha256 text,mime text
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE accepted boolean;
BEGIN
 IF auth.uid() IS NULL OR NOT public.owns_store(shop)
  OR (public.commercial_operational_access(shop,'catalog.import')->>'allowed')::boolean IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'MEDIA_TEMP_ACCESS_DENIED' USING errcode='42501';END IF;
 IF operation_id IS NULL OR sha256 IS NULL OR sha256 !~ '^[a-f0-9]{64}$'
 OR bytes IS NULL OR bytes NOT BETWEEN 1 AND 5242880
 OR mime NOT IN ('image/jpeg','image/png','image/webp','image/avif')
 OR object_key IS NULL OR object_key !~
 ('^vitrina-import/'||shop::text||'/'||operation_id::text||'/[0-9a-f-]{36}[.](jpg|png|webp|avif)$')
 THEN RAISE EXCEPTION 'MEDIA_TEMP_INPUT_INVALID' USING errcode='22023';END IF;
 PERFORM 1 FROM public.stores WHERE id=shop FOR UPDATE;
 -- A replay remains idempotent even after the same operation reaches 6,200 files.
 IF EXISTS (SELECT 1 FROM public.media_temp_uploads AS t
   WHERE t.store_id=shop AND t.object_key=media_temp_reserve.object_key)
 THEN RETURN false;END IF;
 IF (SELECT count(*) FROM public.media_temp_uploads AS t WHERE t.store_id=shop AND t.operation_id=media_temp_reserve.operation_id)>=6200
 THEN RAISE EXCEPTION 'MEDIA_TEMP_TOO_MANY_FILES' USING errcode='22023';END IF;
 INSERT INTO public.media_temp_uploads(store_id,operation_id,object_key,object_bytes,sha256,content_type)
 VALUES(shop,operation_id,object_key,bytes,sha256,mime) ON CONFLICT DO NOTHING;
 accepted:=FOUND;
 IF accepted THEN INSERT INTO public.media_temp_audit(store_id,object_key,outcome) VALUES(shop,object_key,'reserved');END IF;
 RETURN accepted;
END $fn$;
REVOKE ALL ON FUNCTION public.media_temp_reserve(uuid,uuid,text,integer,text,text)
 FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.media_temp_reserve(uuid,uuid,text,integer,text,text)
 TO authenticated;
COMMIT;
