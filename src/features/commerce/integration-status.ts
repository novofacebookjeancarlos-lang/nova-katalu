import type {CommercialDecision,CommercialOperation} from "./operation-contract";

export type ProviderKey="mercadopago"|"melhorenvio"|"bling"|"google_shopping"|"custom_domain"|"tiktok_shop";
export type ConnectionState="not_connected"|"connected_unverified"|"needs_reauthorization"|"configured"|"not_homologated";
export type OperationalState="commercial_blocked"|"not_connected"|"needs_verification"|"configured"|"not_homologated";
export type IntegrationStatus={
 provider:ProviderKey; entitlement:CommercialDecision;
 connection:ConnectionState; operational:OperationalState;
 providerApproval:"unknown"|"not_applicable";
 message:string; checkedAt:null;
};
export const providerOperations:Record<ProviderKey,CommercialOperation>={
 mercadopago:"integration.mercadopago",melhorenvio:"integration.melhorenvio",
 bling:"integration.bling",google_shopping:"integration.google_shopping",
 custom_domain:"integration.custom_domain",tiktok_shop:"integration.tiktok_shop",
};

export function composeIntegrationStatus(
 provider:ProviderKey,entitlement:CommercialDecision,connection:ConnectionState,
):IntegrationStatus{
 const commercial=entitlement.allowed;
 const operational:OperationalState=provider==="tiktok_shop"?"not_homologated":
  !commercial?"commercial_blocked":
  connection==="not_connected"?"not_connected":
  connection==="needs_reauthorization"?"needs_verification":
  connection==="connected_unverified"?"needs_verification":
  connection==="not_homologated"?"not_homologated":"configured";
 const message=operational==="commercial_blocked"?"Recurso não liberado pelo contrato.":
  operational==="not_homologated"?"Integração ainda não homologada. Nenhuma conta foi conectada.":
  operational==="not_connected"?"Conecte a conta do serviço para continuar.":
  operational==="needs_verification"?"Conta vinculada. Verifique novamente o acesso com o provedor.":
  "Configuração registrada. A aprovação externa ainda deve ser verificada.";
 return {provider,entitlement,connection,operational,providerApproval:provider==="custom_domain"?"not_applicable":"unknown",message,checkedAt:null};
}
