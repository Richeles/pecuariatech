export type EngordaWeightAssociation = {
  id?: string;
  engorda_id?: string;
  animal_id: string;
  data_entrada: string | null;
  data_saida: string | null;
  peso_entrada_kg: number | string | null;
  peso_saida_kg: number | string | null;
};

function finiteWeight(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function dateOnlyUtc(value: string | null | undefined): number | null {
  if (!value || !/^\\d{4}-\\d{2}-\\d{2}$/.test(value)) return null;

  const [year, month, day] = value.split("-").map(Number);
  const timestamp = Date.UTC(year, month - 1, day);
  const parsed = new Date(timestamp);

  return parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
    ? timestamp
    : null;
}

/**
 * Calculates measured individual GMD only from explicitly linked entry/exit
 * weights in kilograms and valid civil dates. No interpolation or fallback.
 * Negative gain is preserved; incomplete or invalid evidence returns null.
 */
export function gmdFromAssociation(
  association: EngordaWeightAssociation
): number | null {
  const entryWeight = finiteWeight(association.peso_entrada_kg);
  const exitWeight = finiteWeight(association.peso_saida_kg);
  const entryDate = dateOnlyUtc(association.data_entrada);
  const exitDate = dateOnlyUtc(association.data_saida);

  if (
    entryWeight === null ||
    exitWeight === null ||
    entryWeight <= 0 ||
    exitWeight <= 0 ||
    entryDate === null ||
    exitDate === null
  ) {
    return null;
  }

  const elapsedDays = (exitDate - entryDate) / 86_400_000;
  if (!Number.isInteger(elapsedDays) || elapsedDays <= 0) return null;

  return (exitWeight - entryWeight) / elapsedDays;
}
