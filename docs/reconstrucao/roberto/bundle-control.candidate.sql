BEGIN;
-- No financial mutation. Both merchant and Control read the same payment binding,
-- item allocation and append-only provider observations.
CREATE FUNCTION billing_private.canonical_invoice_lines(p_payment text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 WITH bound AS (SELECT * FROM commercial_private.operation_payment_bindings WHERE provider_payment_id=p_payment),
 paid AS (
 SELECT i.offer_code,i.price_version,i.quantity,i.monthly_unit_cents,c.allocated_cents
 FROM bound b JOIN commercial_private.coverage cv ON cv.charge_id=b.provider_payment_id
 JOIN commercial_private.item_coverage c ON c.coverage_id=cv.id
 JOIN commercial_private.subscription_items i ON i.id=c.subscription_item_id
 ), pending AS (
 SELECT qi.offer_code,qi.price_version,
  CASE WHEN b.kind='proportional' AND delta.change_kind='increase' THEN delta.next_quantity-delta.prior_quantity ELSE qi.quantity END AS quantity,
  qi.monthly_unit_cents,CASE WHEN b.kind='proportional' THEN fl.allocated_cents ELSE qi.monthly_line_cents END AS allocated_cents
 FROM bound b JOIN commercial_private.quote_items qi ON qi.quote_id=b.quote_id
 LEFT JOIN commercial_private.financial_quote_lines fl ON fl.financial_quote_id=b.financial_quote_id AND fl.offer_code=qi.offer_code
 LEFT JOIN commercial_private.operation_changes delta ON delta.operation_id=b.operation_id AND delta.offer_code=qi.offer_code
 WHERE b.kind IN ('initial','proportional','renewal') AND (b.kind<>'proportional' OR fl.allocated_cents IS NOT NULL)
 UNION ALL
 SELECT i.offer_code,i.price_version,i.quantity,i.monthly_unit_cents,l.allocated_cents
 FROM bound b JOIN commercial_private.payment_binding_lines l ON l.binding_id=b.id
 JOIN commercial_private.subscription_items i ON i.id=l.subscription_item_id
 WHERE b.kind='renewal' AND b.operation_id IS NULL
 UNION ALL
 SELECT qi.offer_code,qi.price_version,qi.quantity,qi.monthly_unit_cents,qi.monthly_line_cents
 FROM bound b JOIN commercial_private.renewal_binding_operations g ON g.binding_id=b.id
 JOIN commercial_private.operations op ON op.id=g.operation_id
 JOIN commercial_private.operation_changes d ON d.operation_id=op.id AND d.next_quantity>0
 JOIN commercial_private.quote_items qi ON qi.quote_id=op.quote_id AND qi.offer_code=d.offer_code
 ), lines AS (
 SELECT * FROM paid UNION ALL SELECT * FROM pending WHERE NOT EXISTS(SELECT 1 FROM paid)
 )
 SELECT CASE WHEN coalesce(sum(allocated_cents),0)=(SELECT charge_cents FROM bound)
  THEN coalesce(jsonb_agg(jsonb_build_object('offerCode',offer_code,'priceVersion',price_version,'quantity',quantity,
   'monthlyUnitCents',monthly_unit_cents,'allocatedCents',allocated_cents) ORDER BY offer_code,price_version),'[]'::jsonb)
  ELSE '[]'::jsonb END FROM lines
$$;
REVOKE ALL ON FUNCTION billing_private.canonical_invoice_lines(text) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION billing_private.canonical_invoice_page(p_store uuid,p_limit integer,p_offset integer)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 WITH cfg AS (SELECT a.environment,a.account_id FROM billing_private.accounts a JOIN public.platform_billing_environment e ON e.singleton AND e.environment=a.environment),
 latest AS (
 SELECT DISTINCT ON(o.payment_id) o.*,j.environment,j.account_id
 FROM billing_private.observations o JOIN billing_private.jobs j ON j.id=o.job_id JOIN cfg ON cfg.environment=j.environment AND cfg.account_id=j.account_id
 ORDER BY o.payment_id,o.observation_sequence DESC
 ), rows AS (
 SELECT l.payment_id,l.provider_status,l.result,l.adjudication_code,l.amount_cents,l.refund_done_cents,l.due_on,l.observed_at,
  coalesce(b.store_id,t.store_id,s.store_id) AS store_id,b.operation_id,b.kind,b.non_entitling,ARRAY(SELECT g.operation_id FROM commercial_private.renewal_binding_operations g WHERE g.binding_id=b.id ORDER BY g.operation_id) AS renewal_operation_ids,b.coverage_from,b.coverage_until_exclusive,l.topup_id,
  billing_private.canonical_invoice_lines(l.payment_id) AS lines
 FROM latest l LEFT JOIN commercial_private.operation_payment_bindings b ON b.provider_payment_id=l.payment_id AND b.environment=l.environment AND b.account_id=l.account_id::text
 LEFT JOIN public.ai_topups t ON t.id=l.topup_id AND t.provider_environment=l.environment
 LEFT JOIN public.subscriptions s ON s.id=l.contract_id AND s.provider_environment=l.environment
 WHERE (p_store IS NULL OR p_store=coalesce(b.store_id,t.store_id,s.store_id))
 AND (b.id IS NOT NULL OR t.id IS NOT NULL OR s.id IS NOT NULL)
 ORDER BY l.due_on DESC NULLS LAST,l.payment_id LIMIT p_limit OFFSET p_offset
 )
 SELECT coalesce(jsonb_agg(to_jsonb(rows) ORDER BY due_on DESC NULLS LAST,payment_id),'[]'::jsonb) FROM rows
$$;
REVOKE ALL ON FUNCTION billing_private.canonical_invoice_page(uuid,integer,integer) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.billing_canonical_invoices(p_store uuid,p_limit integer,p_offset integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 PERFORM billing_private.require_replay_admin();
 IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 OR p_offset IS NULL OR p_offset NOT BETWEEN 0 AND 100000
 THEN RAISE EXCEPTION 'BILLING_PAGE_INVALID';END IF;
 RETURN billing_private.canonical_invoice_page(p_store,p_limit,p_offset);
END $$;
REVOKE ALL ON FUNCTION public.billing_canonical_invoices(uuid,integer,integer) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.billing_canonical_invoices(uuid,integer,integer) TO authenticated;

CREATE FUNCTION public.billing_merchant_snapshot(p_store uuid,p_actor uuid,p_environment text,p_account uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE s public.subscriptions%ROWTYPE; rights jsonb; commands jsonb; cancel_row billing_private.plan_cancellations%ROWTYPE; current_total bigint; future_total bigint; sync_review boolean:=false;
BEGIN
 IF NOT commercial_private.owner_verified(p_store,p_actor) OR NOT public.commercial_verify_account(p_environment,p_account::text)
 THEN RAISE EXCEPTION 'BILLING_MERCHANT_SCOPE' USING ERRCODE='42501';END IF;
 SELECT * INTO s FROM public.subscriptions WHERE store_id=p_store AND kind='plan' AND provider_environment=p_environment;
 rights:=commercial_private.rights(p_store);
 SELECT * INTO cancel_row FROM billing_private.plan_cancellations WHERE subscription_id=s.id;
 SELECT coalesce(sum((x->>'quantity')::bigint*(x->>'monthlyUnitCents')::bigint),0) INTO current_total
 FROM jsonb_array_elements(coalesce(rights->'activeItems','[]'::jsonb)) x;
 IF rights->>'source' IS DISTINCT FROM 'paid' THEN current_total:=0;END IF;
 IF cancel_row.subscription_id IS NOT NULL THEN future_total:=0;
 ELSIF rights->>'source'='paid' AND s.renewal_due_on IS NOT NULL THEN
  BEGIN
   SELECT coalesce(sum(l.line_cents),0) INTO future_total FROM billing_private.renewal_lines(s.id,p_environment,p_account,s.renewal_due_on) l;
  EXCEPTION WHEN raise_exception THEN
   IF SQLERRM NOT IN ('BILLING_SCHEDULED_DEPENDENCY_PENDING','BILLING_SCHEDULED_CONFLICT','BILLING_SCHEDULED_BASE_CHANGED') THEN RAISE;END IF;
   future_total:=NULL;sync_review:=true;
  END;
 END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('operationId',o.id,'state',o.state,'kind',o.operation_kind,'scheduledFor',o.scheduled_for,
  'amountCents',f.charge_cents,'proportionalCents',f.proportional_cents,'monthlyTargetCents',f.next_cents,'renewalOn',f.renewal_on,'validUntil',o.valid_until,
  'items',coalesce((SELECT jsonb_agg(jsonb_build_object('offerCode',d.offer_code,'changeKind',d.change_kind,'previousQuantity',d.prior_quantity,'nextQuantity',d.next_quantity,'unitCents',d.unit_cents,'priceVersion',d.price_version) ORDER BY d.offer_code) FROM commercial_private.operation_changes d WHERE d.operation_id=o.id),'[]'::jsonb)) ORDER BY o.created_at),'[]'::jsonb) INTO commands
 FROM commercial_private.operations o LEFT JOIN commercial_private.financial_quotes f ON f.quote_id=o.quote_id
 WHERE o.store_id=p_store AND o.actor_id=p_actor AND o.environment=p_environment AND o.account_id=p_account::text AND o.state IN ('reserved','pending','reconciling');
 RETURN jsonb_build_object('rights',rights,'subscriptionId',s.id,'verifiedMonthlyCents',s.monthly_cents,'nextDueOn',s.renewal_due_on,
  'financialStatus',CASE WHEN cancel_row.cutoff<=(clock_timestamp() AT TIME ZONE 'America/Sao_Paulo')::date THEN 'canceled' ELSE s.status END,
  'cancelAtPeriodEnd',s.cancel_at_period_end,'currentMonthlyCents',current_total,
  'futureMonthlyCents',future_total,'projectedMonthlyCents',CASE WHEN cancel_row.subscription_id IS NOT NULL THEN 0 ELSE s.commercial_target_cents END,
  'syncReview',sync_review,
  'cancellation',CASE WHEN cancel_row.subscription_id IS NULL THEN NULL ELSE jsonb_build_object('operationId',cancel_row.operation_id,
    'effectiveOn',cancel_row.cutoff,'providerVerified',cancel_row.verified_at IS NOT NULL) END,'revision',s.commercial_revision,'operations',commands,
  'recurrencePending',EXISTS(SELECT 1 FROM billing_private.jobs j WHERE j.store_id=p_store AND j.environment=p_environment AND j.account_id=p_account AND j.kind='recurrence' AND j.state IN ('queued','processing','quarantined')),
  'invoices',billing_private.canonical_invoice_page(p_store,30,0));
END $$;
REVOKE ALL ON FUNCTION public.billing_merchant_snapshot(uuid,uuid,text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.billing_merchant_snapshot(uuid,uuid,text,uuid) TO service_role;

-- Replace the existing overview; never count a proportional receipt as monthly
-- recurrence, never use the offer's current price as a past invoice amount.
CREATE OR REPLACE FUNCTION public.billing_finance_overview_v3() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE out_json jsonb;
BEGIN
 PERFORM billing_private.require_replay_admin();
 WITH cfg AS (SELECT a.environment,a.account_id FROM billing_private.accounts a JOIN public.platform_billing_environment e ON e.singleton AND e.environment=a.environment),
 latest AS (
 SELECT DISTINCT ON(o.payment_id) o.*,j.environment,j.account_id FROM billing_private.observations o
 JOIN billing_private.jobs j ON j.id=o.job_id JOIN cfg ON cfg.environment=j.environment AND cfg.account_id=j.account_id
 ORDER BY o.payment_id,o.observation_sequence DESC
 ), received AS (
 SELECT DISTINCT ON(o.payment_id) o.payment_id,o.amount_cents,o.contract_id,o.topup_id,j.environment,j.account_id
 FROM billing_private.observations o JOIN billing_private.jobs j ON j.id=o.job_id JOIN cfg ON cfg.environment=j.environment AND cfg.account_id=j.account_id
 WHERE o.provider_status='RECEIVED' AND o.result='applied'
 ORDER BY o.payment_id,o.observation_sequence
 ), totals AS (
 SELECT coalesce(sum(r.amount_cents) FILTER(WHERE b.kind IN ('initial','renewal') AND NOT b.non_entitling),0) gross_recurring_received,
 coalesce(sum(r.amount_cents) FILTER(WHERE b.non_entitling),0) gross_excluded_renewal_received,
 coalesce(sum(r.amount_cents) FILTER(WHERE b.kind='proportional'),0) gross_proportional_received,
 coalesce(sum(r.amount_cents) FILTER(WHERE r.topup_id IS NOT NULL),0) gross_topup_received
 FROM received r LEFT JOIN commercial_private.operation_payment_bindings b ON b.provider_payment_id=r.payment_id AND b.environment=r.environment AND b.account_id=r.account_id::text
 ), state AS (
 SELECT coalesce(sum(amount_cents) FILTER(WHERE provider_status='CONFIRMED' AND result='applied'),0) confirmed_not_received,
 coalesce(sum(refund_done_cents),0) completed_refunds_latest,
 count(*) FILTER(WHERE provider_status IN ('CHARGEBACK_REQUESTED','CHARGEBACK_DISPUTE','AWAITING_CHARGEBACK_REVERSAL')) disputes,
 count(*) FILTER(WHERE result='review' OR (result='observed' AND provider_status NOT IN ('PENDING','OVERDUE')) OR EXISTS(SELECT 1 FROM commercial_private.operation_payment_bindings b WHERE b.provider_payment_id=latest.payment_id AND b.environment=latest.environment AND b.account_id=latest.account_id::text AND b.non_entitling AND latest.provider_status IN ('RECEIVED','CONFIRMED'))) needs_review,
 count(*) FILTER(WHERE provider_status IN ('PENDING','OVERDUE') AND (contract_id IS NOT NULL OR topup_id IS NOT NULL)) open_invoices,
 coalesce(sum(amount_cents) FILTER(WHERE provider_status IN ('PENDING','OVERDUE') AND (contract_id IS NOT NULL OR topup_id IS NOT NULL)),0) open_invoice_cents,
 coalesce(sum(amount_cents) FILTER(WHERE provider_status='OVERDUE' AND (contract_id IS NOT NULL OR topup_id IS NOT NULL)),0) overdue_cents
 FROM latest
 ), contracts AS (
 SELECT coalesce(sum(s.monthly_cents) FILTER(WHERE s.provider_id IS NOT NULL AND s.status IN ('active','late','pending') AND NOT s.cancel_at_period_end AND s.canceled_at IS NULL),0) contracted_monthly_cents,
 count(*) plans,count(*) FILTER(WHERE s.status IN ('late','suspended')) delinquent_or_suspended
 FROM public.subscriptions s JOIN cfg ON cfg.environment=s.provider_environment WHERE s.kind='plan'
 ), item_totals AS (
 SELECT i.offer_code,coalesce(sum(i.monthly_line_cents),0) monthly_cents
 FROM commercial_private.subscription_items i JOIN public.subscriptions s ON s.id=i.subscription_id JOIN cfg ON cfg.environment=s.provider_environment
 WHERE NOT s.cancel_at_period_end AND s.canceled_at IS NULL
 AND commercial_private.item_paid_at(i.id,(clock_timestamp() AT TIME ZONE 'America/Sao_Paulo')::date)
 GROUP BY i.offer_code
 )
 SELECT to_jsonb(totals)||to_jsonb(state)||to_jsonb(contracts)||jsonb_build_object(
 'scope','verified_canonical_observations','currency','BRL','asOf',clock_timestamp(),
 'recurringItems',coalesce((SELECT jsonb_agg(to_jsonb(item_totals) ORDER BY offer_code) FROM item_totals),'[]'::jsonb),
 'queue',public.billing_queue_health()) INTO out_json FROM totals CROSS JOIN state CROSS JOIN contracts;
 RETURN out_json;
END $$;
REVOKE ALL ON FUNCTION public.billing_finance_overview_v3() FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.billing_finance_overview_v3() TO authenticated;

-- Scoped provider identity for Control payment/refund actions. No browser
-- can supply a payment status, a tenant id or a refundable amount.
CREATE FUNCTION public.billing_control_payment_identity(p_payment text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb;
BEGIN
 PERFORM billing_private.require_replay_admin();
 SELECT jsonb_build_object('storeId',b.store_id,'amountCents',b.charge_cents,
 'customerId',s.customer_ref,'subscriptionId',CASE WHEN b.kind='proportional' THEN NULL ELSE s.provider_id END,
 'reference',CASE WHEN b.kind='proportional' THEN 'katalu-commercial-'||b.operation_id::text ELSE NULL END,
 'status',c.status,'environment',b.environment,'dueOn',b.coverage_from)
 INTO result FROM commercial_private.operation_payment_bindings b
 JOIN public.subscriptions s ON s.id=b.subscription_id AND s.store_id=b.store_id AND s.provider_environment=b.environment
 JOIN public.billing_charges c ON c.provider_payment_id=b.provider_payment_id AND c.entitlement_id=s.id AND c.store_id=s.store_id
 JOIN billing_private.accounts a ON a.environment=b.environment AND a.account_id::text=b.account_id
 JOIN public.platform_billing_environment cfg ON cfg.singleton AND cfg.environment=a.environment
 WHERE b.provider_payment_id=p_payment;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.billing_control_payment_identity(text) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.billing_control_payment_identity(text) TO authenticated;

-- Preserve the original reviewed administrative reservation and MFA proof,
-- but remove the ability to attest a completed refund without fenced evidence.
CREATE OR REPLACE FUNCTION public.control_refund_update_verified(actor uuid,session_id uuid,token_exp bigint,payment text,new_state text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF control_private.verified_admin_session(actor,session_id,token_exp) IS NOT TRUE THEN RAISE insufficient_privilege;END IF;
 IF new_state='confirmed' AND NOT EXISTS(
  SELECT 1 FROM control_private.refund_requests rr
  JOIN commercial_private.operation_payment_bindings b ON b.provider_payment_id=rr.payment_id AND b.store_id=rr.store_id AND b.charge_cents=rr.amount_cents
  JOIN public.billing_charges c ON c.provider_payment_id=b.provider_payment_id AND c.entitlement_id=b.subscription_id AND c.status='reversed'
  JOIN LATERAL (SELECT o.* FROM billing_private.observations o JOIN billing_private.jobs j ON j.id=o.job_id
    WHERE o.payment_id=b.provider_payment_id AND o.contract_id=b.subscription_id AND j.environment=b.environment AND j.account_id::text=b.account_id
    ORDER BY o.observation_sequence DESC LIMIT 1) evidence ON true
  WHERE rr.payment_id=payment AND evidence.result='applied' AND evidence.provider_status='REFUNDED'
    AND evidence.refund_done_cents=rr.amount_cents AND evidence.adjudication_code IS NULL
 ) THEN RAISE EXCEPTION 'BILLING_REFUND_NOT_VERIFIED';END IF;
 PERFORM public.control_refund_update(actor,payment,new_state);
END $$;
REVOKE ALL ON FUNCTION public.control_refund_update_verified(uuid,uuid,bigint,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.control_refund_update_verified(uuid,uuid,bigint,text,text) TO service_role;

-- A provider-confirmed refund finishes an existing administrative request
-- without requiring its original admin to remain online.
CREATE FUNCTION billing_private.finalize_control_refund() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE rr control_private.refund_requests%ROWTYPE;
BEGIN
 IF NEW.result<>'applied' OR NEW.provider_status<>'REFUNDED' OR NEW.refund_done_cents IS DISTINCT FROM NEW.amount_cents OR NEW.adjudication_code IS NOT NULL THEN RETURN NEW;END IF;
 UPDATE control_private.refund_requests r SET state='confirmed',updated_at=clock_timestamp()
 WHERE r.payment_id=NEW.payment_id AND r.state<>'confirmed' AND r.amount_cents=NEW.amount_cents
 AND EXISTS(SELECT 1 FROM commercial_private.operation_payment_bindings b
 JOIN billing_private.jobs j ON j.id=NEW.job_id AND j.environment=b.environment AND j.account_id::text=b.account_id
 JOIN public.billing_charges c ON c.provider_payment_id=b.provider_payment_id AND c.status='reversed' AND c.entitlement_id=b.subscription_id
 WHERE b.provider_payment_id=r.payment_id AND b.subscription_id=NEW.contract_id AND b.store_id=r.store_id)
 RETURNING * INTO rr;
 IF FOUND THEN INSERT INTO control_private.account_operations(actor_id,target_id,action,reason,outcome)
 VALUES(rr.actor_id,rr.store_id,'refund',rr.reason,'completed');END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION billing_private.finalize_control_refund() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER zzzz_roberto_control_refund AFTER INSERT ON billing_private.observations
 FOR EACH ROW EXECUTE FUNCTION billing_private.finalize_control_refund();
COMMIT;
