/** Public booleans only: no secrets, connection IDs, payment amount or alternative authority. */
export type PublicCheckoutStatus = {
  enabled:boolean;
  deliveryReady:boolean;
  pickup:boolean;
  shipping:boolean;
  manualDelivery?:boolean;
  pixEnabled:boolean;
  cardPublicKey:string|null;
};

export const unavailableCheckoutStatus: Readonly<PublicCheckoutStatus> = Object.freeze({
  enabled:false,deliveryReady:false,pickup:false,shipping:false,
  pixEnabled:false,cardPublicKey:null,
});

/** Untrusted API payloads fail closed, including partially cached old responses. */
export function normalizePublicCheckoutStatus(payload:unknown):PublicCheckoutStatus {
  if(!payload || typeof payload!=="object")return {...unavailableCheckoutStatus};
  const value=payload as Partial<PublicCheckoutStatus>;
  if(typeof value.enabled!=="boolean"||typeof value.deliveryReady!=="boolean"
      ||typeof value.pickup!=="boolean"||typeof value.shipping!=="boolean")
    return {...unavailableCheckoutStatus};
  if(!value.enabled)return {...unavailableCheckoutStatus};
  const deliveryReady=value.deliveryReady && (value.pickup||value.shipping);
  return {
    enabled:true,deliveryReady,
    pickup:value.pickup,shipping:value.shipping,...(value.manualDelivery===true?{manualDelivery:true}:{}),
    pixEnabled:deliveryReady && value.pixEnabled===true,
    cardPublicKey:deliveryReady && typeof value.cardPublicKey==="string"&&value.cardPublicKey.length>0
      ? value.cardPublicKey:null,
  };
}
