export type DiscountLine={quantity:number;price_cents:number};
export type NetLine<T extends DiscountLine>=T & {price_cents:number;quantity:number};
/** Allocate an order-level discount exactly in cents, without losing quantity. */
export function discountedLines<T extends DiscountLine>(lines:T[],discount:number):NetLine<T>[]{
 if(!lines.length||!Number.isSafeInteger(discount)||discount<0)throw new Error("Desconto inválido.");
 let total=0;
 for(const line of lines){
  if(!Number.isSafeInteger(line.quantity)||line.quantity<1||!Number.isSafeInteger(line.price_cents)||line.price_cents<0)throw new Error("Item inválido.");
  total+=line.quantity*line.price_cents;
 }
 if(!Number.isSafeInteger(total)||total<=discount)throw new Error("Desconto inválido.");
 let cumulative=0,allocated=0;
 const output:NetLine<T>[]=[];
 for(const line of lines){
  cumulative+=line.quantity*line.price_cents;
  const next=Number(BigInt(cumulative)*BigInt(discount)/BigInt(total));
  const net=line.quantity*line.price_cents-(next-allocated);allocated=next;
  const low=Math.floor(net/line.quantity),highCount=net%line.quantity,lowCount=line.quantity-highCount;
  if(lowCount)output.push({...line,quantity:lowCount,price_cents:low});
  if(highCount)output.push({...line,quantity:highCount,price_cents:low+1});
 }
 return output;
}
