export const MAX_BYTES = 3_000_000_000;
export const BYTES_POR_PARTE = 16 * 1024 * 1024;
export const PARTES_POR_PEDIDO = 4;
export const DURACAO_ENVIO_MS = 24 * 60 * 60 * 1000;
export const DURACAO_CONCILIACAO_MS = DURACAO_ENVIO_MS + 60 * 1000;

export type ParteGuardada = {
  numero: number;
  bytes: number;
  etag: string;
};

export function bytesDaParte(total: number, numero: number) {
  if (!Number.isSafeInteger(total) || total < 1 || total > MAX_BYTES) return 0;
  if (!Number.isSafeInteger(numero) || numero < 1) return 0;
  return Math.max(0, Math.min(BYTES_POR_PARTE, total - (numero - 1) * BYTES_POR_PARTE));
}

export function pedidoDePartes(total: number, entrada: unknown) {
  if (!Array.isArray(entrada) || entrada.length < 1 || entrada.length > PARTES_POR_PEDIDO
    || new Set(entrada).size !== entrada.length) return null;
  const partes = entrada.map(numero => ({ numero, bytes: bytesDaParte(total, numero) }));
  return partes.every(parte => parte.bytes > 0) ? partes : null;
}

export function partesValidas(total: number, partes: ParteGuardada[]) {
  const registradas = new Map<number, ParteGuardada>();
  for (const parte of partes) {
    if (!parte.etag || bytesDaParte(total, parte.numero) !== parte.bytes || !parte.bytes
      || registradas.has(parte.numero)) {
      throw new Error("O armazenamento retornou uma parte incompatível com a reserva.");
    }
    registradas.set(parte.numero, parte);
  }
  return registradas;
}

export function partesParaConcluir(total: number, partes: ParteGuardada[]) {
  const registradas = partesValidas(total, partes);
  const quantidade = Math.ceil(total / BYTES_POR_PARTE);
  if (registradas.size !== quantidade) return null;
  return [...registradas.values()].sort((a, b) => a.numero - b.numero);
}
