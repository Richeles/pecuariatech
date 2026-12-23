// Pré-conciliação exclusivamente local. Sem rede, persistência ou certificado.
export const LIMITE_ARQUIVO = 2 * 1024 * 1024;
export const LIMITE_REGISTROS = 1000;

export type Natureza = "receita" | "despesa";
export type Nota = { id: string; data: string; centavos: number; descricao: string; natureza: Natureza };
export type Extrato = { id: string; data: string; centavos: number; descricao: string; natureza: Natureza; conta: string };

export function texto(v: string | null | undefined, max = 200) {
  return (v ?? "").trim().slice(0, max);
}
export function cpfCnpj(valor: string) {
  return valor.replace(/\D/g, "");
}
export function dataValida(v: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new Error("Data inválida.");
  const parsed = new Date(v + "T00:00:00Z");
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== v) throw new Error("Data inválida.");
  return v;
}
export function centavos(v: string) {
  if (!/^-?\d{1,10}(?:\.\d{1,2})?$/.test(v)) throw new Error("Valor monetário inválido.");
  const negativo = v.startsWith("-");
  const [inteiro, decimal = ""] = v.replace(/^-/, "").split(".");
  const total = Number(inteiro) * 100 + Number(decimal.padEnd(2, "0"));
  if (!Number.isSafeInteger(total) || total === 0) throw new Error("Valor monetário inválido ou zero.");
  return negativo ? -total : total;
}
export function validarTexto(raw: string) {
  if (!raw.length || raw.length > LIMITE_ARQUIVO || /<!\s*(?:DOCTYPE|ENTITY)\b/i.test(raw)) throw new Error("Arquivo vazio, muito grande ou com declaração XML não permitida.");
}
export type ElementoFiscal = { localName: string; children: ArrayLike<ElementoFiscal>; textContent: string | null; getAttribute(nome: string): string | null };
function filhos(el: ElementoFiscal, nome: string): ElementoFiscal[] {
  return Array.from(el.children).filter(c => c.localName === nome);
}
function filho(el: ElementoFiscal, nome: string) {
  const encontrados = filhos(el, nome);
  if (encontrados.length !== 1) throw new Error("Estrutura XML NF-e não reconhecida: " + nome);
  return encontrados[0];
}
function campo(el: ElementoFiscal, nome: string) {
  return texto(filhos(el, nome)[0]?.textContent);
}
function campoObrigatorio(el: ElementoFiscal, nome: string) {
  const item = filho(el, nome);
  if (item.children.length) throw new Error("Campo XML NF-e inválido: " + nome);
  return texto(item.textContent);
}
function exigirAmbienteProducao(el: ElementoFiscal) {
  if (campoObrigatorio(el, "tpAmb") !== "1") throw new Error("Aceitamos apenas NF-e do ambiente fiscal de produção (tpAmb=1).");
}
function documento(el: ElementoFiscal) {
  return cpfCnpj(campo(el, "CPF") || campo(el, "CNPJ"));
}
export function lerNfe(raw: string, titular: string): Nota {
  validarTexto(raw);
  const docId = cpfCnpj(titular);
  if (!/^(?:\d{11}|\d{14})$/.test(docId)) throw new Error("Informe o CPF ou CNPJ do titular.");
  const doc = new DOMParser().parseFromString(raw, "application/xml");
  if (doc.getElementsByTagName("parsererror").length || doc.documentElement.localName === "parsererror") throw new Error("XML inválido.");
  return lerNfeElemento(doc.documentElement, docId);
}

export function lerNfeElemento(raiz: ElementoFiscal, titular: string): Nota {
  const docId = cpfCnpj(titular);
  if (!/^(?:\d{11}|\d{14})$/.test(docId)) throw new Error("Titular inválido.");
  // Apenas XML de NF-e individual; não interpreta eventos, resumos ou arquivos ZIP.
  if (!["NFe", "nfeProc"].includes(raiz.localName)) throw new Error("Formato XML não suportado. Use NF-e individual.");
  const nfe = raiz.localName === "nfeProc" ? filho(raiz, "NFe") : raiz;
  const inf = filho(nfe, "infNFe");
  const chave = inf.getAttribute("Id") ?? "";
  if (!/^NFe\d{44}$/.test(chave)) throw new Error("Chave de acesso NF-e inválida.");
  const ide = filho(inf, "ide");
  exigirAmbienteProducao(ide);
  if (campo(ide, "finNFe") !== "1") throw new Error("NF-e não normal (devolução, ajuste ou complemento): revisão específica necessária.");
  if (raiz.localName === "nfeProc") {
    const protocolo = filho(filho(raiz, "protNFe"), "infProt");
    exigirAmbienteProducao(protocolo);
    if (!["100", "150"].includes(campoObrigatorio(protocolo, "cStat")) || campoObrigatorio(protocolo, "chNFe") !== chave.slice(3)) throw new Error("Protocolo de NF-e incompatível ou não autorizado.");
  }
  const emit = filho(inf, "emit");
  const dest = filho(inf, "dest");
  const emissor = documento(emit) === docId;
  const destinatario = documento(dest) === docId;
  if (emissor === destinatario) throw new Error("Não foi possível identificar uma única parte titular da NF-e.");
  const tipo = campo(ide, "tpNF");
  if (!["0", "1"].includes(tipo)) throw new Error("Tipo de operação NF-e ausente ou inválido.");
  const receita = emissor ? tipo === "1" : tipo === "0";
  const valor = centavos(campo(filho(filho(inf, "total"), "ICMSTot"), "vNF"));
  if (valor <= 0) throw new Error("Total da NF-e inválido.");
  return {
    id: chave.slice(3), natureza: receita ? "receita" : "despesa", centavos: valor,
    data: dataValida((campo(ide, "dhEmi") || campo(ide, "dEmi")).slice(0, 10)),
    descricao: texto("NF-e " + campo(ide, "nNF") + " — " + (campo(emissor ? dest : emit, "xNome") || "Contraparte")),
  };
}
function ofxCampo(raw: string, nome: string, max = 200) {
  const v = new RegExp("<" + nome + "(?:\\s[^>]*)?>\\s*([^<\\r\\n]*)", "i").exec(raw)?.[1];
  return texto(v, max);
}
export function lerOfx(raw: string): Extrato[] {
  validarTexto(raw);
  if (!/<OFX(?:\s[^>]*)?>/i.test(raw) || !/<\/OFX\s*>/i.test(raw)) throw new Error("Arquivo OFX inválido.");
  const statements = Array.from(raw.matchAll(/<(STMTRS|CCSTMTRS)(?:\s[^>]*)?>([\s\S]*?)<\/\1\s*>/gi));
  if (statements.length !== 1) throw new Error("Importe um extrato OFX de uma conta por arquivo.");
  const corpo = statements[0][2];
  if (ofxCampo(corpo, "CURDEF").toUpperCase() !== "BRL") throw new Error("Somente extratos em BRL são suportados nesta etapa.");
  const contaId = ofxCampo(corpo, "ACCTID");
  const banco = ofxCampo(corpo, "BANKID");
  if (!contaId || (statements[0][1].toUpperCase() === "STMTRS" && !banco)) throw new Error("Identificação bancária ausente.");
  const identificador = JSON.stringify([statements[0][1].toUpperCase(), banco, ofxCampo(corpo, "BRANCHID"), contaId, ofxCampo(corpo, "ACCTTYPE")]);
  const conta = (banco ? "Banco " + banco + " · " : "Cartão · ") + "final " + contaId.slice(-4);
  const blocos = Array.from(corpo.matchAll(/<STMTTRN(?:\s[^>]*)?>([\s\S]*?)<\/STMTTRN\s*>/gi));
  const aberturas = corpo.match(/<STMTTRN(?:\s[^>]*)?>/gi)?.length ?? 0;
  if (!blocos.length || blocos.length !== aberturas || blocos.length > LIMITE_REGISTROS) throw new Error("Extrato sem transações, incompleto ou acima de 1.000 linhas.");
  return blocos.map(([, bloco]) => {
    const fitid = ofxCampo(bloco, "FITID");
    const dt = /^\d{8}/.exec(ofxCampo(bloco, "DTPOSTED"))?.[0];
    if (!fitid || !dt) throw new Error("Transação sem identificador FITID ou data.");
    const valor = centavos(ofxCampo(bloco, "TRNAMT"));
    return {
      id: JSON.stringify([identificador, fitid]), conta,
      data: dataValida(dt.slice(0,4) + "-" + dt.slice(4,6) + "-" + dt.slice(6,8)),
      natureza: valor > 0 ? "receita" : "despesa", centavos: Math.abs(valor),
      descricao: texto(ofxCampo(bloco, "NAME") || ofxCampo(bloco, "MEMO") || "Transação bancária"),
    };
  });
}
// Deduplicação local por chave da NF-e ou conta + FITID. Conflitos nunca são resolvidos silenciosamente.
export function unir<T extends Nota | Extrato>(atuais: T[], novos: T[]): T[] {
  const map = new Map(atuais.map(item => [item.id, item]));
  for (const item of novos) {
    const anterior = map.get(item.id);
    if (anterior && (anterior.centavos !== item.centavos || anterior.natureza !== item.natureza || anterior.data !== item.data)) throw new Error("Identificador repetido com valores ou datas divergentes.");
    if (!anterior) map.set(item.id, item);
  }
  if (map.size > LIMITE_REGISTROS) throw new Error("Limite local de 1.000 registros. Revise por períodos menores.");
  return Array.from(map.values());
}
export function compativel(nota: Nota, extrato: Extrato) {
  return nota.centavos === extrato.centavos && nota.natureza === extrato.natureza;
}
export function sugerir(notas: Nota[], extratos: Extrato[]): Record<string, string> {
  const porNota = new Map<string, { id: string; count: number }>();
  const porExtrato = new Map<string, number>();
  for (const nota of notas) {
    for (const item of extratos) {
      const dias = Math.abs(Date.parse(nota.data) - Date.parse(item.data)) / 86400000;
      if (!compativel(nota, item) || dias > 7) continue;
      const anterior = porNota.get(nota.id);
      porNota.set(nota.id, { id: item.id, count: (anterior?.count ?? 0) + 1 });
      porExtrato.set(item.id, (porExtrato.get(item.id) ?? 0) + 1);
    }
  }
  return Object.fromEntries(Array.from(porNota).flatMap(([id, candidatos]) =>
    candidatos.count === 1 && porExtrato.get(candidatos.id) === 1 ? [[id, candidatos.id]] : []));
}
export async function lerArquivo(file: File, codificacao: "auto" | "utf-8" | "windows-1252" = "auto") {
  if (file.size < 1 || file.size > LIMITE_ARQUIVO) throw new Error("Use arquivos de até 2 MB nesta etapa.");
  const buffer = await file.arrayBuffer();
  const amostra = new TextDecoder("windows-1252").decode(buffer.slice(0, 512));
  const latin = /(?:CHARSET\s*:\s*(?:1252|8859-1)|encoding\s*=\s*["'](?:windows-1252|iso-8859-1)["'])/i.test(amostra);
  try { return new TextDecoder(codificacao === "auto" ? (latin ? "windows-1252" : "utf-8") : codificacao, { fatal: true }).decode(buffer); }
  catch { throw new Error("Codificação não suportada. Exporte em UTF-8 ou Windows-1252."); }
}
