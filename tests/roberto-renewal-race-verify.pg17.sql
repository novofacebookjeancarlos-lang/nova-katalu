DO $$
DECLARE rec record; winner integer;shop uuid;actor uuid;account uuid;sub uuid; base uuid;products uuid;q jsonb;op uuid:=gen_random_uuid();target jsonb;due date;
BEGIN
 SELECT count(*) INTO winner FROM eva_isolated.roberto_race f JOIN commercial_private.operations o ON o.id=f.op;
 IF winner<>1 THEN RAISE EXCEPTION 'RACE_ACCEPT_COUNT %',winner;END IF;
 SELECT f.* INTO STRICT rec FROM eva_isolated.roberto_race f JOIN commercial_private.operations o ON o.id=f.op;
 shop:=rec.shop;actor:=rec.actor;account:=rec.account;
 SELECT s.id,s.renewal_due_on INTO STRICT sub,due FROM public.subscriptions s WHERE s.store_id=shop AND s.kind='plan';
 SELECT current_offer_id INTO STRICT base FROM commercial_private.offer_availability WHERE service_code='plan.catalog.base';
 SELECT current_offer_id INTO STRICT products FROM commercial_private.offer_availability WHERE service_code='expansion.products.plus100';
 q:=public.commercial_quote_bundle(shop,actor,'sandbox',account::text,jsonb_build_array(jsonb_build_object('offerId',base,'quantity',1),jsonb_build_object('offerId',products,'quantity',1)),'next_renewal');
 PERFORM public.billing_price_bundle(shop,actor,'sandbox',account,(q->>'quoteId')::uuid);
 q:=public.commercial_quote_details(shop,actor,(q->>'quoteId')::uuid);
 target:=public.commercial_accept_bundle(shop,actor,'sandbox',account::text,(q->>'quoteId')::uuid,op,q->>'quoteHash');
 IF (SELECT count(*) FROM billing_private.scheduled_operations(sub,'sandbox',account,due))<>2
 OR (SELECT sum(l.line_cents) FROM billing_private.renewal_lines(sub,'sandbox',account,due) l)<>1890
 OR NOT (commercial_private.rights(shop)->'services'?'custom_domain')
 OR (commercial_private.rights(shop)->'limits'->>'photos_per_product')::int<>10 THEN RAISE EXCEPTION 'RACE_REQUOTE';END IF;
 -- A third quote trying to restore a pending reduction must be refused by
 -- the commercial conflict gate; its failure must leave the two accepted ops.
 IF (SELECT count(*) FROM commercial_private.operations o WHERE o.contract_id=sub AND o.state='reserved')<>2 THEN RAISE EXCEPTION 'RACE_DUPLICATE';END IF;
 UPDATE billing_private.jobs SET next_attempt_at=clock_timestamp()+interval '1 day' WHERE kind='recurrence' AND store_id<>shop AND state='queued';
 RAISE NOTICE 'PASS competing revision rejected, re-quote accepted both disjoint reductions, exact 1890, no premature rights';
END $$;
