"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { DashboardDTO } from "../DashboardContext";

const RETRY_MAX = 3;
const RETRY_DELAY_BASE = 1000;

export function useDashboardBootstrap() {
  const pathname = usePathname();
  const [data, setData] = useState<DashboardDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const refetch = useCallback(() => {
    setRefreshKey((current) => current + 1);
  }, []);

  useEffect(() => {
    let isMounted = true;
    const controller = new AbortController();

    const fetchWithRetry = async (attempt: number): Promise<DashboardDTO> => {
      try {
        // A identidade vem exclusivamente da sessão validada por /api/dashboard.
        const response = await fetch("/api/dashboard", {
          signal: controller.signal,
          cache: "no-store",
          credentials: "same-origin",
          headers: { Accept: "application/json" },
        });

        if (!response.ok) {
          const errorData = await response.json().catch(() => ({}));
          throw new Error(errorData.error || ("HTTP " + response.status));
        }

        const payload = await response.json();
        if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
          throw new Error("Resposta inválida do Dashboard.");
        }

        return payload as DashboardDTO;
      } catch (cause) {
        if (controller.signal.aborted || attempt >= RETRY_MAX) {
          throw cause;
        }

        await new Promise((resolve) =>
          setTimeout(resolve, RETRY_DELAY_BASE * attempt)
        );

        if (controller.signal.aborted) {
          throw cause;
        }

        return fetchWithRetry(attempt + 1);
      }
    };

    const load = async () => {
      setLoading(true);
      setError(null);

      try {
        const result = await fetchWithRetry(1);
        if (isMounted) {
          setData(result);
          setLoading(false);
        }
      } catch (cause) {
        if (!isMounted || controller.signal.aborted) return;

        setError(
          cause instanceof Error
            ? cause.message
            : "Erro ao carregar dados do Dashboard."
        );
        setLoading(false);
      }
    };

    void load();

    return () => {
      isMounted = false;
      controller.abort();
    };
  }, [pathname, refreshKey]);

  return { data, loading, error, refetch };
}
