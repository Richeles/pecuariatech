"use client";

import { createContext, useCallback, useContext, useState, ReactNode } from "react";
import { useDashboardBootstrap } from "./hooks/useDashboardBootstrap";

export type DashboardDTO = {
  schema_version: string;
  api_version: string;
  cache_hit: boolean;
  user_id: string;
  timestamp: string;
  score_pi: number | null;
  roi: number | null;
  margem: number | null;
  ebitda: number | null;
  gmd: number | null;
  lotacao: number | null;
  capital_score: number | null;
  governanca: number | null;
  esg: number | null;
  compliance: number | null;
  rastreabilidade: number | null;
  maturidade_digital: number | null;
  capital_intelectual: number | null;
  risco_estrutural: string;
  quantidade?: number;
  peso_medio?: number;
  area_total_ha?: number;
};

type DashboardContextValue = {
  data: DashboardDTO | null;
  loading: boolean;
  error: Error | null;
  refetch: () => void;
  dashboardRefreshKey: number;
  triggerDashboardRefresh: () => void;
};

const DashboardContext = createContext<DashboardContextValue | null>(null);

export function useDashboard() {
  const context = useContext(DashboardContext);

  if (!context) {
    throw new Error("useDashboard must be used within DashboardProvider");
  }

  return context;
}

export function DashboardProvider({ children }: { children: ReactNode }) {
  const { data, loading, error, refetch } = useDashboardBootstrap();
  const [dashboardRefreshKey, setDashboardRefreshKey] = useState(0);

  const triggerDashboardRefresh = useCallback(() => {
    setDashboardRefreshKey((current) => current + 1);
    refetch();
  }, [refetch]);

  const contextValue: DashboardContextValue = {
    data,
    loading,
    error: error ? new Error(error) : null,
    refetch: triggerDashboardRefresh,
    dashboardRefreshKey,
    triggerDashboardRefresh,
  };

  return (
    <DashboardContext.Provider value={contextValue}>
      {children}
    </DashboardContext.Provider>
  );
}

export default DashboardProvider;
