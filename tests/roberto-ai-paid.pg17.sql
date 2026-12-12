-- A verified synthetic Asaas receipt funds the same wallet used by unit and bulk reservations.
DO $$
DECLARE shop uuid;actor uuid;rid uuid:=gen_random_uuid();qid uuid:=gen_random_uuid();r jsonb;before bigint;after bigint;cap integer;actual integer;topup jsonb;lease jsonb;account uuid:='91000000-0000-4000-8000-000000000001';batch uuid:=gen_random_uuid();p1 uuid:=gen_random_uuid();p2 uuid:=gen_random_uuid();item jsonb;quote jsonb;funded bigint;unknown_id uuid:=gen_random_uuid();
BEGIN
 SELECT s.id,s.owner_id INTO STRICT shop,actor FROM public.stores s WHERE s.owner_id='91000000-0000-4000-8000-000000000003';
 -- The real commercial availability is owner controlled. No recurring offer.
 UPDATE commercial_private.offer_definitions SET status='available' WHERE code='service.ai.usage' AND kind='consumption';
 UPDATE public.ai_config SET enabled=true,paid_enabled=true,metered_enabled=true,topups_enabled=true,pilot_only=false,daily_global_limit=100,daily_image_limit=100 WHERE singleton;
 IF NOT (commercial_private.rights(shop)->'services'?'ai_usage') THEN RAISE EXCEPTION 'AI_CONSUMPTION_NOT_PROJECTED';END IF;
 IF EXISTS(SELECT 1 FROM commercial_private.subscription_items i WHERE i.store_id=shop AND i.offer_code='service.ai.usage') THEN RAISE EXCEPTION 'AI_RECURRING_ITEM';END IF;
 UPDATE commercial_private.offer_definitions SET status='paused' WHERE code='service.ai.usage';
 BEGIN PERFORM public.finance_ai_reserve_operation(shop,actor,rid,rid,'assistant','chat','blocked',500,100);
 RAISE EXCEPTION 'AI_PAUSED_ALLOWED';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'AI_ACCESS' THEN RAISE;END IF;END;
 UPDATE commercial_private.offer_definitions SET status='available' WHERE code='service.ai.usage';
 IF public.ai_trial_remaining(shop)<>0 THEN RAISE EXCEPTION 'FREE_AI_CREDIT';END IF;
 INSERT INTO public.ai_wallets(store_id) VALUES(shop) ON CONFLICT DO NOTHING;
 BEGIN
  PERFORM public.finance_ai_reserve_operation(shop,actor,rid,rid,'assistant','chat','fixture',500,100);
  RAISE EXCEPTION 'UNFUNDED_RESERVE_ALLOWED';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'AI_CREDITS' THEN RAISE;END IF;END;
 topup:=public.ai_prepare_topup(shop,actor,10000,'sandbox');
 IF (public.ai_prepare_topup(shop,actor,10000,'sandbox')->>'id')<>topup->>'id' THEN RAISE EXCEPTION 'AI_TOPUP_RESERVATION_DUPLICATE';END IF;
 PERFORM public.billing_admit_asaas('sandbox',account,'evt_canonical_ai_fund','PAYMENT_RECEIVED','pay_canonical_ai_fund');
 lease:=public.billing_claim_job('sandbox',account,'payment');
 IF public.billing_apply_fenced_payment('sandbox',account,(lease->>'id')::bigint,(lease->>'leaseId')::uuid,
   jsonb_build_object('paymentId','pay_canonical_ai_fund','customer','cus_canonical','externalReference','katalu-ai-'||(topup->>'id'),
    'currency','BRL','method','PIX','amountCents',10000,'originalAmountCents',10000,'refundDoneCents',0,'refundItems','[]'::jsonb,
    'observedAt',clock_timestamp(),'status','RECEIVED','dueDate',(clock_timestamp() AT TIME ZONE 'America/Sao_Paulo')::date))<>'applied'
 THEN RAISE EXCEPTION 'AI_FENCED_FUNDING_FAILED';END IF;
 IF (SELECT balance_cents FROM public.ai_wallets WHERE store_id=shop)<>10000 THEN RAISE EXCEPTION 'AI_FUNDING_AMOUNT';END IF;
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
 RAISE NOTICE 'PASS verified topup, paid-only wallet, insufficient balance, reserve and settle once, cost audit, release and ACL';
 -- All items are reserved together. A duplicate batch cannot reserve twice.
 INSERT INTO public.products(id,store_id,name,description,price_cents) VALUES(p1,shop,'Synthetic one','Original',1000),(p2,shop,'Synthetic two','Original',1000);
 quote:=public.finance_ai_bulk_quote(shop,actor,'description',2);
 cap:=(quote->>'capEach')::integer;
 IF (quote->>'free')::integer<>0 OR quote->>'affordable'<>'true' THEN RAISE EXCEPTION 'AI_BATCH_QUOTE';END IF;
 PERFORM public.finance_ai_bulk_reserve(shop,actor,batch,'description','Fixture',ARRAY[p1,p2],cap,quote->>'version');
 PERFORM public.finance_ai_bulk_reserve(shop,actor,batch,'description','Fixture',ARRAY[p1,p2],cap,quote->>'version');
 IF (SELECT balance_cents*10+credit_remainder FROM public.ai_wallets WHERE store_id=shop)<>after-2*cap THEN RAISE EXCEPTION 'AI_BATCH_DOUBLE_RESERVE';END IF;
 item:=public.ai_bulk_claim(shop,actor,batch);
 IF item IS NULL THEN RAISE EXCEPTION 'AI_BATCH_CLAIM';END IF;
 PERFORM public.finance_ai_bulk_settle(shop,(item->>'id')::uuid,true,'Description',NULL,'gpt-6-luna','{"input_tokens":100,"output_tokens":20}'::jsonb);
 SELECT paid_credits INTO STRICT actual FROM public.ai_turns WHERE id=(item->>'id')::uuid AND state='complete';
 PERFORM public.finance_ai_bulk_settle(shop,(item->>'id')::uuid,true,'Description',NULL,'gpt-6-luna','{"input_tokens":100,"output_tokens":20}'::jsonb);
 PERFORM public.ai_bulk_discard(shop,actor,batch,NULL);
 IF (SELECT balance_cents*10+credit_remainder FROM public.ai_wallets WHERE store_id=shop)<>after-actual THEN RAISE EXCEPTION 'AI_BATCH_SETTLEMENT_AMOUNT';END IF;
 IF (SELECT count(*) FROM public.ai_turns WHERE bulk_batch_id=batch AND state<>'reserved' AND reserved_free_credits=0)<>2 THEN RAISE EXCEPTION 'AI_BATCH_RELEASE';END IF;
 RAISE NOTICE 'PASS batch atomic reserve, duplicate id, measured item settle and queued release';
 -- Never return money after a potentially billable provider call whose usage is unknown.
 SELECT balance_cents*10+credit_remainder INTO before FROM public.ai_wallets WHERE store_id=shop;
 -- Four previous reservations fit the rate limit; this fifth may reserve.
 r:=public.finance_ai_reserve_operation(shop,actor,unknown_id,unknown_id,'assistant','chat','unknown provider',500,100);
 cap:=(r->>'reserved_credits')::integer;
 PERFORM public.finance_ai_settle_operation(shop,unknown_id,false,NULL,NULL,NULL,NULL,'{"provider_attempted":true}'::jsonb);
 IF (SELECT balance_cents*10+credit_remainder FROM public.ai_wallets WHERE store_id=shop)<>before-cap
 OR NOT EXISTS(SELECT 1 FROM public.ai_turns WHERE id=unknown_id AND state='reserved' AND metering_review)
 OR NOT EXISTS(SELECT 1 FROM public.ai_wallets WHERE store_id=shop AND blocked_at IS NOT NULL)
 THEN RAISE EXCEPTION 'AI_UNKNOWN_RELEASED';END IF;
 IF has_table_privilege('service_role','public.ai_wallets','UPDATE') OR has_column_privilege('service_role','public.ai_turns','paid_credits','UPDATE') THEN RAISE EXCEPTION 'AI_DIRECT_WRITER';END IF;
 RAISE NOTICE 'PASS unknown usage retains reserve, wallet review, direct economic DML denied';
END $$;
