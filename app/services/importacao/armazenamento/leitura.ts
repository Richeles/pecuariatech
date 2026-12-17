import { sha256 } from "@noble/hashes/sha256";
import { bytesToHex } from "@noble/hashes/utils";

export type Copia = { id: string; bytes: number; sha256: string; fase: string };

// Cópias pequenas cabem no importador. Para CSV grande, confira o original
// em fluxo e reutilize o File sem transferir gigabytes uma segunda vez.
export async function conferirEntrada(copia: Copia, origem: File | Response, extensao: string) {
  if (copia.fase !== "armazenado" || !Number.isSafeInteger(copia.bytes) || copia.bytes < 1 ||
      !/^[a-z0-9]+$/.test(extensao)) throw new Error("Cópia indisponível.");
  const remota = origem instanceof Response;
  if (remota && (!origem.ok || !origem.body || copia.bytes > 4 * 1024 * 1024)) {
    await origem.body?.cancel();
    throw new Error("Leitura indisponível ou acima do limite.");
  }
  if (!remota && (extensao !== "csv" || !/\.csv$/i.test(origem.name) || origem.size !== copia.bytes)) {
    throw new Error("Selecione o CSV original.");
  }
  const leitor = (remota ? origem.body! : origem.stream()).getReader();
  const hash = sha256.create();
  const dados = remota ? new Uint8Array(copia.bytes) : null;
  let total = 0;
  try {
    for (;;) {
      const { value, done } = await leitor.read();
      if (done) break;
      if (total + value.length > copia.bytes) throw new Error("Tamanho diferente da reserva.");
      dados?.set(value, total);
      hash.update(value);
      total += value.length;
    }
    if (total !== copia.bytes || bytesToHex(hash.digest()) !== copia.sha256) {
      throw new Error("Conteúdo diferente do original. Nenhum dado importado.");
    }
    if (!remota) return origem;
    return new File([dados!], "importacao-" + copia.id.slice(0, 8) + "." + extensao);
  } finally {
    await leitor.cancel().catch(() => {});
    leitor.releaseLock();
  }
}
