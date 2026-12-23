// Teste local sem credenciais, banco, rede ou build Vercel.
// Node 24 + Playwright já previsto no projeto.
import { readFileSync } from "node:fs";
import { createRequire, stripTypeScriptTypes } from "node:module";
import assert from "node:assert/strict";
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require("@playwright/test")); } catch { ({ chromium } = require("playwright")); }
const read = path => stripTypeScriptTypes(readFileSync(new URL(path, import.meta.url), "utf8")).replace(/^export /gm, "").replace(/^import .*;$/gm, "");
const source = read("../app/lib/financeiro/conciliacao-local.ts") + "\n" + read("../app/lib/financeiro/extratos-bancarios.ts");
const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_BIN ? { executablePath: process.env.CHROMIUM_BIN } : {}), args: ["--no-sandbox"] });
try {
  const page = await browser.newPage();
  await page.route("**/*", route => route.abort());
  await page.addScriptTag({ content: source + "\nwindow.pecuariaTeste = { lerNfe, lerOfx, unir, sugerir, lerArquivo, lerCamt053 };" });
  const results = await page.evaluate(async () => {
    const p = window.pecuariaTeste;
    const chave = "1".repeat(44);
    const cpf = "12345678901";
    const xml = '<NFe xmlns="http://www.portalfiscal.inf.br/nfe"><infNFe Id="NFe' + chave + '"><ide><tpAmb>1</tpAmb><finNFe>1</finNFe><tpNF>1</tpNF><nNF>7</nNF><dhEmi>2026-12-01T12:00:00-03:00</dhEmi></ide><emit><CNPJ>12345678000199</CNPJ><xNome>Fornecedor exemplo</xNome></emit><dest><CPF>' + cpf + '</CPF></dest><total><ICMSTot><vNF>159.90</vNF></ICMSTot></total></infNFe></NFe>';
    const ofx = 'OFXHEADER:100\nDATA:OFXSGML\n\n<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><CURDEF>BRL\n<BANKACCTFROM><BANKID>999\n<ACCTID>123456\n<ACCTTYPE>CHECKING\n</BANKACCTFROM><BANKTRANLIST><STMTTRN><DTPOSTED>20261203\n<TRNAMT>-159.90\n<FITID>teste-1\n<NAME>Fornecedor teste\n</STMTTRN></BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>';
    const rejeita = fn => { try { fn(); return false; } catch { return true; } };
    const nota = p.lerNfe(xml, cpf);
    const extrato = p.lerOfx(ofx)[0];
    const xmlProc = '<nfeProc>' + xml + '<protNFe><infProt><tpAmb>1</tpAmb><chNFe>' + chave + '</chNFe><cStat>100</cStat></infProt></protNFe></nfeProc>';
    const camt = '<Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.08"><BkToCstmrStmt><Stmt><Acct><Id><Othr><Id>123456</Id></Othr></Id><Ccy>BRL</Ccy><Svcr><FinInstnId><BICFI>TESTBRSP</BICFI></FinInstnId></Svcr></Acct><Ntry><Amt Ccy="BRL">159.90</Amt><CdtDbtInd>DBIT</CdtDbtInd><Sts><Cd>BOOK</Cd></Sts><BookgDt><Dt>2026-12-03</Dt></BookgDt><AcctSvcrRef>teste-01</AcctSvcrRef></Ntry></Stmt></BkToCstmrStmt></Document>';
    const results = {
      camt053: p.lerCamt053(camt)[0].centavos === 15990 && p.lerCamt053(camt)[0].natureza === "despesa",
      camt054: rejeita(() => p.lerCamt053(camt.replace("053.001","054.001"))),
      camtPendente: rejeita(() => p.lerCamt053(camt.replace("BOOK","PDNG"))),
      camtOutroCambio: rejeita(() => p.lerCamt053(camt.replace('Ccy="BRL"','Ccy="USD"'))),
      camtEstorno: rejeita(() => p.lerCamt053(camt.replace("</Ntry>","<RvslInd>true</RvslInd></Ntry>"))),
      camtAgregado: rejeita(() => p.lerCamt053(camt.replace("</Ntry>","<NtryDtls><TxDtls/><TxDtls/></NtryDtls></Ntry>"))),
      xml: nota.centavos === 15990 && nota.natureza === "despesa" && nota.data === "2026-12-01",
      xmlProc: p.lerNfe(xmlProc, cpf).id === chave,
      ambienteNotaHomologacao: rejeita(() => p.lerNfe(xml.replace("<tpAmb>1", "<tpAmb>2"), cpf)),
      ambienteNotaAusente: rejeita(() => p.lerNfe(xml.replace("<tpAmb>1</tpAmb>", ""), cpf)),
      ambienteNotaDuplicado: rejeita(() => p.lerNfe(xml.replace("<tpAmb>1</tpAmb>", "<tpAmb>1</tpAmb><tpAmb>2</tpAmb>"), cpf)),
      ambienteProtocoloHomologacao: rejeita(() => p.lerNfe(xmlProc.replace("<infProt><tpAmb>1", "<infProt><tpAmb>2"), cpf)),
      ambienteProtocoloAusente: rejeita(() => p.lerNfe(xmlProc.replace("<infProt><tpAmb>1</tpAmb>", "<infProt>"), cpf)),
      ambienteProtocoloDuplicado: rejeita(() => p.lerNfe(xmlProc.replace("<infProt><tpAmb>1</tpAmb>", "<infProt><tpAmb>1</tpAmb><tpAmb>2</tpAmb>"), cpf)),
      protocoloDuplicado: rejeita(() => p.lerNfe(xmlProc.replace("</cStat>", "</cStat><cStat>101</cStat>"), cpf)),
      protocoloInvalido: rejeita(() => p.lerNfe(xmlProc.replace("<cStat>100", "<cStat>101"), cpf)),
      venda: p.lerNfe(xml, "12345678000199").natureza === "receita",
      entradaPropria: p.lerNfe(xml.replace("<tpNF>1", "<tpNF>0"), "12345678000199").natureza === "despesa",
      outroTitular: rejeita(() => p.lerNfe(xml, "99999999999")),
      xmlMalicioso: rejeita(() => p.lerNfe('<!DOCTYPE NFe [<!ENTITY x SYSTEM "https://example.invalid">]>' + xml, cpf)),
      xmlInvalido: rejeita(() => p.lerNfe(xml.slice(0,-3), cpf)),
      xmlDevolucao: rejeita(() => p.lerNfe(xml.replace("<finNFe>1", "<finNFe>4"), cpf)),
      dataInvalida: rejeita(() => p.lerNfe(xml.replace("2026-12-01","2026-02-30"), cpf)),
      ofx: extrato.centavos === 15990 && extrato.natureza === "despesa" && extrato.conta.endsWith("3456"),
      outraMoeda: rejeita(() => p.lerOfx(ofx.replace("BRL","USD"))),
      ofxIncompleto: rejeita(() => p.lerOfx(ofx.replace("</STMTTRN>", ""))),
      semFitid: rejeita(() => p.lerOfx(ofx.replace("<FITID>teste-1", ""))),
      decimalInvalido: rejeita(() => p.lerOfx(ofx.replace("-159.90","-159.999"))),
      dedupeXml: p.unir([nota], [nota]).length === 1,
      dedupeOfx: p.unir([extrato], [extrato]).length === 1,
      conflito: rejeita(() => p.unir([extrato], [{...extrato,centavos:1}])),
      sugestao: p.sugerir([nota], [extrato])[nota.id] === extrato.id,
      ambiguidadeExtrato: Object.keys(p.sugerir([nota], [extrato,{...extrato,id:"outro"}])).length === 0,
      ambiguidadeNota: Object.keys(p.sugerir([nota,{...nota,id:"outra"}], [extrato])).length === 0,
      foraPrazo: Object.keys(p.sugerir([nota], [{...extrato,data:"2026-12-10"}])).length === 0,
      valorDivergente: Object.keys(p.sugerir([nota], [{...extrato,centavos:15991}])).length === 0,
      tamanho: await p.lerArquivo(new File([new Uint8Array(2*1024*1024+1)],"grande.ofx")).then(()=>false,()=>true),
    };
    return results;
  });
  for (const [name, ok] of Object.entries(results)) assert.equal(ok, true, name);
  console.log(Object.keys(results).length + " testes locais aprovados; zero requisições externas.");
} finally { await browser.close(); }
