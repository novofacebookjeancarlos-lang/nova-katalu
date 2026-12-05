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
  coalesce(b.store_id,t.store_id,s.store_id) AS store_id,b.operation_id,b.kind,b.coverage_from,b.coverage_until_exclusive,l.topup_id,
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
DECLARE s public.subscriptions%ROWTYPE; rights jsonb; commands jsonb;
BEGIN
 IF NOT commercial_private.owner_verified(p_store,p_actor) OR NOT public.commercial_verify_account(p_environment,p_account::text)
 THEN RAISE EXCEPTION 'BILLING_MERCHANT_SCOPE' USING ERRCODE='42501';END IF;
 SELECT * INTO s FROM public.subscriptions WHERE store_id=p_store AND kind='plan' AND provider_environment=p_environment;
 rights:=commercial_private.rights(p_store);
 SELECT coalesce(jsonb_agg(jsonb_build_object('operationId',o.id,'state',o.state,'kind',o.operation_kind,'scheduledFor',o.scheduled_for,
  'amountCents',f.charge_cents,'renewalOn',f.renewal_on,'validUntil',o.valid_until) ORDER BY o.created_at),'[]'::jsonb) INTO commands
 FROM commercial_private.operations o LEFT JOIN commercial_private.financial_quotes f ON f.quote_id=o.quote_id
 WHERE o.store_id=p_store AND o.actor_id=p_actor AND o.environment=p_environment AND o.account_id=p_account::text AND o.state IN ('reserved','pending','reconciling');
 RETURN jsonb_build_object('rights',rights,'subscriptionId',s.id,'verifiedMonthlyCents',s.monthly_cents,'nextDueOn',s.renewal_due_on,
  'financialStatus',s.status,'cancelAtPeriodEnd',s.cancel_at_period_end,'revision',s.commercial_revision,'operations',commands,
  'recurrencePending',EXISTS(SELECT 1 FROM billing_private.jobs j WHERE j.store_id=p_store AND j.environment=p_environment AND j.account_id=p_account AND j.kind='recurrence' AND j.state IN ('queued','processing','quarantined')),
  'invoices',billing_private.canonical_invoice_page(p_store,30,0));
END $$;
REVOKE ALL ON FUNCTION public.billing_merchant_snapshot(uuid,uuid,text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.billing_merchant_snapshot(uuid,uuid,text,uuid) TO service_role;

-- Replace the existing overview; never count a proportional receipt as monthly
-- recurrence, never use the offer's current price as a past invoice amount.
CREATE OR REPLACE FUNCTION public.billing_finance_overview_v3() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb;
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
 SELECT coalesce(sum(r.amount_cents) FILTER(WHERE b.kind IN ('initial','renewal')),0) gross_recurring_received,
 coalesce(sum(r.amount_cents) FILTER(WHERE b.kind='proportional'),0) gross_proportional_received,
 coalesce(sum(r.amount_cents) FILTER(WHERE r.topup_id IS NOT NULL),0) gross_topup_received
 FROM received r LEFT JOIN commercial_private.operation_payment_bindings b ON b.provider_payment_id=r.payment_id AND b.environment=r.environment AND b.account_id=r.account_id::text
 ), state AS (
 SELECT coalesce(sum(amount_cents) FILTER(WHERE provider_status='CONFIRMED' AND result='applied'),0) confirmed_not_received,
 coalesce(sum(refund_done_cents),0) completed_refunds_latest,
 count(*) FILTER(WHERE provider_status IN ('CHARGEBACK_REQUESTED','CHARGEBACK_DISPUTE','AWAITING_CHARGEBACK_REVERSAL')) disputes,
 count(*) FILTER(WHERE result='review' OR (result='observed' AND provider_status NOT IN ('PENDING','OVERDUE'))) needs_review,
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
 'queue',public.billing_queue_health()) INTO result FROM totals CROSS JOIN state CROSS JOIN contracts;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.billing_finance_overview_v3() FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.billing_finance_overview_v3() TO authenticated;
COMMIT;
