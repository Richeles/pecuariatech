import "server-only";

import {
  montarOfertasComerciais,
  type CampanhaComercial,
  type PrecosOficiais,
} from "@/app/lib/planos/ofertas-comerciais";

export async function consultarOfertasComerciais(plano?: string) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceRoleKey) throw new Error("supabase_env_missing");

  const precosUrl = new URL("/rest/v1/planos_precos", url);
  precosUrl.searchParams.set("select", "plano_codigo,preco_mensal,preco_trimestral,preco_anual");
  precosUrl.searchParams.set("ativo", "eq.true");
  if (plano) precosUrl.searchParams.set("plano_codigo", `eq.${plano}`);

  const agora = new Date().toISOString();
  const campanhaUrl = new URL("/rest/v1/promocoes_comerciais", url);
  campanhaUrl.searchParams.set("select", "id,desconto,planos,periodos,data_inicio,data_fim");
  campanhaUrl.searchParams.set("ativo", "eq.true");
  campanhaUrl.searchParams.set("data_inicio", `lte.${agora}`);
  campanhaUrl.searchParams.set("data_fim", `gte.${agora}`);
  campanhaUrl.searchParams.set("order", "data_inicio.desc");
  campanhaUrl.searchParams.set("limit", "1");

  const options: RequestInit = {
    headers: { apikey: serviceRoleKey, Authorization: `Bearer ${serviceRoleKey}` },
    cache: "no-store",
  };

  const [precos, campanhas] = await Promise.all([
    fetch(precosUrl, options),
    fetch(campanhaUrl, options),
  ]);

  if (!precos.ok) throw new Error(`planos_precos_http_${precos.status}`);
  if (!campanhas.ok) throw new Error(`promotion_query_http_${campanhas.status}`);

  const [linhasPreco, linhasCampanha]: [PrecosOficiais[], CampanhaComercial[]] =
    await Promise.all([precos.json(), campanhas.json()]);

  if (!Array.isArray(linhasPreco) || !Array.isArray(linhasCampanha)) {
    throw new Error("invalid_commercial_catalog");
  }

  return montarOfertasComerciais(linhasPreco, linhasCampanha[0] ?? null, new Date());
}
