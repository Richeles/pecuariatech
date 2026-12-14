export const CHAVE_CATALOGO_ATUALIZADO = "pecuariatech:catalogo-comercial-atualizado";

export type VigenciaCampanha = {
  ativo: boolean;
  data_inicio: string | null;
  data_fim: string | null;
};

export function fimDaCampanha(inicio: string, dias: number) {
  const data = new Date(inicio);
  if (!Number.isSafeInteger(dias) || dias <= 0 || !Number.isFinite(data.getTime())) {
    return null;
  }
  data.setDate(data.getDate() + dias);
  return Number.isFinite(data.getTime()) ? data : null;
}

export function duracaoEmDias(inicio: string, fim: string) {
  if (!inicio || !fim) return "";
  // Os campos do formulário usam a mesma hora local ao avançar dias de calendário.
  const dias = (Date.parse(fim + "Z") - Date.parse(inicio + "Z")) / 86_400_000;
  return Number.isSafeInteger(dias) && dias > 0 ? String(dias) : "";
}

export function statusCampanha(campanha: VigenciaCampanha, agora: number) {
  if (!campanha.ativo) return "Inativa";

  const inicio = Date.parse(campanha.data_inicio ?? "");
  const fim = Date.parse(campanha.data_fim ?? "");
  if (!Number.isFinite(inicio) || !Number.isFinite(fim) || fim <= inicio) {
    return "Datas inválidas";
  }
  if (agora > fim) return "Expirada";
  if (agora < inicio) return "Agendada";
  return "Vigente";
}
