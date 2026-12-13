"use client";

import { useEffect } from "react";

const STORAGE_KEY = "pecuariatech_attribution_v1";

type Attribution = {
  ref?: string;
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_content?: string;
  utm_term?: string;
};

function clean(value: string | null, maxLength: number) {
  const normalized = value?.trim().slice(0, maxLength) ?? "";
  return normalized || undefined;
}

export default function AttributionCapture() {
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const storedRaw = window.sessionStorage.getItem(STORAGE_KEY);
      let stored: Attribution = {};

      if (storedRaw) {
        try {
          const parsed = JSON.parse(storedRaw);
          if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
            stored = parsed as Attribution;
          }
        } catch {
          stored = {};
        }
      }

      // A new explicit referral link replaces a previously stored referral.
      // Campaign UTMs retain their first-touch values for this browser tab.
      const next: Attribution = {
        ref: clean(params.get("ref"), 64)?.toUpperCase() || stored.ref,
        utm_source: stored.utm_source || clean(params.get("utm_source"), 120),
        utm_medium: stored.utm_medium || clean(params.get("utm_medium"), 120),
        utm_campaign: stored.utm_campaign || clean(params.get("utm_campaign"), 160),
        utm_content: stored.utm_content || clean(params.get("utm_content"), 160),
        utm_term: stored.utm_term || clean(params.get("utm_term"), 160),
      };

      if (Object.values(next).some(Boolean)) {
        window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      }
    } catch {
      // Attribution capture is best-effort and never blocks normal navigation.
    }
  }, []);

  return null;
}
