export type Campaign={id:string;name:string;message:string;active:boolean;starts_at:string;ends_at:string|null};
export type Coupon={id:string;campaign_id:string|null;code:string;kind:"percent"|"fixed";value:number;minimum_cents:number;max_uses:number|null;first_purchase_only:boolean;active:boolean;starts_at:string;ends_at:string|null};
