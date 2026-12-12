/** Empty is a legitimate editing state. Never normalize a field to zero/one on each keystroke. */
export function quantityDraft(raw:string,max:number,min=0):string {
  if(raw==="")return "";
  const n=Number(raw);
  return Number.isFinite(n)?String(Math.max(min,Math.min(Math.max(min,Math.floor(max)),Math.floor(n)))):"";
}
export function quantityValue(raw:string,max:number,fallback=1,min=1):number {
  const n=raw===""?fallback:Number(raw);
  return Math.max(min,Math.min(Math.max(min,Math.floor(max)),Number.isFinite(n)?Math.floor(n):fallback));
}
export function numberOrBlank(value:number|undefined):number|"" {
  return typeof value==="number"&&Number.isFinite(value)?value:"";
}
export function numberFromDraft(raw:string,scale=1):number {
  return raw===""?NaN:scale===1?Number(raw):Math.round(Number(raw)*scale);
}
