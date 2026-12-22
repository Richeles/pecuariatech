// Adaptadores de extrato para revisão local. Nenhuma contabilização ou transmissão.
import { centavos, dataValida, LIMITE_REGISTROS, lerOfx, texto, unir, validarTexto } from "./conciliacao-local";
import type { Extrato } from "./conciliacao-local";

export type OpcoesCsv = {
  conta: string;
  decimal: "virgula" | "ponto";
  referenciaArquivo?: string;
};

function normalizar(v: string) {
  return v.trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}
function dataBR(v: string) {
  const m = /^(\d{2})[\/-](\d{2})[\/-](\d{4})$/.exec(v);
  return dataValida(m ? m[3] + "-" + m[2] + "-" + m[1] : v);
}
function valorCsv(raw: string, decimal: OpcoesCsv["decimal"]) {
  const v = raw.trim().replace(/^R\$\s*/, "");
  if (!v) return 0;
  const regex = decimal === "virgula"
    ? /^-?(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/
    : /^-?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/;
  if (!regex.test(v)) throw new Error("Valor CSV incompatível com o separador decimal selecionado.");
  const num = decimal === "virgula" ? v.replace(/\./g, "").replace(",", ".") : v.replace(/,/g, "");
  return /^-?0+(?:\.0{1,2})?$/.test(num) ? 0 : centavos(num);
}

// CSV delimitado por vírgula, ponto e vírgula ou TAB; aspas e aspas duplicadas.
function linhasCsv(raw: string, separador: string) {
  validarTexto(raw);
  const rows: string[][] = [];
  let row: string[] = [], value = "", aspas = false, fechou = false;
  const push = () => { if (row.length >= 50) throw new Error("CSV com mais de 50 colunas."); row.push(value); value = ""; fechou = false; };
  const end = () => { push(); if (row.some(v => v.trim())) rows.push(row); row = []; if (rows.length > LIMITE_REGISTROS + 1) throw new Error("CSV acima de 1.000 transações."); };
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i];
    if (aspas) {
      if (c === '"' && raw[i + 1] === '"') { value += '"'; i++; }
      else if (c === '"') { aspas = false; fechou = true; }
      else value += c;
    } else if (c === separador) push();
    else if (c === "\r" || c === "\n") { if (c === "\r" && raw[i + 1] === "\n") i++; end(); }
    else if (c === '"' && value === "" && !fechou) aspas = true;
    else if (fechou || c === '"') throw new Error("Aspas CSV inválidas.");
    else value += c;
    if (value.length > 4096) throw new Error("Célula CSV acima do limite de leitura.");
  }
  if (aspas) throw new Error("Campo CSV com aspas não fechadas.");
  if (value || row.length || fechou) end();
  if (rows.length < 2) throw new Error("CSV sem dados.");
  return rows;
}

const colunas = {
  data: ["data", "date", "data lancamento", "data do lancamento", "data movimento", "data da transacao"],
  descricao: ["descricao", "description", "historico", "memo", "lancamento"],
  valor: ["valor", "amount", "valor lancamento", "valor da transacao"],
  credito: ["credito", "credit", "creditos", "valor credito"],
  debito: ["debito", "debit", "debitos", "valor debito"],
  id: ["identificador", "id", "fitid", "id transacao", "id da transacao"],
};
function mapaCsv(rows: string[][]) {
  const h = rows[0].map(normalizar);
  const idx = (nomes: string[]) => { const matches = h.flatMap((v,i) => nomes.includes(v) ? [i] : []); if (matches.length > 1) throw new Error("Cabeçalho CSV ambíguo."); return matches[0] ?? -1; };
  const mapa = Object.fromEntries(Object.entries(colunas).map(([k,n]) => [k,idx(n)])) as Record<keyof typeof colunas, number>;
  if (mapa.data < 0 || mapa.descricao < 0 || (mapa.valor < 0 && (mapa.credito < 0 || mapa.debito < 0)) || (mapa.valor >= 0 && (mapa.credito >= 0 || mapa.debito >= 0))) throw new Error("Cabeçalho CSV não reconhecido.");
  if (rows.some(r => r.length !== h.length)) throw new Error("Quantidade de colunas CSV divergente.");
  return mapa;
}
export function lerCsvBancario(raw: string, options: OpcoesCsv): Extrato[] {
  const conta = texto(options.conta, 80);
  if (!conta || options.conta.trim().length > 80) throw new Error("Identifique a conta para importar CSV.");
  const possiveis = [",",";","\t"].flatMap(sep => {
    try { const r = linhasCsv(raw.replace(/^\uFEFF/, ""), sep); return [{ r, m: mapaCsv(r) }]; } catch { return []; }
  });
  if (possiveis.length !== 1) throw new Error("CSV não reconhecido ou ambíguo. Use Data, Descrição e Valor com sinal (ou Crédito e Débito), ID opcional.");
  const { r, m } = possiveis[0];
  if (m.id < 0 && !/^[a-f0-9]{64}$/.test(options.referenciaArquivo ?? "")) throw new Error("CSV sem ID exige referência do arquivo.");
  const resultados = r.slice(1).map((row, i): Extrato => {
    const descricao = texto(row[m.descricao]);
    if (!descricao) throw new Error("Descrição ausente no CSV.");
    let v: number;
    if (m.valor >= 0) v = valorCsv(row[m.valor], options.decimal);
    else {
      const c = valorCsv(row[m.credito], options.decimal), d = valorCsv(row[m.debito], options.decimal);
      if (c < 0 || d < 0 || (c > 0 && d > 0)) throw new Error("Crédito/débito ambíguo no CSV.");
      v = c - d;
    }
    if (!v) throw new Error("Valor zero ou ausente no CSV.");
    const id = m.id >= 0 ? row[m.id].trim() : options.referenciaArquivo + ":" + (i + 1);
    if (!id || id.length > 200) throw new Error("Identificador de transação inválido no CSV.");
    return { id: JSON.stringify(["csv",conta.normalize("NFKC").toLowerCase(),id]), conta,
      data: dataBR(row[m.data].trim()), centavos: Math.abs(v), natureza: v > 0 ? "receita" : "despesa", descricao };
  });
  if (new Set(resultados.map(e => e.id)).size !== resultados.length) throw new Error("CSV contém identificadores repetidos; revise o arquivo.");
  return resultados;
}

// FEBRABAN CNAB240, extrato de conta para conciliação, operação E/serviço 04,
// segmento E, versão 033. Não aceita remessa, cobrança, CNAB400, arquivo sem trailer
// ou outras versões sem documentação específica.
export function lerCnab240(raw: string): Extrato[] {
  validarTexto(raw);
  const linhas = raw.replace(/^\uFEFF/, "").split(/\r?\n/);
  while (linhas.at(-1) === "") linhas.pop();
  if (linhas.length < 3 || linhas.length > LIMITE_REGISTROS + 4 || linhas.some(l => l.length !== 240 || /[\x00-\x1f\uFFFD]/.test(l))) throw new Error("CNAB240 inválido: cada registro deve ter exatamente 240 posições.");
  const f = (l: string, a: number, b: number) => l.slice(a - 1,b);
  const tipo = (l: string) => f(l,8,8);
  const contaChave = (l: string) => f(l,53,72);
  const envelopado = tipo(linhas[0]) === "0";
  if (envelopado !== (tipo(linhas[linhas.length-1]) === "9")) throw new Error("Header/trailer de arquivo CNAB incompleto.");
  if (envelopado) {
    const inicio = linhas[0], fim = linhas[linhas.length - 1];
    if (f(inicio,1,3) !== f(fim,1,3) || f(inicio,4,7) !== "0000" || f(fim,4,7) !== "9999" || f(fim,18,23) !== "000001" || f(fim,24,29) !== String(linhas.length).padStart(6,"0")) throw new Error("Envelope CNAB: banco, quantidade de lotes ou registros divergente.");
  }
  const lote = envelopado ? linhas.slice(1,-1) : linhas;
  const [header, ...restante] = lote;
  const trailer = restante.pop()!;
  if (!header || !trailer || tipo(header) !== "1" || tipo(trailer) !== "5" || f(header,9,11) !== "E04" || f(header,14,16) !== "033" || f(header,171,173) !== "BRL") throw new Error("CNAB: somente extrato de conta BRL, serviço 04/segmento E, versão 033.");
  const banco = f(header,1,3), contaNr = f(header,59,70), sequencia = f(header,174,178);
  const loteChave = f(header,1,7);
  if (envelopado && f(linhas[0],1,3) !== banco) throw new Error("Banco divergente entre envelope e lote CNAB.");
  if (!/^\d{3}$/.test(banco) || !/^\d{12}$/.test(contaNr) || !/^\d{5}$/.test(sequencia) || !/^\d{7}$/.test(loteChave)) throw new Error("Identificação CNAB inválida.");
  const numero = (s: string) => { if (!/^\d+$/.test(s)) throw new Error("Valor ou quantidade CNAB inválida."); return BigInt(s); };
  let debitos = 0n, creditos = 0n;
  if (!restante.length || restante.length > LIMITE_REGISTROS) throw new Error("CNAB sem detalhes suficientes.");
  const result = restante.map((l,i): Extrato => {
    if (tipo(l) !== "3" || f(l,14,14) !== "E" || f(l,1,7) !== loteChave || contaChave(l) !== contaChave(header) || numero(f(l,9,13)) !== BigInt(i + 1)) throw new Error("Detalhe CNAB fora do lote ou não suportado.");
    const sinal = f(l,169,169);
    const valor = numero(f(l,151,168));
    if (!["D","C"].includes(sinal) || valor <= 0n || valor > 999999999999n) throw new Error("Valor ou natureza CNAB inválida.");
    if (sinal === "D") debitos += valor; else creditos += valor;
    const d = f(l,143,150);
    const data = dataBR(d.slice(0,2)+"/"+d.slice(2,4)+"/"+d.slice(4));
    const documento = texto(f(l,202,240));
    return { id: JSON.stringify(["cnab240", banco, contaChave(l), sequencia, f(header,143,150), i+1, documento]),
      conta: "Banco " + banco + " · final " + contaNr.slice(-4), data,
      centavos: Number(valor), natureza: sinal === "D" ? "despesa" : "receita", descricao: texto(f(l,177,201)) || "Lançamento CNAB" };
  });
  if (f(trailer,1,7) !== loteChave || contaChave(trailer) !== contaChave(header) || numero(f(trailer,171,176)) !== BigInt(lote.length) || numero(f(trailer,177,194)) !== debitos || numero(f(trailer,195,212)) !== creditos) throw new Error("Totais do trailer CNAB não conferem.");
  return result;
}

// ISO 20022 camt.053: uma conta, BRL, lançamentos efetivados com referência.
// Eventos camt.054 e outros tipos não são extratos e não são tratados como tal.
export function lerCamt053(raw: string): Extrato[] {
  validarTexto(raw);
  const doc = new DOMParser().parseFromString(raw, "application/xml");
  const raiz = doc.documentElement;
  if (doc.getElementsByTagName("parsererror").length || raiz.localName !== "Document" || !/^urn:iso:std:iso:20022:tech:xsd:camt\.053\.001\.(?:03|08|09)$/.test(raiz.namespaceURI ?? "")) throw new Error("XML de extrato camt.053 não reconhecido.");
  const filhos = (p: Element, n: string) => Array.from(p.children).filter(e => e.localName === n && e.namespaceURI === raiz.namespaceURI);
  const um = (p: Element, n: string) => { const a = filhos(p,n); if (a.length !== 1) throw new Error("Estrutura camt.053 inválida: " + n); return a[0]; };
  const opt = (p: Element, n: string) => filhos(p,n)[0];
  const txt = (p: Element, n: string) => texto(opt(p,n)?.textContent);
  const stmt = um(um(raiz,"BkToCstmrStmt"),"Stmt");
  const conta = um(stmt,"Acct"), idConta = um(conta,"Id");
  const id = txt(idConta,"IBAN") || (opt(idConta,"Othr") ? txt(um(idConta,"Othr"),"Id") : "");
  const svcr = opt(conta,"Svcr"), inst = svcr && opt(svcr,"FinInstnId");
  const banco = inst ? (txt(inst,"BICFI") || txt(inst,"BIC") || txt(inst,"Nm")) : "";
  if (!id || (!banco && !txt(idConta,"IBAN")) || (txt(conta,"Ccy") && txt(conta,"Ccy") !== "BRL")) throw new Error("Conta ou moeda camt.053 não identificada.");
  const itens = filhos(stmt,"Ntry");
  if (!itens.length || itens.length > LIMITE_REGISTROS) throw new Error("Extrato camt.053 vazio ou acima do limite.");
  const resultados = itens.map((e): Extrato => {
    const status = um(e,"Sts"), cod = txt(status,"Cd") || texto(status.textContent);
    const a = um(e,"Amt"), sinal = txt(e,"CdtDbtInd");
    if (cod !== "BOOK" || a.getAttribute("Ccy") !== "BRL" || !["CRDT","DBIT"].includes(sinal)) throw new Error("camt.053 contém lançamento não efetivado ou moeda/natureza incompatível.");
    if (["true", "1"].includes(txt(e,"RvslInd").toLowerCase()) || filhos(e,"NtryDtls").some(d => filhos(d,"TxDtls").length > 1 || !!opt(d,"Btch"))) throw new Error("camt.053 contém estorno ou lançamento agregado; revise em separado.");
    const valor = centavos(texto(a.textContent));
    const ref = txt(e,"AcctSvcrRef") || txt(e,"NtryRef");
    const d = um(e,"BookgDt");
    const data = dataValida((txt(d,"Dt") || txt(d,"DtTm")).slice(0,10));
    if (!ref || ref === "NOTPROVIDED" || valor <= 0) throw new Error("camt.053 sem referência ou valor válido.");
    return { id: JSON.stringify(["camt053",banco,id,ref]), conta: (banco || "Conta") + " · final " + id.slice(-4),
      data, centavos: valor, natureza: sinal === "CRDT" ? "receita" : "despesa", descricao: txt(e,"AddtlNtryInf") || "Lançamento camt.053" };
  });
  if (new Set(resultados.map(e => e.id)).size !== resultados.length) throw new Error("Referências camt.053 repetidas.");
  return resultados;
}

export async function lerExtratoBancario(raw: string, nome: string, options: OpcoesCsv) {
  validarTexto(raw);
  const ext = nome.toLowerCase().split(".").at(-1);
  if (ext === "csv" || ext === "tsv") {
    const hash = await crypto.subtle.digest("SHA-256",new TextEncoder().encode(raw));
    const referenciaArquivo = Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2,"0")).join("");
    return lerCsvBancario(raw,{...options,referenciaArquivo});
  }
  if (["ofx","qfx","qbo"].includes(ext ?? "")) return unir([], lerOfx(raw));
  if (ext === "xml") return lerCamt053(raw);
  if (["ret","cnab","txt"].includes(ext ?? "")) return lerCnab240(raw);
  throw new Error("Formato de extrato não suportado. Use OFX/QFX/QBO, CSV/TSV, camt.053 XML ou CNAB240 segmento E.");
}
