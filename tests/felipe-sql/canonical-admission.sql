-- Disposable integrated PostgreSQL 17 only. No synthetic paid rights here.
-- The authenticated editor can call the existing save, but NO external caller
-- may reach Adão's competing double-reservation product entry point.
DO $test$
DECLARE
 alternative regprocedure :=
   'public.commercial_save_catalog_product_atomic(uuid,uuid,uuid,uuid,text,text,integer,text[],jsonb,text,text,integer,integer,uuid,boolean)'::regprocedure;
 reserve_fn regprocedure :=
   'public.commercial_reserve_product_creation(uuid,uuid,text,text,uuid,integer)'::regprocedure;
 commit_fn regprocedure :=
   'public.commercial_commit_product_usage(uuid,uuid,uuid,uuid)'::regprocedure;
 canonical regprocedure :=
   'public.save_catalog_product(uuid,uuid,uuid,text,text,integer,text[],jsonb)'::regprocedure;
BEGIN
 IF has_function_privilege('authenticated',alternative,'EXECUTE')
  OR has_function_privilege('anon',alternative,'EXECUTE')
  OR has_function_privilege('service_role',alternative,'EXECUTE')
 THEN RAISE EXCEPTION 'COMMERCIAL_DOUBLE_ADMISSION_EXPOSED'; END IF;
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
