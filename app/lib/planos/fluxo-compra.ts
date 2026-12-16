export type CheckoutSearchParams = Record<string, string | string[] | undefined>;

export function checkoutPath(
  lang: "pt" | "es",
  plano?: string | string[] | null,
  periodo?: string | string[] | null,
  preco?: string | string[] | null,
) {
  if (typeof plano !== "string" || !plano || typeof periodo !== "string" || !periodo) {
    return null;
  }

  const params = new URLSearchParams({ plano, periodo });
  if (typeof preco === "string") params.set("preco_exibido_centavos", preco);
  return `/${lang}/checkout?${params}`;
}

export function cadastroPath(lang: "pt" | "es", checkout: string) {
  const params = new URLSearchParams(checkout.split("?")[1]);
  params.set("locale", lang);
  return `/cadastro?${params}`;
}

export function loginPath(lang: "pt" | "es", next: string, confirmation = false) {
  const params = new URLSearchParams({ next });
  if (confirmation) params.set("confirm", "true");
  return `/${lang}/login?${params}`;
}

export function retornoInterno(next: string | null) {
  if (!next?.startsWith("/") || next.startsWith("//") || next.includes("\\")) return null;
  const base = "https://www.pecuariatech.com";
  const url = new URL(next, base);
  if (url.origin !== base || url.pathname.startsWith("//")) return null;
  return url.pathname + url.search + url.hash;
}

type ContextoEntrada = {
  ativo?: boolean;
  is_admin?: boolean;
  gestor_cooperativa?: boolean;
};

export function destinoAposLogin(status: ContextoEntrada | null, rtv: boolean) {
  if (status?.is_admin === true) return "dashboard";
  if (rtv) return "dashboard/rtv";
  if (status?.gestor_cooperativa === true) {
    return status.ativo === true ? "escolher-painel" : "cooperativa";
  }
  return status?.ativo ? "dashboard" : "planos";
}
