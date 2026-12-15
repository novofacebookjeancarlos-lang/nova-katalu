export type CatalogCheckout={payment:"pix"|"card"|"cash";fulfillment:"delivery"|"pickup";delivery_fee_cents?:number;needs_change?:boolean;tender_cents?:number;change_cents?:number;pickup_address?:string;address?:{street:string;number:string;district:string;city:string;state:string;zip?:string;complement?:string}};
export const paymentLabelsCatalog={pix:"Pix",card:"Cartão",cash:"Dinheiro"} as const;
export function addressText(a:CatalogCheckout["address"]){return a?[a.street+", "+a.number,a.complement,a.district,a.city+" - "+a.state,a.zip?"CEP "+a.zip:""].filter(Boolean).join(" · "):"";}
