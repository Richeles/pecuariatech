export type ApuracaoCarcaca = {
  engorda_id: string;
  data_abate: string;
  frigorifico: string;
  referencia: string;
  fazenda_total: number;
  descarte_fazenda: number;
  recebidos: number;
  descarte_frigorifico: number;
  peso_saida_fazenda_kg: number | null;
  peso_recepcao_kg: number | null;
  peso_vivo_kg: number;
  carcaca_kg: number;
  valor_liquido_brl: number | null;
};

export const CAMPOS_APURACAO = "engorda_id,data_abate,frigorifico,referencia,fazenda_total,descarte_fazenda,recebidos,descarte_frigorifico,peso_saida_fazenda_kg,peso_recepcao_kg,peso_vivo_kg,carcaca_kg,valor_liquido_brl";
export const UUID_LOTE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const TIPOS_FOTO = ["carcaca", "carne"] as const;
export type TipoFoto = typeof TIPOS_FOTO[number];

export function validarApuracao(dados: ApuracaoCarcaca) {
  if (!dados || typeof dados.engorda_id !== "string" || !UUID_LOTE.test(dados.engorda_id)) return false;
  const { data_abate, frigorifico, referencia, fazenda_total, descarte_fazenda, recebidos,
    descarte_frigorifico, peso_vivo_kg, carcaca_kg, valor_liquido_brl } = dados;
  if (typeof data_abate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(data_abate)) return false;
  const data = new Date(data_abate + "T00:00:00Z");
  if (!Number.isFinite(data.valueOf()) || data.toISOString().slice(0, 10) !== data_abate) return false;
  if ([frigorifico, referencia].some(texto => typeof texto !== "string" || !texto.trim() || texto.length > 120)) return false;
  if (![fazenda_total, descarte_fazenda, recebidos, descarte_frigorifico]
      .every(valor => Number.isSafeInteger(valor) && valor >= 0 && valor <= 1_000_000)) return false;
  if (!fazenda_total || descarte_fazenda > fazenda_total || descarte_frigorifico >= recebidos) return false;
  if (![dados.peso_saida_fazenda_kg, dados.peso_recepcao_kg]
      .every(valor => valor === null || (Number.isFinite(valor) && valor > 0 && valor < 1e9))) return false;
  return Number.isFinite(peso_vivo_kg) && peso_vivo_kg > 0 && peso_vivo_kg < 1e9 &&
    Number.isFinite(carcaca_kg) && carcaca_kg > 0 && carcaca_kg <= peso_vivo_kg &&
    (valor_liquido_brl === null || (Number.isFinite(valor_liquido_brl) && valor_liquido_brl >= 0 && valor_liquido_brl < 1e9));
}

export function indicadoresCarcaca(d: ApuracaoCarcaca) {
  const processados = d.recebidos - d.descarte_frigorifico;
  return {
    rendimento: d.carcaca_kg / d.peso_vivo_kg * 100,
    descarteFazendaPct: d.descarte_fazenda / d.fazenda_total * 100,
    descarteFrigorificoPct: d.descarte_frigorifico / d.recebidos * 100,
    divergencia: d.recebidos - (d.fazenda_total - d.descarte_fazenda),
    diferencaPesoTransporte: d.peso_saida_fazenda_kg !== null && d.peso_recepcao_kg !== null
      ? d.peso_recepcao_kg - d.peso_saida_fazenda_kg : null,
    kgPorAnimal: d.carcaca_kg / processados,
    valorPorKg: d.valor_liquido_brl === null ? null : d.valor_liquido_brl / d.carcaca_kg,
  };
}
