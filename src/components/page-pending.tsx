/** Document-level skeletons: the critical CSS is in the root head, before hydration. */
export function PendingLines({label="Carregando conteúdo"}:{label?:string}){
 return <div className="kat-pending-lines" role="status" aria-label={label} aria-busy="true"><span aria-hidden="true"/><span aria-hidden="true"/><span aria-hidden="true"/></div>;
}
export function PendingProducts({label="Carregando produtos"}:{label?:string}){
 return <section className="kat-pending-products" role="status" aria-label={label} aria-busy="true">{[0,1,2,3].map(index=><div className="kat-pending-product" key={index} aria-hidden="true"><span/><span/><span/></div>)}</section>;
}
export function PagePending({storefront=false}:{storefront?:boolean}){
 return <main className="kat-page-pending" data-pending-kind={storefront?"storefront":"platform"} aria-busy="true">
  <div className="kat-pending-header" aria-hidden="true"><span/><span/><span/></div>
  <div className="kat-pending-content">
   {storefront?<PendingProducts label="Carregando vitrine"/>:<PendingLines label="Preparando a página"/>}
  </div>
 </main>;
}
