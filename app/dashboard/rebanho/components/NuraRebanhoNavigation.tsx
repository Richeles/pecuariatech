"use client";

import { useEffect, useState } from "react";

type NavigationVariant = "sidebar" | "mobile";

const ITEMS = [
  { id: "overview", label: "Visão preventiva", emoji: "⌂", target: "nura-rebanho-overview" },
  { id: "vaccination", label: "Vacinação", emoji: "💉", target: "nura-rebanho-vaccination" },
  { id: "health", label: "Sanidade", emoji: "🩺", target: "nura-rebanho-health" },
  { id: "actions", label: "Ações preventivas", emoji: "✅", target: "nura-rebanho-actions" },
  { id: "radar", label: "Radar regional", emoji: "📡", target: "nura-rebanho-radar" },
  { id: "climate", label: "Clima e conforto", emoji: "🌤️", target: "nura-rebanho-climate" },
  { id: "management", label: "Manejo e lotação", emoji: "🌱", target: "nura-rebanho-management" },
  { id: "gmd", label: "GMD e engorda", emoji: "📈", target: "nura-rebanho-gmd" },
  { id: "data", label: "Dados pendentes", emoji: "📋", target: "nura-rebanho-data" },
] as const;

export default function NuraRebanhoNavigation({
  variant = "sidebar",
}: {
  variant?: NavigationVariant;
}) {
  const [activeItem, setActiveItem] = useState<string>("overview");

  useEffect(() => {
    const syncActiveItem = () => {
      const hash = window.location.hash.replace(/^#/, "");
      const current = ITEMS.find((item) => item.target === hash);
      setActiveItem(current?.id ?? "overview");
    };

    syncActiveItem();
    window.addEventListener("hashchange", syncActiveItem);
    window.addEventListener("popstate", syncActiveItem);
    return () => {
      window.removeEventListener("hashchange", syncActiveItem);
      window.removeEventListener("popstate", syncActiveItem);
    };
  }, []);

  if (variant === "mobile") {
    return (
      <nav
        aria-label="Navegação NURA Rebanho"
        className="flex gap-2 overflow-x-auto rounded-2xl border border-[#c4d7c8] bg-[#edf4ee] p-2 shadow-sm xl:hidden"
      >
        {ITEMS.map((item) => {
          const active = activeItem === item.id;
          return (
            <a
              key={item.id}
              href={`#${item.target}`}
              aria-current={active ? "page" : undefined}
              className={`inline-flex min-h-10 shrink-0 items-center gap-2 rounded-xl px-3 py-2 text-xs font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#168D75] ${
                active
                  ? "bg-[#153b2a] text-white shadow-sm"
                  : "text-[#244b34] hover:bg-[#d5e2d5]"
              }`}
            >
              <span aria-hidden="true">{item.emoji}</span>
              {item.label}
            </a>
          );
        })}
      </nav>
    );
  }

  return (
    <nav aria-label="Navegação NURA Rebanho" className="mt-6 space-y-1">
      {ITEMS.map((item) => {
        const active = activeItem === item.id;
        return (
          <a
            key={item.id}
            href={`#${item.target}`}
            aria-current={active ? "page" : undefined}
            className={`flex min-h-11 items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8DE0BF] ${
              active
                ? "border border-emerald-200/20 bg-emerald-300/15 font-bold text-white shadow-inner"
                : "font-medium text-[#e0f0e5] hover:bg-white/10 hover:text-white"
            }`}
          >
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/8 text-base" aria-hidden="true">
              {item.emoji}
            </span>
            <span className="min-w-0 flex-1">{item.label}</span>
            {active && <span className="h-1.5 w-1.5 rounded-full bg-[#8DE0BF]" aria-hidden="true" />}
          </a>
        );
      })}
    </nav>
  );
}
