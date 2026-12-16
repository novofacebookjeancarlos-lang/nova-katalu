import {useRef,useState} from "react";
/** Track explicit edits, not server normalization or object key ordering. */
export function useActionRevision(){
 const [revision,setRevision]=useState(0);
 return {revision:String(revision),markEdited:()=>setRevision(value=>value+1)};
}
/** Guard the whole operation, including multiple submit buttons and Enter. */
export function useActionLock(){
 const active=useRef(false);
 return {acquire(){if(active.current)return false;active.current=true;return true;},release(){active.current=false;}};
}
