export const CHAVE_CATALOGO_ATUALIZADO = "pecuariatech:catalogo-comercial-atualizado";

export type VigenciaCampanha = {
  ativo: boolean;
  data_inicio: string | null;
  data_fim: string | null;
};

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
