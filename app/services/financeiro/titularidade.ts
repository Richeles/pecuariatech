// Aprovações administrativas prévias; nunca confundir user_metadata ou autodeclaração com prova.
import { createHmac, timingSafeEqual } from "node:crypto";

export const CAMPO_TITULARIDADE = "pecuaria_financeiro_titulares_v1";
const digest = /^[a-f0-9]{64}$/;
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

export function segredoTitularidade(valor = process.env.FINANCEIRO_TITULAR_HMAC_KEY) {
  return typeof valor === "string" && digest.test(valor) ? valor : null;
}
export function autorizacoesTitularidade(appMetadata: unknown): string[] {
  if (!appMetadata || typeof appMetadata !== "object") return [];
  const lista = (appMetadata as Record<string, unknown>)[CAMPO_TITULARIDADE];
  if (!Array.isArray(lista) || lista.length > 50 || lista.some(x => typeof x !== "string" || !digest.test(x))) return [];
  return [...new Set<string>(lista)];
}
export function identidadeTitularidade(chave: string, titular: string, documento: string, contaHash: string) {
  const doc = documento.replace(/[.\/\s-]/g, "");
  if (!segredoTitularidade(chave) || !uuid.test(titular) || !/^(?:\d{11}|\d{14})$/.test(doc) || !digest.test(contaHash)) {
    throw new Error("Identidade fiscal ou bancária inválida.");
  }
  // Nenhum CPF/CNPJ ou número de conta em JWT. O HMAC vincula usuário, documento e conta.
  return createHmac("sha256", Buffer.from(chave, "hex"))
    .update(JSON.stringify(["financeiro-titularidade-v1", titular.toLowerCase(), doc, contaHash])).digest("hex");
}
export function titularidadeAutorizada(lista: string[], chave: string, titular: string, documento: string, contaHash: string) {
  try {
    const esperado = Buffer.from(identidadeTitularidade(chave, titular, documento, contaHash), "hex");
    return lista.some(x => digest.test(x) && timingSafeEqual(Buffer.from(x, "hex"), esperado));
  } catch { return false; }
}
