import { createHash } from "node:crypto";
import { cpfCnpj, lerNfeElemento, lerOfx, validarTexto } from "../../lib/financeiro/conciliacao-local";
import type { ElementoFiscal } from "../../lib/financeiro/conciliacao-local";

type Nodo = ElementoFiscal & { children: Nodo[]; textContent: string; attrs: Record<string, string> };
type Parser = {
  onopentag?: (tag: { name: string; attributes: Record<string, string> }) => void;
  onclosetag?: () => void;
  ontext?: (text: string) => void;
  oncdata?: (text: string) => void;
  ondoctype?: () => void;
  onerror?: (error: Error) => void;
  write(text: string): Parser;
  close(): void;
};
const { parser } = require("sax") as { parser: (strict: boolean, opts: object) => Parser };

export const hashDocumento = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
export const formas = ["PIX", "Transferência", "Boleto", "Cartão de débito", "Outros"] as const;

export function lerNfeServidor(raw: string, titular: string) {
  validarTexto(raw);
  const p = parser(true, { trim: false, normalize: false, lowercase: false, xmlns: false, strictEntities: true });
  let root: Nodo | undefined;
  const stack: Nodo[] = [];
  let count = 0;
  const invalid = () => { throw new Error("XML fiscal inválido ou fora dos limites."); };
  p.ondoctype = invalid;
  p.onerror = invalid;
  p.onopentag = tag => {
    if (++count > 30000 || stack.length >= 64) invalid();
    const attrs = Object.assign(Object.create(null), tag.attributes) as Record<string, string>;
    const n: Nodo = { localName: tag.name.split(":").at(-1)!, children: [], textContent: "", attrs,
      getAttribute: name => typeof attrs[name] === "string" ? attrs[name] : null };
    const parent = stack.at(-1);
    if (parent) parent.children.push(n);
    else { if (root) invalid(); root = n; }
    stack.push(n);
  };
  p.onclosetag = () => { stack.pop(); };
  p.ontext = p.oncdata = t => { const n = stack.at(-1); if (n) n.textContent += t; else if (t.trim()) invalid(); };
  p.write(raw).close();
  if (!root || stack.length) return invalid() as never;
  // Exigir documento processado para a confirmação; não comprova assinatura ou situação na SEFAZ.
  if (root.localName !== "nfeProc") throw new Error("Para contabilizar, envie o XML NF-e processado (nfeProc).");
  return lerNfeElemento(root, cpfCnpj(titular));
}

export function validarPar(nfe: string, ofx: string, titular: string, notaId: string, extratoId: string) {
  const nota = lerNfeServidor(nfe, titular);
  if (nota.id !== notaId) throw new Error("Nota selecionada não corresponde ao XML.");
  if (!/<STMTRS(?:\s[^>]*)?>/i.test(ofx) || /<CCSTMTRS(?:\s[^>]*)?>/i.test(ofx)) throw new Error("Confirmação definitiva exige extrato OFX de conta bancária.");
  const transacoes = lerOfx(ofx);
  const candidatas = transacoes.filter(e => e.id === extratoId);
  if (candidatas.length !== 1) throw new Error("Identificador bancário ausente ou repetido.");
  const extrato = candidatas[0];
  if (nota.centavos !== extrato.centavos || nota.natureza !== extrato.natureza ||
      Math.abs(Date.parse(nota.data)-Date.parse(extrato.data)) > 7*86400000) {
    throw new Error("Vínculo exige o mesmo valor e natureza, com até sete dias de diferença.");
  }
  return { nota, extrato };
}
