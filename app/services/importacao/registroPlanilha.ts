import { createHash } from "node:crypto";
import { LIMITE_LINHAS_IMPORTACAO } from "@/app/lib/importacao-operacional";

export class LinhaPlanilhaInvalida extends Error {}

export function linhasPlanilha(value: unknown): Record<string, unknown>[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > LIMITE_LINHAS_IMPORTACAO) {
    throw new LinhaPlanilhaInvalida(`Envie de 1 a ${LIMITE_LINHAS_IMPORTACAO} registros.`);
  }
  if (value.some(linha => !linha || typeof linha !== "object" || Array.isArray(linha))) {
    throw new LinhaPlanilhaInvalida("Há uma linha inválida na planilha.");
  }
  return value;
}

export function textoDaPlanilha(value: unknown, limite: number): string {
  if (value == null) return "";
  if (typeof value !== "string" || value.length > limite) {
    throw new LinhaPlanilhaInvalida("Há um campo de texto inválido ou acima do tamanho permitido.");
  }
  return value.trim();
}

export function idRegistroImportado(escopo: string, titular: string, campos: unknown[]): string {
  const bytes = createHash("sha256").update(JSON.stringify([escopo, titular, campos])).digest();
  bytes[6] = (bytes[6] & 15) | 128;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = bytes.subarray(0, 16).toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function lotesDeBusca(valores: string[]): string[][] {
  const grupos: string[][] = [];
  let grupo: string[] = [];
  let tamanho = 0;
  for (const valor of valores) {
    const tamanhoValor = encodeURIComponent(valor).length + 4;
    if (grupo.length && (grupo.length >= 80 || tamanho + tamanhoValor > 3500)) {
      grupos.push(grupo);
      grupo = [];
      tamanho = 0;
    }
    grupo.push(valor);
    tamanho += tamanhoValor;
  }
  if (grupo.length) grupos.push(grupo);
  return grupos;
}
