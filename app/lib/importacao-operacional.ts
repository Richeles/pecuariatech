export const LIMITE_LINHAS_IMPORTACAO = 200;
export const DIETA_COLUNAS = ["item", "brinco", "piquete", "dose_dia", "unidade_dose", "data_inicio", "data_fim", "observacao"];
export const VACINA_COLUNAS = ["brinco", "imunogeno", "data_aplicacao", "lote_imunogeno", "responsavel_tecnico", "proxima_dose", "descricao"];
export const SANIDADE_COLUNAS = ["brinco", "tipo", "data_evento", "descricao"];

export function dataPlanilha(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const texto = value.trim();
  const brasileira = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(texto);
  const iso = brasileira ? `${brasileira[3]}-${brasileira[2]}-${brasileira[1]}` : texto;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const tempo = Date.parse(iso);
  return Number.isFinite(tempo) && new Date(tempo).toISOString().slice(0, 10) === iso ? iso : null;
}

export function dosePlanilha(value: unknown): number | null {
  const texto = String(value ?? "").trim();
  if (!/^\d+(?:[.,]\d+)?$/.test(texto)) return null;
  const dose = Number(texto.replace(",", "."));
  return Number.isFinite(dose) && dose > 0 ? dose : null;
}

export function cabecalhoPlanilha(value: unknown): string {
  return String(value ?? "").trim().toLowerCase().normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, "_");
}
