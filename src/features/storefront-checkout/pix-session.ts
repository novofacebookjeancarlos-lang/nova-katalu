import type {CardChallenge} from "./card-brick-state";
export type PixDisplay = {paymentId:string;qrCode:string;qrCodeBase64:string;expiresAt:string};
export type PixState = {orderId?:string;totalCents?:number;status?:string;needsReview?:boolean;pix?:PixDisplay;method?:"pix"|"card";publicKey?:string;challenge?:CardChallenge};
export type PixSession = {key:string;initial?:PixState};
const storageKey=(slug:string)=>"katalu-pix:"+slug;
export function readPixSession(slug:string):PixSession|null{
  try{const key=sessionStorage.getItem(storageKey(slug));return key&&/^[0-9a-f-]{36}$/i.test(key)?{key}:null;}catch{return null;}
}
export function persistPixSession(slug:string,session:PixSession|null){
  try{if(session)sessionStorage.setItem(storageKey(slug),session.key);else sessionStorage.removeItem(storageKey(slug));}catch{}
}
export const terminal=(status?:string)=>["paid","failed","refunded","disputed"].includes(status??"");


