/** Typography-first wordmark, independent from the merchant-uploaded logo. */
export function NorteMark({large=false}:{large?:boolean}){
 return <span className={large?"pm-norte-mark pm-norte-large":"pm-norte-mark"} role="img" aria-label="Norte Estúdio">
  <span className="pm-norte-symbol" aria-hidden="true"><i/><i/><i/></span>
  <span className="pm-norte-type"><b>NORTE</b><small>ESTÚDIO</small></span>
 </span>;
}
