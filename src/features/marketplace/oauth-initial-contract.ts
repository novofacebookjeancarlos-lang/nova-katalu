import {MarketplaceFault} from "./contract.ts";
import type {MerchantIdentity} from "../security-foundation/merchant-owner-session.server.ts";
export const marketplaceFault=(code:ConstructorParameters<typeof MarketplaceFault>[0])=>new MarketplaceFault(code);
export type OAuthAttempt=Readonly<{stateHash:string;nonceHash:string;storeId:string;encryptedVerifier:string;expiresAt:string;claimedAt:string|null}>;
export type VerifiedOAuthToken=Readonly<{accountId:string;access_token:string;refresh_token:string;expires_in:number}>;
export type InitialOAuthCommit=Readonly<{attempt:OAuthAttempt;claimedAt:string;identity:MerchantIdentity;accountId:string;encryptedAccess:string;encryptedRefresh:string;expiresAt:string}>;
/** Ports share commerce_oauth_attempts and commerce_connections. No new token store.
 * finalize must be transactional, re-check current ownership/session/rights,
 * consume the claimed attempt and insert only a previously absent connection. */
export interface InitialOAuthPorts {
 allowed(storeId:string,identity:MerchantIdentity):Promise<boolean>;
 hasConnection(storeId:string):Promise<boolean>;
 create(attempt:OAuthAttempt):Promise<void>;
 find(stateHash:string):Promise<OAuthAttempt|null>;
 claim(attempt:OAuthAttempt,claimedAt:string):Promise<boolean>;
 finalize(commit:InitialOAuthCommit):Promise<boolean>;
}
