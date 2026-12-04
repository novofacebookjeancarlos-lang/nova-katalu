import { useEffect, useMemo, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { browserDb } from "./supabase";

export function useSession() {
  const db = useMemo(browserDb, []);
  const [session,setSession] = useState<Session | null>();
  const [recovery,setRecovery] = useState(false);
  useEffect(() => {
    if (!db) return;
    const { data } = db.auth.onAuthStateChange((event,value) => {
      if (event === "PASSWORD_RECOVERY") setRecovery(true);
      if (event === "SIGNED_OUT" || !value) setRecovery(false);
      setSession(value);
    });
    return () => data.subscription.unsubscribe();
  },[db]);
  useEffect(()=>{if(!db||!session)return;let active=true;const check=async()=>{const {data,error}=await db.rpc("control_account_allowed");if(active&&!error&&data===false){const billing=await db.rpc("merchant_billing_locked");if(active&&(!billing.error&&billing.data===true))return;if(active){setSession(null);await db.auth.signOut({scope:"local"});}}};void check().catch(()=>{});const timer=window.setInterval(()=>void check().catch(()=>{}),30000);return()=>{active=false;window.clearInterval(timer);};},[db,session?.access_token]);
  return { db,session,recovery };
}
