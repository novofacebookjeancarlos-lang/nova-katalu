-- Synthetic only: preserve paid rights, no recurring item or free credit.
DO $$
DECLARE shop uuid; actor uuid:='91000000-0000-4000-8000-000000000003'; admin uuid:='91000000-0000-4000-8000-000000000005'; other uuid:='91000000-0000-4000-8000-000000000004'; old jsonb; n bigint;
BEGIN
 SELECT id INTO STRICT shop FROM public.stores WHERE owner_id=actor;
 PERFORM set_config('request.jwt.claim.role','service_role',true);
 UPDATE public.ai_config SET enabled=true,paid_enabled=true,metered_enabled=true,pilot_only=false WHERE singleton;
 old:=commercial_private.rights(shop);
 SELECT count(*) INTO n FROM public.subscriptions WHERE store_id=shop;
 IF old->>'source'<>'paid' OR ai_private.merchant_access(shop,actor) OR (public.commercial_operational_access(shop,'ai.consume')->>'allowed')::boolean THEN RAISE EXCEPTION 'AI_DRAFT_ACCESS'; END IF;
 BEGIN
  PERFORM public.ai_prepare_topup(shop,actor,10000,'sandbox');
  RAISE EXCEPTION 'DRAFT_TOPUP_ALLOWED';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'AI_ACCESS' THEN RAISE;END IF;END;
 PERFORM public.commercial_control_define_offer(admin,'service.ai.usage','Uso de IA','consumption','any',0,0,'ai_usage','{}',1,NULL,'available');
 IF NOT ai_private.merchant_access(shop,actor) OR ai_private.merchant_access(shop,other)
 OR NOT (public.commercial_operational_access(shop,'ai.bulk')->>'allowed')::boolean
 OR commercial_private.rights(shop)->'activeItems' IS DISTINCT FROM old->'activeItems'
 OR commercial_private.rights(shop)->'monthlyTotalCents' IS DISTINCT FROM old->'monthlyTotalCents'
 OR (SELECT count(*) FROM public.subscriptions WHERE store_id=shop)<>n
 OR EXISTS(SELECT 1 FROM commercial_private.offers WHERE service_code='service.ai.usage')
 OR public.ai_trial_remaining(shop)<>0 THEN RAISE EXCEPTION 'AI_CONSUMPTION_CONTRACT'; END IF;
 PERFORM public.commercial_control_define_offer(admin,'service.ai.usage','Uso de IA','consumption','any',0,0,'ai_usage','{}',1,NULL,'paused');
 IF ai_private.merchant_access(shop,actor) THEN RAISE EXCEPTION 'AI_PAUSED_ACCESS'; END IF;
 PERFORM public.commercial_control_define_offer(admin,'service.ai.usage','Uso de IA','consumption','any',0,0,'ai_usage','{}',1,NULL,'draft');
 RAISE NOTICE 'PASS AI capability draft/available/paused, tenant isolation, no recurring charge or free balance';
END $$;
