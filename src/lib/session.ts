import { useEffect, useMemo, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { browserDb } from "./supabase";

export function useSession(monitorAccount = true) {
  const db = useMemo(browserDb, []);
  const [session,setSession] = useState<Session | null>();
  const [recovery,setRecovery] = useState(false);
  const latestToken = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!db) return;
    const { data } = db.auth.onAuthStateChange((event,value) => {
      if (event === "PASSWORD_RECOVERY") setRecovery(true);
      latestToken.current = value?.access_token;
      setSession(value);
    });
    return () => data.subscription.unsubscribe();
  },[db]);
  const userId = session?.user.id;
  useEffect(()=>{
    if(!db||!userId||!monitorAccount)return;
    let active=true,lastCheck=0;
    // The database enforces access on every request; this only signs out a blocked account promptly.
    // 5 min while the tab is visible (was 30s, even in background tabs) and on return after >60s away.
    const check=async()=>{
      const token = latestToken.current;
      lastCheck=Date.now();
      const {data,error}=await db.rpc("control_account_allowed");
      if(active&&!error&&data===false){
        const billing=await db.rpc("merchant_billing_locked");
        if(active&&(!billing.error&&billing.data===true))return;
        if(active&&token===latestToken.current){setSession(null);await db.auth.signOut({scope:"local"});}
      }
    };
    const tick=()=>{if(document.visibilityState==="visible"&&Date.now()-lastCheck>=5*60_000)void check().catch(()=>{});};
    const onVisible=()=>{if(document.visibilityState==="visible"&&Date.now()-lastCheck>60_000)void check().catch(()=>{});};
    tick();
    const timer=window.setInterval(tick,5*60_000);
    document.addEventListener("visibilitychange",onVisible);
    return()=>{active=false;window.clearInterval(timer);document.removeEventListener("visibilitychange",onVisible);};
  },[db,userId,monitorAccount]);
  return { db,session,recovery };
}
