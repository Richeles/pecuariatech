export type CampanhaComercial = {
  id: string;
  desconto: number;
  planos: string[];
  periodos: string[];
  data_inicio: string;
  data_fim: string;
};

export function campanhaAplica(
  campanha: CampanhaComercial,
  plano: string,
  periodo: string,
  instante: number,
): boolean {
  const desconto = Number(campanha.desconto);
  const inicio = Date.parse(campanha.data_inicio);
  const fim = Date.parse(campanha.data_fim);

  return Boolean(campanha.id) &&
    Number.isInteger(desconto) && desconto >= 0 && desconto <= 75 &&
    Array.isArray(campanha.planos) && campanha.planos.includes(plano) &&
    Array.isArray(campanha.periodos) && campanha.periodos.includes(periodo) &&
    Number.isFinite(inicio) && Number.isFinite(fim) &&
    instante >= inicio && instante <= fim;
}

export function precoComDescontoCentavos(baseCentavos: number, desconto: number): number {
  return Math.round(baseCentavos * (100 - desconto) / 100);
}
