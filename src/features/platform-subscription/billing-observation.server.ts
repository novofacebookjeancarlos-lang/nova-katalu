import type { SupabaseClient } from "@supabase/supabase-js";
import type { AsaasEnvironment } from "../../lib/asaas.server.ts";
import { billingControls } from "./billing-durable-policy.ts";
import { requiredAccount } from "./asaas-verified-payment.ts";
import { assertBillingEnvironment, assertDurableBillingSchema } from "./billing-environment.server.ts";

/** No caller may submit a status or amount: only request a fresh fenced GET. */
export async function enqueueObservationIfDurable(db:SupabaseClient,environment:AsaasEnvironment,paymentId:string){
 const controls=billingControls();
 if(!controls.configurationPresent&&!controls.admit)return false;
 const account=requiredAccount(process.env.ASAAS_PLATFORM_ACCOUNT_ID);
 const wallet=requiredAccount(process.env.ASAAS_PLATFORM_WALLET_ID);
 await assertBillingEnvironment(db,environment);
 await assertDurableBillingSchema(db);
 const scope=await db.rpc("billing_account_matches",{p_environment:environment,p_account:account,p_wallet:wallet});
 if(scope.error||scope.data!==true)throw Error("BILLING_ACCOUNT_NOT_VERIFIED");
 const {data,error}=await db.rpc("billing_request_observation",{p_environment:environment,p_account:account,p_payment_id:paymentId});
 if(error||data!==true)throw Error("BILLING_INBOX_UNAVAILABLE");
 return true;
}
