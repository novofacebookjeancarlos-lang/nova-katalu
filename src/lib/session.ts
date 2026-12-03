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
  return { db,session,recovery };
}
