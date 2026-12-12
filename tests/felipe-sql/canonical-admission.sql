-- Disposable integrated PostgreSQL 17 only. No synthetic paid rights here.
-- The authenticated editor can call the existing save. Adão's retired
-- double-reservation product entry point must be absent, not just revoked.
DO $test$
DECLARE
 alternative regprocedure :=
   to_regprocedure('public.commercial_save_catalog_product_atomic(uuid,uuid,uuid,uuid,text,text,integer,text[],jsonb,text,text,integer,integer,uuid,boolean)');
 reserve_fn regprocedure :=
   'public.commercial_reserve_product_creation(uuid,uuid,text,text,uuid,integer)'::regprocedure;
 commit_fn regprocedure :=
   'public.commercial_commit_product_usage(uuid,uuid,uuid,uuid)'::regprocedure;
 canonical regprocedure :=
   'public.save_catalog_product(uuid,uuid,uuid,text,text,integer,text[],jsonb)'::regprocedure;
BEGIN
 IF alternative IS NOT NULL
 THEN RAISE EXCEPTION 'COMMERCIAL_DOUBLE_ADMISSION_STILL_EXISTS'; END IF;
 IF has_function_privilege('authenticated',reserve_fn,'EXECUTE')
  OR has_function_privilege('authenticated',commit_fn,'EXECUTE')
  OR has_function_privilege('service_role',reserve_fn,'EXECUTE')
  OR has_function_privilege('service_role',commit_fn,'EXECUTE')
 THEN RAISE EXCEPTION 'COMMERCIAL_DIRECT_USAGE_GATE_EXPOSED'; END IF;
 IF NOT has_function_privilege('authenticated',canonical,'EXECUTE')
 THEN RAISE EXCEPTION 'CANONICAL_MERCHANT_SAVE_UNAVAILABLE'; END IF;
 IF has_function_privilege('anon',canonical,'EXECUTE')
 THEN RAISE EXCEPTION 'CANONICAL_MERCHANT_SAVE_ANONYMOUS'; END IF;
END $test$;
