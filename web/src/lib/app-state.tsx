import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api } from "../api/client";
import type { PublicConfig, User } from "../api/types";

interface AppState {
  config: PublicConfig | null;
  configError: string | null;
  user: User | null;
  userLoaded: boolean;
  refreshUser: () => Promise<void>;
  setUser: (user: User | null) => void;
}

const AppContext = createContext<AppState | null>(null);

export const AppProvider = ({ children }: { children: ReactNode }) => {
  const [config, setConfig] = useState<PublicConfig | null>(null);
  const [configError, setConfigError] = useState<string | null>(null);
  const [user, setUserState] = useState<User | null>(null);
  const [userLoaded, setUserLoaded] = useState(false);
  const version = useRef(0);

  const setUser = useCallback((next: User | null) => {
    version.current += 1;
    setUserState(next);
    setUserLoaded(true);
  }, []);

  const refreshUser = useCallback(async () => {
    const started = ++version.current;
    let next: User | null = null;
    try {
      next = (await api.me()).user;
    } catch {
      next = null;
    }
    if (started !== version.current) return;
    setUserState(next);
    setUserLoaded(true);
  }, []);

  useEffect(() => {
    api
      .config()
      .then(setConfig)
      .catch((error: Error) => setConfigError(error.message));
    void refreshUser();
  }, [refreshUser]);

  const value = useMemo(
    () => ({ config, configError, user, userLoaded, refreshUser, setUser }),
    [config, configError, user, userLoaded, refreshUser, setUser],
  );
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export const useApp = (): AppState => {
  const value = useContext(AppContext);
  if (!value) throw new Error("useApp must be used inside AppProvider");
  return value;
};

export const usePlan = (planId: string | undefined) => {
  const { config } = useApp();
  return config?.plans.find((p) => p.id === planId) ?? null;
};
