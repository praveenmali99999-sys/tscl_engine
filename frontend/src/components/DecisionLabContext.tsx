"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { ApiHealthResponse, SavedScenarioEntry } from "@/lib/contracts";
import { DEFAULT_API_BASE_URL, EngineApiError, checkApiHealth } from "@/lib/engineClient";
import { loadSavedScenarios, persistSavedScenarios } from "@/lib/formatters";

export type HealthState = "checking" | "online" | "offline";

interface DecisionLabContextValue {
  apiBaseUrl: string;
  setApiBaseUrl: (url: string) => void;
  /** Strictly in-memory React state only. NEVER persisted to localStorage or sessionStorage. */
  bearerToken: string;
  setBearerToken: (token: string) => void;
  healthState: HealthState;
  healthData: ApiHealthResponse | null;
  healthError: string | null;
  refreshHealth: () => Promise<void>;
  savedScenarios: SavedScenarioEntry[];
  upsertSavedScenario: (entry: SavedScenarioEntry) => void;
  removeSavedScenario: (id: string) => void;
  clearSavedScenarios: () => void;
}

const DecisionLabContext = createContext<DecisionLabContextValue | null>(null);

export function DecisionLabProvider({ children }: { children: React.ReactNode }) {
  const [apiBaseUrl, setApiBaseUrl] = useState<string>(DEFAULT_API_BASE_URL);
  // In-memory only: never persisted to localStorage/sessionStorage or hardcoded
  const [bearerToken, setBearerToken] = useState<string>("");
  const [healthState, setHealthState] = useState<HealthState>("checking");
  const [healthData, setHealthData] = useState<ApiHealthResponse | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [savedScenarios, setSavedScenarios] = useState<SavedScenarioEntry[]>([]);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    setSavedScenarios(loadSavedScenarios());
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (hydrated) {
      persistSavedScenarios(savedScenarios);
    }
  }, [savedScenarios, hydrated]);

  const refreshHealth = useCallback(async () => {
    setHealthState("checking");
    setHealthError(null);
    try {
      const data = await checkApiHealth({ apiBaseUrl, bearerToken });
      setHealthData(data);
      setHealthState("online");
    } catch (err) {
      setHealthData(null);
      setHealthState("offline");
      if (err instanceof EngineApiError) {
        setHealthError(err.detail);
      } else {
        setHealthError(err instanceof Error ? err.message : "Health check failed");
      }
    }
  }, [apiBaseUrl, bearerToken]);

  useEffect(() => {
    void refreshHealth();
  }, [refreshHealth]);

  const upsertSavedScenario = useCallback((entry: SavedScenarioEntry) => {
    setSavedScenarios((prev) => {
      const idx = prev.findIndex((s) => s.summary.scenarioName === entry.summary.scenarioName);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = entry;
        return next;
      }
      return [...prev, entry];
    });
  }, []);

  const removeSavedScenario = useCallback((id: string) => {
    setSavedScenarios((prev) => prev.filter((s) => s.id !== id));
  }, []);

  const clearSavedScenarios = useCallback(() => {
    setSavedScenarios([]);
  }, []);

  return (
    <DecisionLabContext.Provider
      value={{
        apiBaseUrl,
        setApiBaseUrl,
        bearerToken,
        setBearerToken,
        healthState,
        healthData,
        healthError,
        refreshHealth,
        savedScenarios,
        upsertSavedScenario,
        removeSavedScenario,
        clearSavedScenarios,
      }}
    >
      {children}
    </DecisionLabContext.Provider>
  );
}

export function useDecisionLab(): DecisionLabContextValue {
  const ctx = useContext(DecisionLabContext);
  if (!ctx) {
    throw new Error("useDecisionLab must be used inside DecisionLabProvider");
  }
  return ctx;
}
