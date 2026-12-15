export const DESCONTOS_SUGERIDOS = { 50: 15, 100: 20, 150: 25, 200: 28, 300: 30, 400: 32, 500: 33, 1000: 35 } as const;
export const TAMANHOS = [50, 100, 150, 200, 300, 400, 500, 1000] as const;

export function descontoSugerido(vagas: number, meses: 6 | 12) {
  const faixa = TAMANHOS.filter(tamanho => tamanho <= vagas).at(-1);
  return faixa ? DESCONTOS_SUGERIDOS[faixa] - (meses === 6 ? 5 : 0) : 0;
}

export function lerReais(value: string) {
  const texto = value.trim().replace(",", ".");
  return /^\d+(\.\d{1,2})?$/.test(texto) ? valorEmCentavos(Number(texto)) : null;
}
export function inteiroDecimal(value: unknown): string | null {
  const texto = typeof value === "number" && Number.isSafeInteger(value) ? String(value) : value;
  return typeof texto === "string" && /^\d+$/.test(texto) ? texto.replace(/^0+(?=\d)/, "") : null;
}

export function lerReaisExatos(value: string): string | null {
  const partes = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(value.trim());
  if (!partes) return null;
  const centavos = inteiroDecimal(partes[1] + (partes[2] ?? "").padEnd(2, "0"));
  return centavos === "0" ? null : centavos;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function uuidConvenio(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}

export function conviteCooperativaPath(lang: "pt" | "es", codigo: unknown) {
  return uuidConvenio(codigo) ? `/${lang}/cooperativa/resgatar?convite=${codigo}` : null;
}

export function painelCooperativaPath(lang: "pt" | "es", pacote: unknown) {
  return `/${lang}/cooperativa${uuidConvenio(pacote) ? `?pacote=${pacote}` : ""}`;
}

export function valorEmCentavos(value: unknown) {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return null;
  const centavos = Math.round(value * 100);
  return Number.isSafeInteger(centavos) && Math.abs(value * 100 - centavos) < 0.00001
    ? centavos : null;
}
