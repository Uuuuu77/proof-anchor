'use client'

import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import type { Session, User } from "@supabase/supabase-js";

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  loading: boolean;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    let subscription: { unsubscribe: () => void } | null = null;
    // Guarded fallback: if the deferred Supabase load never resolves (no
    // rejection, no auth event), stop blocking the UI after 4 seconds.
    const fallback = window.setTimeout(() => {
      if (active) setLoading(false);
    }, 4000);

    import("@/integrations/supabase/client").then(({ supabase }) => {
      if (!active) return;
      const result = supabase.auth.onAuthStateChange((_event, s) => {
        setSession(s);
        setLoading(false);
      });
      subscription = result.data.subscription;

      supabase.auth.getSession().then(({ data: { session: s } }) => {
        if (!active) return;
        setSession(s);
        setLoading(false);
      }).catch(() => {
        if (active) setLoading(false);
      });
    }).catch(() => {
      if (active) setLoading(false);
    });

    return () => {
      active = false;
      window.clearTimeout(fallback);
      subscription?.unsubscribe();
    };
  }, []);

  const signOut = async () => {
    const { supabase } = await import("@/integrations/supabase/client");
    await supabase.auth.signOut();
  };

  return (
    <AuthContext.Provider value={{ session, user: session?.user ?? null, loading, signOut }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
};
