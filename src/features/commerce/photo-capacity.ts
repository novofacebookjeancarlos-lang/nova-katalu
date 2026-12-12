/** A downward entitlement change does not destroy existing media.
 * Editing unchanged or decreased usage remains possible; only increases
 * beyond Adão's currently contracted limit are blocked.
 * Database triggers and the same store lock enforce the final transaction.
 */
export function permittedPhotoEdit(
 current:number,original:number,contracted:number,editingExisting:boolean,
):boolean{
 if(![current,original,contracted].every(Number.isSafeInteger)||
  current<0||original<0||contracted<1)return false;
 return current<=contracted||(editingExisting&&current<=original);
}
