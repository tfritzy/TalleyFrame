import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { api } from "./api";
import type { Account, AppConfig } from "./types";

interface SessionValue {
  config: AppConfig | null;
  user: Account | null;
  loading: boolean;
  refresh: () => Promise<void>;
  setUser: (user: Account | null) => void;
}

const SessionContext = createContext<SessionValue | null>(null);

export const SessionProvider = ({ children }: { children: ReactNode }) => {
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [user, setUser] = useState<Account | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const me = await api<{ user: Account | null }>("/api/auth/me");
      setUser(me.user);
    } catch {
      setUser(null);
    }
  }, []);

  useEffect(() => {
    Promise.all([api<AppConfig>("/api/config").then(setConfig).catch(() => setConfig(null)), refresh()]).finally(() =>
      setLoading(false),
    );
  }, [refresh]);

  return (
    <SessionContext.Provider value={{ config, user, loading, refresh, setUser }}>{children}</SessionContext.Provider>
  );
};

export const useSession = (): SessionValue => {
  const value = useContext(SessionContext);
  if (!value) throw new Error("useSession must be used inside SessionProvider");
  return value;
};
