/** BRL user-input encoding only; never a commercial quote, price policy or pro-rata. */
export function parseEnteredMonthlyPrice(input:string):number|null{
 const match=/^([0-9]{1,8})(?:,([0-9]{2}))?$/.exec(input.trim());
 if(!match)return null;
 const cents=Number(match[1])*100+Number(match[2]??"00");
 return Number.isSafeInteger(cents)&&cents>0&&cents<=2147483647?cents:null;
}
