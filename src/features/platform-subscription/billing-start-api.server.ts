/** Historical /api/billing/start address kept for client routing only.
 * All old independent-contract, personalized-v1/v2 and visual-onboarding
 * actions are rejected by the canonical commercial handler.
 * Financial activation remains Roberto's responsibility.
 */
export {commercialPost as billingStart} from "../commercial-core/canonical-api.server.ts";
