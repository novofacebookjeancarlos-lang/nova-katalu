-- Synthetic wallet balance for consumption test only; top-up itself is separately proven through fenced Asaas tests.
DO $$
DECLARE shop uuid;actor uuid;rid uuid:=gen_random_uuid();qid uuid:=gen_random_uuid();r jsonb;before bigint;after bigint;cap integer;actual integer;
BEGIN
 SELECT s.id,s.owner_id INTO STRICT shop,actor FROM public.stores s WHERE s.owner_id='91000000-0000-4000-8000-000000000003';
 UPDATE public.ai_config SET enabled=true,paid_enabled=true,metered_enabled=true,pilot_only=false,daily_global_limit=100,daily_image_limit=100 WHERE singleton;
 IF public.ai_trial_remaining(shop)<>0 THEN RAISE EXCEPTION 'FREE_AI_CREDIT';END IF;
 INSERT INTO public.ai_wallets(store_id) VALUES(shop) ON CONFLICT DO NOTHING;
 BEGIN
  PERFORM public.finance_ai_reserve_operation(shop,actor,rid,rid,'assistant','chat','fixture',500,100);
  RAISE EXCEPTION 'UNFUNDED_RESERVE_ALLOWED';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'AI_CREDITS' THEN RAISE;END IF;END;
 UPDATE public.ai_wallets SET balance_cents=10000,credit_remainder=0 WHERE store_id=shop;
 r:=public.finance_ai_reserve_operation(shop,actor,rid,rid,'assistant','chat','fixture',500,100);
 cap:=(r->>'reserved_credits')::integer;
 IF r->>'reserved'<>'true' OR cap<50 THEN RAISE EXCEPTION 'AI_RESERVE_FAIL';END IF;
 IF (public.finance_ai_reserve_operation(shop,actor,rid,rid,'assistant','chat','fixture',500,100)->>'reserved')::boolean THEN RAISE EXCEPTION 'AI_DOUBLE_RESERVE';END IF;
 SELECT balance_cents*10+credit_remainder INTO before FROM public.ai_wallets WHERE store_id=shop;
 IF before<>100000-cap THEN RAISE EXCEPTION 'AI_RESERVE_AMOUNT';END IF;
 PERFORM public.finance_ai_settle_operation(shop,rid,true,'fixture answer',NULL,NULL,'gpt-6-luna','{"input_tokens":100,"output_tokens":20}'::jsonb);
 SELECT paid_credits INTO STRICT actual FROM public.ai_turns WHERE id=rid AND store_id=shop AND state='complete' AND free_credits=0 AND cost_nano_usd>0;
 SELECT balance_cents*10+credit_remainder INTO after FROM public.ai_wallets WHERE store_id=shop;
 IF actual<50 OR after<>100000-actual THEN RAISE EXCEPTION 'AI_SETTLEMENT_AMOUNT';END IF;
 PERFORM public.finance_ai_settle_operation(shop,rid,true,'fixture answer',NULL,NULL,'gpt-6-luna','{"input_tokens":100,"output_tokens":20}'::jsonb);
 IF (SELECT balance_cents*10+credit_remainder FROM public.ai_wallets WHERE store_id=shop)<>after THEN RAISE EXCEPTION 'AI_DOUBLE_SETTLE';END IF;
 r:=public.finance_ai_reserve_operation(shop,actor,qid,qid,'assistant','chat','fixture release',500,100);
 PERFORM public.finance_ai_settle_operation(shop,qid,false,NULL,NULL,NULL,NULL,'{}'::jsonb);
 IF (SELECT balance_cents*10+credit_remainder FROM public.ai_wallets WHERE store_id=shop)<>after THEN RAISE EXCEPTION 'AI_RELEASE_AMOUNT';END IF;
 IF has_function_privilege('service_role','public.ai_reserve_metered_v2(uuid,uuid,uuid,uuid,text,text,text,integer,integer)','EXECUTE')
 OR has_function_privilege('authenticated','public.finance_ai_settle_operation(uuid,uuid,boolean,text,jsonb,text,text,jsonb)','EXECUTE')
 THEN RAISE EXCEPTION 'AI_ACL';END IF;
 RAISE NOTICE 'PASS paid-only wallet, insufficient balance, reserve and settle once, cost audit, release and ACL';
END $$;
