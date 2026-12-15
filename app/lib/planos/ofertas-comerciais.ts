const CAMPOS_PRECO = {
  mensal: "preco_mensal",
  trimestral: "preco_trimestral",
  anual: "preco_anual",
} as const;

export type PeriodoComercial = keyof typeof CAMPOS_PRECO;

export const DESCONTO_COMERCIAL_MINIMO = 5;
export const DESCONTO_COMERCIAL_MAXIMO = 75;

export function descontoComercialValido(desconto: number) {
  return Number.isInteger(desconto)
    && desconto >= DESCONTO_COMERCIAL_MINIMO
    && desconto <= DESCONTO_COMERCIAL_MAXIMO;
}

export type PrecosOficiais = {
  plano_codigo: string;
} & Record<(typeof CAMPOS_PRECO)[PeriodoComercial], number | string | null>;

export type CampanhaComercial = {
  id: string;
  desconto: number | string;
  planos: string[];
  periodos: string[];
  data_inicio: string;
  data_fim: string;
};

export type OfertaComercial = {
  precoBaseCentavos: number;
  precoFinalCentavos: number;
  promocao: {
    id: string;
    desconto: number;
    validadoEm: string;
    dataFim: string;
  } | null;
};

export type CatalogoComercial = Record<
  string,
  Partial<Record<PeriodoComercial, OfertaComercial>>
>;

export function periodoComercial(valor: string): valor is PeriodoComercial {
  return Object.hasOwn(CAMPOS_PRECO, valor);
}

export function montarOfertasComerciais(
  precos: PrecosOficiais[],
  campanha: CampanhaComercial | null,
  agora: Date,
): CatalogoComercial {
  const instante = agora.getTime();
  const desconto = Number(campanha?.desconto);
  const inicio = Date.parse(campanha?.data_inicio ?? "");
  const fim = Date.parse(campanha?.data_fim ?? "");
  const campanhaVigente = campanha &&
    Boolean(campanha.id) &&
    descontoComercialValido(desconto) &&
    Array.isArray(campanha.planos) &&
    Array.isArray(campanha.periodos) &&
    inicio <= instante &&
    instante <= fim
    ? campanha
    : null;

  return Object.fromEntries(precos.map((registro) => {
    const ofertas: Partial<Record<PeriodoComercial, OfertaComercial>> = {};

    for (const periodo of Object.keys(CAMPOS_PRECO) as PeriodoComercial[]) {
      const precoBaseCentavos = Math.round(Number(registro[CAMPOS_PRECO[periodo]]) * 100);
      if (!Number.isSafeInteger(precoBaseCentavos) || precoBaseCentavos <= 0) continue;

      const promocao = campanhaVigente?.planos.includes(registro.plano_codigo) &&
        campanhaVigente.periodos.includes(periodo)
        ? {
            id: campanhaVigente.id,
            desconto,
            validadoEm: agora.toISOString(),
            dataFim: campanhaVigente.data_fim,
          }
        : null;

      const precoFinalCentavos = Math.round(precoBaseCentavos * (100 - (promocao?.desconto ?? 0)) / 100);
      if (precoFinalCentavos <= 0) continue;

      ofertas[periodo] = { precoBaseCentavos, precoFinalCentavos, promocao };
    }

    return [registro.plano_codigo, ofertas];
  }));
}
