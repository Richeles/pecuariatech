type PesagensAssociacao = {
  data_entrada: string;
  data_saida: string | null;
  peso_entrada_kg: number | string | null;
  peso_saida_kg: number | string | null;
};

export function numericOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function dateOnlyUtc(value: string | null | undefined): number | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split("-").map(Number);
  const timestamp = Date.UTC(year, month - 1, day);
  return new Date(timestamp).toISOString().slice(0, 10) === value
    ? timestamp
    : null;
}

export function gmdFromAssociation(association: PesagensAssociacao): number | null {
  const entryWeight = numericOrNull(association.peso_entrada_kg);
  const exitWeight = numericOrNull(association.peso_saida_kg);
  const entryDate = dateOnlyUtc(association.data_entrada);
  const exitDate = dateOnlyUtc(association.data_saida);

  if (
    entryWeight === null || exitWeight === null ||
    entryWeight <= 0 || exitWeight <= 0 ||
    entryDate === null || exitDate === null
  ) return null;

  const elapsedDays = (exitDate - entryDate) / 86_400_000;
  if (!Number.isInteger(elapsedDays) || elapsedDays <= 0) return null;

  // Uses only explicit entry/exit weights and their recorded dates.
  // Negative gain is preserved; no interpolation or fallback is applied.
  return (exitWeight - entryWeight) / elapsedDays;
}
