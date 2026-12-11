import "server-only";

import { createClient } from "@supabase/supabase-js";

export type PastagemPiquete = {
  piquete_id: string;
  nome: string | null;
  area_ha: number | null;
  tipo_pasto: string | null;
  capacidade_ua: number | null;
  status: string | null;
  ultima_movimentacao_em: string | null;
};

export type PastagemSnapshot = {
  data_status: "empty" | "available" | "partial";
  resumo: {
    escopo: "propriedade_autenticada";
    qtd_piquetes: number;
    area_total_ha: number | null;
    area_ativa_ha: number | null;
    animais_total: null;
    ua_total: null;
    ua_por_ha_atual: null;
    ua_por_ha_suportada: number | null;
    ua_suportada_ativa: null;
    pressao_pastagem_score: null;
    risco_pastagem: "indeterminado";
    decisao_recomendada: string;
    ultima_movimentacao_em: string | null;
  };
  kpis: {
    total_piquetes: number;
    ocupados: number | null;
    area_total_ha: number | null;
  };
  piquetes: PastagemPiquete[];
  alertas: Array<{
    tipo: "info" | "atencao";
    titulo: string;
    detalhe: string;
  }>;
  fontes: {
    resumo: "vw_pastagem_operacional_resumo";
    detalhes: "piquete_status_view";
    titularidade: "piquetes.user_id";
  };
};

function requiredEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`ENV ausente: ${name}`);
  }
  return value;
}

function numberOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === "") {
    return null;
  }

  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function normalizeStatus(value: unknown): string {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_");
}

/**
 * Lê somente o escopo da propriedade autenticada.
 *
 * A view de resumo já agrega por user_id. Para a view de detalhes de piquetes,
 * que não expõe user_id, primeiro obtemos os IDs da tabela base filtrando
 * piquetes.user_id e depois restringimos a view a esses IDs.
 */
export async function getPastagemSnapshot(
  userId: string
): Promise<PastagemSnapshot> {
  if (!userId) {
    throw new Error("Identidade da propriedade ausente.");
  }

  const supabase = createClient(
    requiredEnv("NEXT_PUBLIC_SUPABASE_URL"),
    requiredEnv("SUPABASE_SERVICE_ROLE_KEY"),
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    }
  );

  const [summaryResult, ownerPiquetesResult] = await Promise.all([
    supabase
      .from("vw_pastagem_operacional_resumo")
      .select(
        "total_pastagens,total_piquetes,area_total_ha,area_media_ha,area_piquetes_ha,capacidade_suporte_ua,ultimo_plantio,ultima_adubacao"
      )
      .eq("user_id", userId)
      .maybeSingle(),
    supabase
      .from("piquetes")
      .select("id")
      .eq("user_id", userId),
  ]);

  if (summaryResult.error) {
    throw new Error("Falha ao consultar o resumo operacional da pastagem.");
  }

  if (ownerPiquetesResult.error) {
    throw new Error("Falha ao identificar os piquetes da propriedade.");
  }

  const ownedPiqueteIds = [
    ...new Set(
      (ownerPiquetesResult.data ?? [])
        .map((row) => row.id)
        .filter((id): id is string => typeof id === "string" && id.length > 0)
    ),
  ];

  const summary = summaryResult.data;

  if (!summary && ownedPiqueteIds.length > 0) {
    throw new Error("Resumo e titularidade dos piquetes estão inconsistentes.");
  }

  let piquetes: PastagemPiquete[] = [];

  if (ownedPiqueteIds.length > 0) {
    const detailsResult = await supabase
      .from("piquete_status_view")
      .select(
        "piquete_id,nome,area_ha,tipo_pasto,capacidade_ua,status,ultima_movimentacao_em"
      )
      .in("piquete_id", ownedPiqueteIds)
      .order("nome", { ascending: true });

    if (detailsResult.error) {
      throw new Error("Falha ao consultar os detalhes dos piquetes da propriedade.");
    }

    piquetes = (detailsResult.data ?? []).map((row) => ({
      piquete_id: String(row.piquete_id),
      nome: typeof row.nome === "string" ? row.nome : null,
      area_ha: numberOrNull(row.area_ha),
      tipo_pasto: typeof row.tipo_pasto === "string" ? row.tipo_pasto : null,
      capacidade_ua: numberOrNull(row.capacidade_ua),
      status: typeof row.status === "string" ? row.status : null,
      ultima_movimentacao_em:
        typeof row.ultima_movimentacao_em === "string"
          ? row.ultima_movimentacao_em
          : null,
    }));
  }

  const summaryCount = numberOrNull(summary?.total_piquetes);
  const sourceCount = summaryCount ?? ownedPiqueteIds.length;
  const detailsComplete = piquetes.length === ownedPiqueteIds.length;
  const summaryConsistent =
    sourceCount === ownedPiqueteIds.length &&
    (!summary || sourceCount === numberOrNull(summary.total_piquetes));

  const statusDataComplete =
    detailsComplete &&
    piquetes.every((piquete) => piquete.status !== null);

  const occupiedPiquetes = piquetes.filter((piquete) =>
    normalizeStatus(piquete.status).includes("ocupado")
  );

  const areaPiquetesHa = numberOrNull(summary?.area_piquetes_ha);
  const capacidadeSuporteUa = numberOrNull(summary?.capacidade_suporte_ua);
  const capacityDataComplete =
    detailsComplete &&
    piquetes.every(
      (piquete) =>
        piquete.area_ha !== null && piquete.capacidade_ua !== null
    );
  const uaPorHaSuportada =
    capacityDataComplete &&
    areaPiquetesHa !== null &&
    areaPiquetesHa > 0 &&
    capacidadeSuporteUa !== null
      ? capacidadeSuporteUa / areaPiquetesHa
      : null;

  const areaAtivaDisponivel =
    statusDataComplete &&
    piquetes.every((piquete) => piquete.area_ha !== null);

  const areaAtivaHa = areaAtivaDisponivel
    ? occupiedPiquetes.reduce(
        (total, piquete) => total + (piquete.area_ha as number),
        0
      )
    : null;

  const movementDates = piquetes
    .map((piquete) => piquete.ultima_movimentacao_em)
    .filter((value): value is string => Boolean(value))
    .sort((a, b) => b.localeCompare(a));

  const dataStatus: PastagemSnapshot["data_status"] =
    !summary && ownedPiqueteIds.length === 0
      ? "empty"
      : detailsComplete && summaryConsistent
        ? "available"
        : "partial";

  const alertas: PastagemSnapshot["alertas"] = [];

  if (!detailsComplete || !summaryConsistent || !statusDataComplete) {
    alertas.push({
      tipo: "atencao",
      titulo: "Resumo operacional parcial",
      detalhe:
        "A quantidade de piquetes identificada na tabela de titularidade não coincide integralmente com as fontes de resumo e detalhe, ou faltam estados de ocupação. Os indicadores derivados foram mantidos indisponíveis.",
    });
  }

  if (!capacityDataComplete && ownedPiqueteIds.length > 0) {
    alertas.push({
      tipo: "info",
      titulo: "Capacidade por hectare indisponível",
      detalhe:
        "Há piquetes sem área ou capacidade de suporte cadastrada. A densidade de suporte não foi estimada.",
    });
  }

  alertas.push({
    tipo: "info",
    titulo: "Lotação e pressão aguardam medições vinculadas",
    detalhe:
      "A fonte atual informa piquetes, áreas e capacidade configurada, mas não confirma UA atual por piquete, chuva acumulada, dias sem chuva nem recuperação da forragem. Por isso, a NURA não atribui score nem classifica risco baixo ou alto sem esses dados.",
  });

  return {
    data_status: dataStatus,
    resumo: {
      escopo: "propriedade_autenticada",
      qtd_piquetes: ownedPiqueteIds.length,
      area_total_ha: numberOrNull(summary?.area_total_ha),
      area_ativa_ha: areaAtivaHa,
      animais_total: null,
      ua_total: null,
      ua_por_ha_atual: null,
      ua_por_ha_suportada: uaPorHaSuportada,
      ua_suportada_ativa: null,
      pressao_pastagem_score: null,
      risco_pastagem: "indeterminado",
      decisao_recomendada:
        "Aguardar vínculo validado da lotação animal aos piquetes e dados climáticos e de recuperação da forragem antes de pontuar a pressão de pastejo.",
      ultima_movimentacao_em: movementDates[0] ?? null,
    },
    kpis: {
      total_piquetes: ownedPiqueteIds.length,
      ocupados: statusDataComplete ? occupiedPiquetes.length : null,
      area_total_ha: areaPiquetesHa,
    },
    piquetes,
    alertas,
    fontes: {
      resumo: "vw_pastagem_operacional_resumo",
      detalhes: "piquete_status_view",
      titularidade: "piquetes.user_id",
    },
  };
}
