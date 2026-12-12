import type {CommercialDecision,CommercialOperation} from "./operation-contract.ts";

export type ProviderKey="mercadopago"|"melhorenvio"|"bling"|"google_shopping"|"custom_domain"|"tiktok_shop"|"ai";
export type ConnectionState="not_connected"|"connected_unverified"|"needs_reauthorization"|"configured"|"not_homologated"|"unknown";
export type OperationalState="commercial_blocked"|"not_connected"|"needs_verification"|"configured"|"not_homologated";
export type ConfigurationState="missing"|"configured"|"not_homologated"|"unknown";
export type AuthenticationState="not_authenticated"|"authenticated_unverified"|"reauthorization_required"|"not_applicable"|"unknown";
export type SynchronizationState="not_started"|"pending"|"ready"|"failed"|"not_applicable"|"unknown";
export type FailureState="none"|"contract_denied"|"authorization_expired"|"provider_unavailable"|"not_homologated";

export type IntegrationStatus={
 provider:ProviderKey;
 entitlement:CommercialDecision;
 configuration:ConfigurationState;
 authentication:AuthenticationState;
 connection:ConnectionState;
 providerApproval:"unknown"|"not_applicable";
 operational:OperationalState;
 synchronization:SynchronizationState;
 failure:FailureState;
 reconnectRequired:boolean;
 message:string;
 checkedAt:null; // no invented polling timestamp or inferred provider state
};
export const providerOperations:Record<ProviderKey,CommercialOperation>={
 mercadopago:"integration.mercadopago",
 melhorenvio:"integration.melhorenvio",
 bling:"integration.bling",
 google_shopping:"integration.google_shopping",
 custom_domain:"integration.custom_domain",
 tiktok_shop:"integration.tiktok_shop",
 ai:"ai.consume",
};
type Observed={sync?:SynchronizationState;providerUnavailable?:boolean};

/** One commercial decision, many independent provider observations.
 * A paid entitlement NEVER asserts authentication, live provider verification
 * or approval of Google Shopping / TikTok Shop. No credentials in this DTO. */
export function composeIntegrationStatus(
 provider:ProviderKey,entitlement:CommercialDecision,
 connection:ConnectionState,observed:Observed={},
):IntegrationStatus{
 const unsupported=provider==="tiktok_shop"||connection==="not_homologated";
 const commercial=entitlement.allowed;
 const configuration:ConfigurationState=unsupported?"not_homologated":
  connection==="unknown"?"unknown":connection==="not_connected"?"missing":"configured";
 const authentication:AuthenticationState=provider==="custom_domain"||provider==="ai"||provider==="google_shopping"?"not_applicable":
  connection==="needs_reauthorization"?"reauthorization_required":
  connection==="connected_unverified"?"authenticated_unverified":
  connection==="configured"?"unknown":"not_authenticated";
 const operational:OperationalState=unsupported?"not_homologated":
  !commercial?"commercial_blocked":
  connection==="not_connected"?"not_connected":
  connection==="unknown"?"needs_verification":connection==="needs_reauthorization"?"needs_verification":
  connection==="connected_unverified"?"needs_verification":"configured";
 const failure:FailureState=unsupported?"not_homologated":
  !commercial?"contract_denied":
  connection==="needs_reauthorization"?"authorization_expired":
  (observed.providerUnavailable||connection==="unknown")?"provider_unavailable":"none";
 const message=operational==="commercial_blocked"?"Recurso não liberado pelo contrato.":
  operational==="not_homologated"?"Integração ainda não homologada. Nenhuma conta foi aprovada.":
  operational==="not_connected"?"Conecte ou configure o serviço para continuar.":
  operational==="needs_verification"?"Conta vinculada. Verifique novamente o acesso com o provedor.":
  "Configuração registrada. A aprovação externa ainda deve ser verificada.";
 return {
  provider,entitlement,configuration,authentication,connection,operational,
  providerApproval:provider==="custom_domain"||provider==="ai"?"not_applicable":"unknown",
  synchronization:observed.sync??(provider==="custom_domain"||provider==="ai"?"not_applicable":"unknown"),
  failure,reconnectRequired:authentication==="reauthorization_required",
  message,checkedAt:null,
 };
}
